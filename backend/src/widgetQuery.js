// Runs the SQL of dashboard widgets. Widgets are written by administrators, so this is a
// safety net rather than a sandbox:
//  - a separate READ-ONLY connection (writes such as INSERT/UPDATE/DELETE/DROP fail),
//  - exactly one SELECT / WITH statement,
//  - no access to sign-in secrets (session tokens, password hashes),
//  - at most MAX_ROWS rows are returned.
// The query may use the parameter @me: the id of the user who views the widget (bound by
// SQLite, never pasted into the SQL), e.g. "WHERE assignee_id = @me".
// A very slow query still blocks the server while it runs (SQLite has no query timeout here).
import Database from 'better-sqlite3';
import { databasePath } from './db.js';

export const MAX_ROWS = 500;
export const MAX_SQL_LENGTH = 5000;
export const CHART_TYPES = ['table', 'number', 'bar', 'line', 'pie'];
const ME_PARAMETER = /@me\b/;

const SECRET_NAMES = /\b(auth_sessions|password_hash|token_hash)\b/i;
const SECRET_COLUMNS = new Set(['password_hash', 'token_hash']);

let readonlyDb = null;
function connection() {
  if (!readonlyDb) readonlyDb = new Database(databasePath, { readonly: true, fileMustExist: true });
  return readonlyDb;
}

/** Prepares the statement after checking it; throws an Error with a user-facing message. */
function prepareWidgetSql(sql) {
  const text = String(sql || '').trim().replace(/;+\s*$/, '');
  if (!text) throw new Error('SQL query is required.');
  if (text.length > MAX_SQL_LENGTH) throw new Error(`SQL query must be ${MAX_SQL_LENGTH} characters or fewer.`);
  if (!/^(select|with)\b/i.test(text.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, ''))) {
    throw new Error('Only SELECT queries (optionally starting with WITH) are allowed.');
  }
  if (SECRET_NAMES.test(text)) throw new Error('Queries cannot read sign-in data (sessions or password hashes).');
  let statement;
  try {
    statement = connection().prepare(text);
  } catch (error) {
    throw new Error(`SQL error: ${error.message}`, { cause: error });
  }
  if (!statement.reader || !statement.readonly) throw new Error('Only read-only queries that return rows are allowed.');
  return statement;
}

/** Throws when the SQL is not acceptable. */
export function validateWidgetSql(sql) {
  prepareWidgetSql(sql);
}

/**
 * { columns, rows, truncated } with rows as arrays (secret columns removed).
 * `viewerId` fills the @me parameter.
 */
export function runWidgetSql(sql, { viewerId = null } = {}) {
  const statement = prepareWidgetSql(sql);
  const parameters = ME_PARAMETER.test(String(sql)) ? [{ me: viewerId === null ? null : String(viewerId) }] : [];
  const allColumns = statement.columns().map((column) => column.name);
  const keep = allColumns.map((name) => !SECRET_COLUMNS.has(String(name).toLowerCase()));
  const rows = [];
  let truncated = false;
  try {
    for (const row of statement.raw(true).iterate(...parameters)) {
      if (rows.length >= MAX_ROWS) { truncated = true; break; }
      rows.push(row.filter((_, index) => keep[index]).map((value) => {
        if (typeof value === 'bigint') return Number(value);
        if (value instanceof Uint8Array) return `[binary, ${value.length} bytes]`; // e.g. file contents
        return value;
      }));
    }
  } catch (error) {
    throw new Error(`SQL error: ${error.message}`, { cause: error });
  }
  return { columns: allColumns.filter((_, index) => keep[index]), rows, truncated };
}

// Tables a widget query cannot read at all (sign-in data).
const HIDDEN_TABLES = new Set(['auth_sessions', 'oauth_states']);

/**
 * The tables a widget query can read, A–Z, for the "Tables" list of the widget editor:
 * [{ name, rows, columns: [{ name, type, primaryKey, notNull, references }] }].
 * Secret columns (password / token hashes) are left out.
 */
export function describeTables() {
  const db = connection();
  const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;
  return db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY lower(name)").all()
    .filter(({ name }) => !HIDDEN_TABLES.has(name))
    .map(({ name }) => {
      const foreign = new Map(db.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all().map((key) => [key.from, `${key.table}.${key.to || 'id'}`]));
      const columns = db.prepare(`PRAGMA table_info(${quote(name)})`).all()
        .filter((column) => !SECRET_COLUMNS.has(String(column.name).toLowerCase()))
        .map((column) => ({
          name: column.name,
          type: column.type || '',
          primaryKey: column.pk > 0,
          notNull: Boolean(column.notnull),
          references: foreign.get(column.name) || null
        }));
      let rows;
      try { rows = db.prepare(`SELECT COUNT(*) AS count FROM ${quote(name)}`).get().count; } catch { rows = null; }
      return { name, rows, columns };
    });
}
