// Public (no sign-in needed: the login page is translated too).
// GET /api/i18n/translations -> { languages, items: [{ name, defaultValue, vi, en, status }] }
// Inactive rows are included so the client shows their Default value instead of a translation.
import { Router } from 'express';
import { db } from '../db.js';
import { LANGUAGES } from '../i18n/translations.js';

const router = Router();

router.get('/translations', (_req, res) => {
  const rows = db.prepare('SELECT name, default_value, vi, en, status FROM translations ORDER BY name').all();
  res.set('Cache-Control', 'no-cache');
  res.json({
    languages: LANGUAGES,
    items: rows.map((row) => ({ name: row.name, defaultValue: row.default_value, vi: row.vi, en: row.en, status: row.status }))
  });
});

export default router;
