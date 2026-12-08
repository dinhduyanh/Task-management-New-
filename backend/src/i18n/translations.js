// Multilingual strings (table `translations`). The seed file holds the strings the UI
// ships with; it is loaded at start-up with INSERT OR IGNORE, so rows an administrator
// has edited or deleted-and-recreated are never overwritten.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, createId, nowIso } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SEED_FILE = path.join(__dirname, 'seed.json');
export const LANGUAGES = ['en', 'vi'];
export const STATUSES = ['active', 'inactive'];

export function translationRow(row) {
  return {
    id: row.id,
    name: row.name,
    defaultValue: row.default_value,
    vi: row.vi,
    en: row.en,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function seedTranslations() {
  if (!fs.existsSync(SEED_FILE)) return 0;
  const entries = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  const insert = db.prepare(`INSERT OR IGNORE INTO translations
    (id, name, default_value, vi, en, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`);
  const now = nowIso();
  let added = 0;
  db.transaction(() => {
    for (const entry of entries) {
      if (!entry?.name) continue;
      const defaultValue = String(entry.defaultValue ?? entry.en ?? '');
      added += insert.run(createId('tr'), String(entry.name), defaultValue,
        String(entry.vi ?? ''), String(entry.en ?? defaultValue), now, now).changes;
    }
  })();
  return added;
}
