// User dashboards: a named layout of SQL widgets (widgets are managed by admins).
// Access (`visibility`):
//   private -> only the owner can view and edit it
//   public  -> every signed-in user can view and edit it
//   shared  -> the owner and the users it is shared to (dashboard_shares); each share has a
//              permission: 'edit' (view and edit) or 'view' (view only)
// Others never see an inactive dashboard. "Edit" (everyone who may edit) changes the gadgets
// and the column layout only; the settings (name, code, description, access, status) and deletion belong to
// the creator and system administrators. "Change layout" (column_layout) is part of Edit. Users star dashboards (favourites) and each opening is remembered
// (the sidebar lists the 5 most recently opened).
import { Router } from 'express';
import { db, createId, nowIso, parseJson } from '../db.js';
import { visibleWidgets } from './catalog.js';
import { isAdmin } from '../access.js';

const router = Router();
const STATUSES = new Set(['active', 'inactive']);
const VISIBILITIES = new Set(['private', 'public', 'shared']);
const SHARE_PERMISSIONS = new Set(['edit', 'view']);
const MAX_SHARES = 200;
const CODE_RE = /^[A-Za-z0-9_-]{2,20}$/;
const MAX_WIDGETS = 24;
// Column splits offered by "Change layout" and how many columns each has.
export const COLUMN_LAYOUTS = { single: 1, two: 2, three: 3, 'sidebar-left': 2, 'sidebar-right': 2 };
const columnCount = (row) => COLUMN_LAYOUTS[row?.column_layout] || 2;

const isOwner = (user, row) => Boolean(row) && row.owner_id === user.id;

/** The user's "Share to" permission ('edit' | 'view'), or null when not shared with them. */
function sharePermission(user, row) {
  return db.prepare('SELECT permission FROM dashboard_shares WHERE dashboard_id = ? AND user_id = ?').get(row.id, user.id)?.permission || null;
}

function canView(user, row) {
  if (!row) return false;
  if (isOwner(user, row)) return true;
  if (row.status !== 'active') return false;
  if (row.visibility === 'public') return true;
  return row.visibility === 'shared' && Boolean(sharePermission(user, row));
}

/** Dashboard settings and deletion: the creator, or an administrator who can open it. */
const canManage = (user, row) => isOwner(user, row) || (isAdmin(user) && canView(user, row));

/**
 * Editing the gadgets and the layout: the owner, everyone on a public dashboard, people a
 * dashboard is shared with as 'edit' (not 'view'), and whoever may manage it.
 */
function canEdit(user, row) {
  if (!canView(user, row)) return false;
  if (isOwner(user, row) || row.visibility === 'public' || canManage(user, row)) return true;
  return sharePermission(user, row) === 'edit';
}
const SETTING_FIELDS = ['name', 'code', 'description', 'visibility', 'sharedWith', 'status'];

function sharedUsers(dashboardId) {
  return db.prepare(`SELECT u.id, u.full_name, u.username, u.email, u.avatar_url, s.permission FROM dashboard_shares s
    JOIN users u ON u.id = s.user_id WHERE s.dashboard_id = ? ORDER BY lower(u.full_name), lower(u.username)`).all(dashboardId)
    .map((user) => ({
      id: user.id, name: user.full_name || user.username, username: user.username, email: user.email, avatarUrl: user.avatar_url,
      permission: SHARE_PERMISSIONS.has(user.permission) ? user.permission : 'edit'
    }));
}

/**
 * The widgets in order, each with its column. Widgets saved before columns existed (no
 * `column`) are spread over the columns in turn; a column past the last one moves to the last.
 */
function layoutOf(row) {
  const layout = parseJson(row.layout_json, []);
  if (!Array.isArray(layout)) return [];
  const count = columnCount(row);
  return layout.map((slot, index) => {
    const stored = Number.isInteger(slot?.column) ? slot.column : index % count;
    return { widgetId: slot.widgetId, column: Math.min(Math.max(stored, 0), count - 1) };
  });
}

function toObject(row, user, { withLayout = false } = {}) {
  const owner = row.owner_id ? db.prepare('SELECT id, full_name, username FROM users WHERE id = ?').get(row.owner_id) : null;
  const star = db.prepare('SELECT created_at FROM dashboard_favorites WHERE user_id = ? AND dashboard_id = ?').get(user.id, row.id);
  const visit = db.prepare('SELECT visited_at FROM dashboard_visits WHERE user_id = ? AND dashboard_id = ?').get(user.id, row.id);
  const layout = layoutOf(row);
  const result = {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    status: row.status,
    visibility: row.visibility,
    columnLayout: COLUMN_LAYOUTS[row.column_layout] ? row.column_layout : 'two',
    owner: owner ? { id: owner.id, name: owner.full_name || owner.username } : null,
    sharedWith: row.visibility === 'shared' ? sharedUsers(row.id) : [],
    widgetCount: layout.length,
    starred: Boolean(star),
    starredAt: star?.created_at || null,
    lastVisitedAt: visit?.visited_at || null,
    canEdit: canEdit(user, row),
    canManage: canManage(user, row),
    // The viewer's own "Share to" permission ('edit' | 'view'), when the dashboard is shared with them.
    sharePermission: row.visibility === 'shared' && !isOwner(user, row) ? sharePermission(user, row) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
  if (withLayout) {
    // Each slot says whether this viewer may see its widget (admin-only widgets, removed or inactive widgets).
    const available = new Map(visibleWidgets(user).map((widget) => [widget.id, widget]));
    result.layout = layout.map((slot) => {
      const widget = available.get(slot.widgetId);
      const stored = widget ? null : db.prepare('SELECT name, chart_type FROM dashboard_widgets WHERE id = ?').get(slot.widgetId);
      return {
        widgetId: slot.widgetId,
        column: slot.column,
        available: Boolean(widget),
        widget: widget
          ? { id: widget.id, name: widget.name, description: widget.description, chartType: widget.chartType }
          : { id: slot.widgetId, name: stored?.name || 'Removed widget', description: '', chartType: stored?.chart_type || 'table' }
      };
    });
  }
  return result;
}

function nextCode() {
  const numbers = db.prepare("SELECT code FROM dashboards WHERE code LIKE 'DB-%'").all()
    .map(({ code }) => Number(String(code).slice(3))).filter(Number.isFinite);
  return `DB-${String(Math.max(0, ...numbers) + 1).padStart(3, '0')}`;
}

/** Validates create/update input. Returns { values } or { error, status }. */
function readDashboard(body, user, current = null) {
  const values = {};
  if (!current || body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name) return { error: 'Dashboard name is required.' };
    if (name.length > 80) return { error: 'Dashboard name must be 80 characters or fewer.' };
    values.name = name;
  }
  if (body.code !== undefined || !current) {
    const code = String(body.code || '').trim().toUpperCase() || (current ? current.code : nextCode());
    if (!CODE_RE.test(code)) return { error: 'Code must be 2–20 letters, numbers, "-" or "_".' };
    if (db.prepare('SELECT 1 FROM dashboards WHERE code = ? COLLATE NOCASE AND id <> ?').get(code, current?.id || '')) {
      return { error: `A dashboard with code ${code} already exists.`, status: 409 };
    }
    values.code = code;
  }
  if (body.description !== undefined) {
    const description = String(body.description || '').trim();
    if (description.length > 300) return { error: 'Description must be 300 characters or fewer.' };
    values.description = description;
  }
  if (body.status !== undefined) {
    if (!STATUSES.has(body.status)) return { error: 'Status must be active or inactive.' };
    values.status = body.status;
  }
  if (body.visibility !== undefined) {
    if (!VISIBILITIES.has(body.visibility)) return { error: 'Access must be private, public or shared.' };
    values.visibility = body.visibility;
  }
  if (body.sharedWith !== undefined) {
    // [{ id, permission: 'edit' | 'view' }]; a bare user id keeps that person's current permission ('edit' when new).
    if (!Array.isArray(body.sharedWith)) return { error: 'Share to must be a list of users.' };
    const before = new Map(current ? sharedUsers(current.id).map((person) => [person.id, person.permission]) : []);
    const shares = new Map();
    for (const entry of body.sharedWith) {
      const id = String((entry && typeof entry === 'object' ? entry.id ?? entry.userId : entry) || '');
      if (!id || id === (current?.owner_id || user.id)) continue;
      const permission = entry && typeof entry === 'object' && entry.permission !== undefined ? entry.permission : (before.get(id) || 'edit');
      if (!SHARE_PERMISSIONS.has(permission)) return { error: 'Share permission must be edit or view.' };
      shares.set(id, permission);
    }
    const ids = [...shares.keys()];
    if (ids.length > MAX_SHARES) return { error: `A dashboard can be shared with at most ${MAX_SHARES} users.` };
    const known = new Set(ids.length ? db.prepare(`SELECT id FROM users WHERE is_active = 1 AND id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((row) => row.id) : []);
    if (ids.some((id) => !known.has(id))) return { error: 'One of the users to share with was not found.' };
    values.sharedWith = [...shares].map(([id, permission]) => ({ id, permission }));
  }
  const visibility = values.visibility ?? current?.visibility ?? 'private';
  if (visibility === 'shared') {
    const people = values.sharedWith ?? (current ? sharedUsers(current.id).map((person) => person.id) : []);
    if (!people.length) return { error: 'Choose at least one user to share the dashboard with.' };
  }
  if (body.columnLayout !== undefined) {
    if (!COLUMN_LAYOUTS[body.columnLayout]) return { error: 'Layout must be single, two, three, sidebar-left or sidebar-right.' };
    values.column_layout = body.columnLayout;
  }
  if (body.layout !== undefined) {
    if (!Array.isArray(body.layout)) return { error: 'Layout must be a list of widgets.' };
    if (body.layout.length > MAX_WIDGETS) return { error: `A dashboard can hold at most ${MAX_WIDGETS} widgets.` };
    const allowed = new Set(visibleWidgets(user).map((widget) => widget.id));
    const kept = new Set(current ? layoutOf(current).map((slot) => slot.widgetId) : []);
    const layout = [];
    for (const slot of body.layout) {
      const widgetId = String(slot?.widgetId || '');
      // New widgets must be visible to the editor; widgets already on the dashboard may stay.
      if (!allowed.has(widgetId) && !kept.has(widgetId)) return { error: 'One of the widgets is not available to you.' };
      const columns = COLUMN_LAYOUTS[values.column_layout || current?.column_layout] || 2;
      const column = slot?.column === undefined ? layout.length % columns : Number(slot.column);
      if (!Number.isInteger(column) || column < 0 || column >= columns) return { error: `Column must be between 1 and ${columns}.` };
      layout.push({ widgetId, column });
    }
    values.layout_json = JSON.stringify(layout);
  }
  return { values };
}

/** Stores the "Share to" list (cleared when the dashboard is no longer shared). */
function saveShares(dashboardId, visibility, shares) {
  if (visibility !== 'shared') {
    db.prepare('DELETE FROM dashboard_shares WHERE dashboard_id = ?').run(dashboardId);
    return;
  }
  if (!shares) return;
  const now = nowIso();
  db.prepare('DELETE FROM dashboard_shares WHERE dashboard_id = ?').run(dashboardId);
  const insert = db.prepare('INSERT INTO dashboard_shares (dashboard_id, user_id, permission, created_at) VALUES (?, ?, ?, ?)');
  shares.forEach(({ id, permission }) => insert.run(dashboardId, id, permission, now));
}

// Every dashboard the signed-in user may open (see canView).
router.get('/', (req, res) => {
  const rows = db.prepare(`SELECT * FROM dashboards d WHERE d.owner_id = ?
      OR (d.status = 'active' AND (d.visibility = 'public'
        OR (d.visibility = 'shared' AND EXISTS (SELECT 1 FROM dashboard_shares s WHERE s.dashboard_id = d.id AND s.user_id = ?))))
    ORDER BY lower(d.name)`).all(req.user.id, req.user.id);
  res.json(rows.map((row) => toObject(row, req.user)));
});

router.post('/', (req, res) => {
  const { values, error, status } = readDashboard(req.body || {}, req.user);
  if (error) return res.status(status || 400).json({ error });
  const id = createId('dash');
  const now = nowIso();
  db.transaction(() => {
    db.prepare(`INSERT INTO dashboards (id, code, name, description, status, visibility, owner_id, column_layout, layout_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, values.code, values.name, values.description || '', values.status || 'active', values.visibility || 'private',
        req.user.id, values.column_layout || 'two', values.layout_json || '[]', now, now);
    saveShares(id, values.visibility || 'private', values.sharedWith || []);
  })();
  res.status(201).json(toObject(db.prepare('SELECT * FROM dashboards WHERE id = ?').get(id), req.user, { withLayout: true }));
});

// Opening a dashboard records the visit (sidebar "recent" ordering).
router.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM dashboards WHERE id = ?').get(req.params.id);
  if (!canView(req.user, row)) return res.status(404).json({ error: 'Dashboard not found.' });
  if (req.query.visit !== '0') {
    db.prepare(`INSERT INTO dashboard_visits (user_id, dashboard_id, visited_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id, dashboard_id) DO UPDATE SET visited_at = excluded.visited_at`).run(req.user.id, row.id, nowIso());
  }
  res.json(toObject(row, req.user, { withLayout: true }));
});

router.patch('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM dashboards WHERE id = ?').get(req.params.id);
  if (!canView(req.user, row)) return res.status(404).json({ error: 'Dashboard not found.' });
  if (!canEdit(req.user, row)) return res.status(403).json({ error: 'You have view-only access to this dashboard.' });
  const body = req.body || {};
  if (!canManage(req.user, row) && SETTING_FIELDS.some((field) => body[field] !== undefined)) {
    return res.status(403).json({ error: 'Only the creator of the dashboard or an administrator can change its settings.' });
  }
  const { values, error, status } = readDashboard(body, req.user, row);
  if (error) return res.status(status || 400).json({ error });
  const { sharedWith, ...columns } = values;
  const fields = Object.keys(columns);
  db.transaction(() => {
    if (fields.length || sharedWith) {
      db.prepare(`UPDATE dashboards SET ${[...fields.map((field) => `${field} = ?`), 'updated_at = ?'].join(', ')} WHERE id = ?`)
        .run(...fields.map((field) => columns[field]), nowIso(), row.id);
    }
    if (columns.visibility !== undefined || sharedWith) saveShares(row.id, columns.visibility ?? row.visibility, sharedWith);
  })();
  res.json(toObject(db.prepare('SELECT * FROM dashboards WHERE id = ?').get(row.id), req.user, { withLayout: true }));
});

router.delete('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM dashboards WHERE id = ?').get(req.params.id);
  if (!canView(req.user, row)) return res.status(404).json({ error: 'Dashboard not found.' });
  if (!canManage(req.user, row)) return res.status(403).json({ error: 'Only the creator of the dashboard or an administrator can delete it.' });
  db.prepare('DELETE FROM dashboards WHERE id = ?').run(row.id);
  res.status(204).end();
});

// Body: { starred: boolean }
router.put('/:id/star', (req, res) => {
  const row = db.prepare('SELECT * FROM dashboards WHERE id = ?').get(req.params.id);
  if (!canView(req.user, row)) return res.status(404).json({ error: 'Dashboard not found.' });
  if (req.body?.starred) {
    db.prepare('INSERT OR IGNORE INTO dashboard_favorites (user_id, dashboard_id, created_at) VALUES (?, ?, ?)').run(req.user.id, row.id, nowIso());
  } else {
    db.prepare('DELETE FROM dashboard_favorites WHERE user_id = ? AND dashboard_id = ?').run(req.user.id, row.id);
  }
  res.json(toObject(row, req.user));
});

export default router;
