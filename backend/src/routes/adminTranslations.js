// Multilingual administration (mounted at /api/admin/translations behind requireAdmin).
//   GET    /            ?name=&vi=&en=&status=all|active|inactive&page=1&pageSize=10
//   POST   /            { name, defaultValue, vi, en, status }
//   PATCH  /:id         any of { name, defaultValue, vi, en, status }
//   DELETE /:id
import { Router } from 'express';
import { db, createId, nowIso } from '../db.js';
import { STATUSES, translationRow } from '../i18n/translations.js';

const router = Router();
const PAGE_SIZES = [10, 20, 50, 100];
const NAME_RE = /^[A-Za-z0-9._-]{1,120}$/;
const MAX_TEXT = 2000;

// SQLite's LIKE/lower() only fold ASCII; Vietnamese needs a Unicode-aware lower case.
db.function('unicode_lower', { deterministic: true }, (value) => (value == null ? '' : String(value).toLocaleLowerCase('vi')));

router.get('/', (req, res) => {
  const where = [];
  const params = [];
  for (const [query, column] of [['name', 'name'], ['vi', 'vi'], ['en', 'en'], ['defaultValue', 'default_value']]) {
    const value = String(req.query[query] || '').trim();
    if (value) { where.push(`instr(unicode_lower(${column}), ?) > 0`); params.push(value.toLocaleLowerCase('vi')); }
  }
  const status = String(req.query.status || 'all');
  if (STATUSES.includes(status)) { where.push('status = ?'); params.push(status); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS count FROM translations ${clause}`).get(...params).count;
  const pageSize = PAGE_SIZES.includes(Number(req.query.pageSize)) ? Number(req.query.pageSize) : 10;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const rows = db.prepare(`SELECT * FROM translations ${clause} ORDER BY lower(name) LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);
  const counts = db.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active FROM translations`).get();
  res.json({
    items: rows.map(translationRow), total, page, pageSize,
    summary: { total: counts.total, active: counts.active || 0, inactive: counts.total - (counts.active || 0) }
  });
});

function readFields(body, { partial }) {
  const out = {};
  if (!partial || body.name !== undefined) {
    const name = String(body.name ?? '').trim();
    if (!NAME_RE.test(name)) throw Object.assign(new Error('Name is required: 1–120 letters, digits, ".", "_" or "-".'), { status: 400 });
    out.name = name;
  }
  for (const [key, column] of [['defaultValue', 'default_value'], ['vi', 'vi'], ['en', 'en']]) {
    if (partial && body[key] === undefined) continue;
    const value = String(body[key] ?? '');
    if (value.length > MAX_TEXT) throw Object.assign(new Error(`Values must be ${MAX_TEXT} characters or fewer.`), { status: 400 });
    out[column] = value;
  }
  if (!partial && !out.default_value.trim()) throw Object.assign(new Error('Default value is required.'), { status: 400 });
  if (partial && out.default_value !== undefined && !out.default_value.trim()) {
    throw Object.assign(new Error('Default value is required.'), { status: 400 });
  }
  if (!partial || body.status !== undefined) {
    const status = body.status === undefined ? 'active' : String(body.status);
    if (!STATUSES.includes(status)) throw Object.assign(new Error('Status must be active or inactive.'), { status: 400 });
    out.status = status;
  }
  return out;
}

function nameTaken(name, exceptId = '') {
  return Boolean(db.prepare('SELECT 1 FROM translations WHERE lower(name) = lower(?) AND id <> ?').get(name, exceptId));
}

router.post('/', (req, res, next) => {
  try {
    const fields = readFields(req.body || {}, { partial: false });
    if (nameTaken(fields.name)) return res.status(409).json({ error: `Name "${fields.name}" already exists.` });
    const id = createId('tr');
    const now = nowIso();
    db.prepare(`INSERT INTO translations (id, name, default_value, vi, en, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, fields.name, fields.default_value, fields.vi, fields.en, fields.status, now, now);
    res.status(201).json(translationRow(db.prepare('SELECT * FROM translations WHERE id = ?').get(id)));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});

router.patch('/:id', (req, res, next) => {
  try {
    const existing = db.prepare('SELECT * FROM translations WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Translation not found.' });
    const fields = readFields(req.body || {}, { partial: true });
    if (fields.name && nameTaken(fields.name, existing.id)) return res.status(409).json({ error: `Name "${fields.name}" already exists.` });
    const columns = Object.keys(fields);
    if (columns.length) {
      db.prepare(`UPDATE translations SET ${columns.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
        .run(...columns.map((c) => fields[c]), nowIso(), existing.id);
    }
    res.json(translationRow(db.prepare('SELECT * FROM translations WHERE id = ?').get(existing.id)));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});

router.delete('/:id', (req, res) => {
  const result = db.prepare('DELETE FROM translations WHERE id = ?').run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Translation not found.' });
  res.status(204).end();
});

export default router;
