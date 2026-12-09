// History of a work item: every change is recorded here by the server (field edits, status,
// comments, links, attachments, work logs, creation, clone and move), with who did it and when.
// The old client-written entries in data.history are still shown, merged with these rows.
import { db, createId, nowIso, parseJson } from './db.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS work_item_history (
    id TEXT PRIMARY KEY,
    work_item_id TEXT NOT NULL,
    space_id TEXT,
    actor_id TEXT,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    field TEXT,
    from_value TEXT,
    to_value TEXT,
    detail TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (work_item_id) REFERENCES work_items(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_work_item_history_item ON work_item_history (work_item_id, created_at);
`);

// Fields that are bookkeeping or recorded by their own routes.
const SKIPPED = new Set([
  'updatedAt', 'createdAt', 'history', 'permissions', 'commentsHidden', 'rank', 'cloneOf', 'workLogs',
  'id', 'key', 'code', 'spaceId', 'projectId', 'spaceCode', 'creatorId', 'summary', 'parent', 'parentKey',
  'assigneeId', 'teamId', 'releaseId', 'endDate', 'attachments', 'comments', 'links'
]);

const LABELS = {
  title: 'Title', description: 'Description', status: 'Status', priority: 'Priority', issueType: 'Work type',
  type: 'Work type', assignee: 'Assignee', creator: 'Creator', parentId: 'Parent', team: 'Team', release: 'Release',
  labels: 'Labels', startDate: 'Start date', dueDate: 'Due date', sprintId: 'Sprint', estimate: 'Estimate',
  storyPoints: 'Story points', originalEstimate: 'Original estimate', component: 'Component', environment: 'Environment'
};

const MAX_TEXT = 300;

function short(text) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT - 1)}…` : value;
}

function humanize(key) {
  return LABELS[key] || String(key).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

function personName(value) {
  if (!value) return '';
  if (typeof value === 'object') return value.fullName || value.name || value.username || value.email || '';
  const user = db.prepare('SELECT full_name, username FROM users WHERE id = ?').get(String(value));
  return user ? (user.full_name || user.username) : String(value);
}

function optionName(value) {
  if (!value) return '';
  if (typeof value === 'object') return value.name || value.label || value.title || value.code || '';
  return String(value);
}

function itemKey(id) {
  if (!id) return '';
  const row = db.prepare('SELECT issue_key, title FROM work_items WHERE id = ?').get(String(id));
  return row ? row.issue_key : String(id);
}

function sprintName(id) {
  if (!id) return '';
  const row = db.prepare('SELECT name FROM sprints WHERE id = ?').get(String(id));
  return row ? row.name : String(id);
}

/** Text shown for a field value in the history. */
function display(key, value) {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) return '';
  if (key === 'assignee' || key === 'creator') return personName(value);
  if (key === 'parentId') return itemKey(value);
  if (key === 'sprintId') return sprintName(value);
  if (key === 'team' || key === 'release') return optionName(value);
  if (key === 'description') return short(String(value).replace(/<[^>]+>/g, ' '));
  if (Array.isArray(value)) return short(value.map((entry) => (typeof entry === 'object' ? optionName(entry) || JSON.stringify(entry) : entry)).join(', '));
  if (typeof value === 'object') return short(optionName(value) || personName(value) || JSON.stringify(value));
  return short(value);
}

function sameValue(key, a, b) {
  return display(key, a) === display(key, b);
}

/** Saves one history row. */
export function recordHistory({ itemId, spaceId = null, actor = null, action, field = null, from = null, to = null, detail = null, at = nowIso() }) {
  db.prepare(`INSERT INTO work_item_history (id, work_item_id, space_id, actor_id, actor_name, action, field, from_value, to_value, detail, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(createId('hist'), itemId, spaceId, actor?.id || null, actorName(actor), action, field, from === null ? null : String(from), to === null ? null : String(to), detail === null ? null : String(detail), at);
}

export function actorName(actor) {
  return (actor && (actor.fullName || actor.name || actor.username)) || 'System';
}

function flattenComments(list, out = new Map()) {
  for (const comment of Array.isArray(list) ? list : []) {
    if (!comment || comment.id === undefined || comment.id === null) continue;
    out.set(String(comment.id), comment);
    flattenComments(comment.replies, out);
  }
  return out;
}

const commentText = (comment) => short(comment?.text ?? comment?.body ?? '');

/**
 * Records the differences between the stored data and the saved data of a work item.
 * `before` / `after` are the parsed data_json objects (with title / status / priority).
 */
export function recordChanges({ itemId, spaceId, actor, before, after, at = nowIso() }) {
  const add = (entry) => recordHistory({ itemId, spaceId, actor, at, ...entry });
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);

  // Title is stored as title and summary; compare once.
  const oldTitle = before.title ?? before.summary ?? '';
  const newTitle = after.title ?? after.summary ?? '';
  if (String(oldTitle) !== String(newTitle)) add({ action: 'updated', field: 'Title', from: short(oldTitle), to: short(newTitle) });

  // Due date may be stored as dueDate or endDate.
  const oldDue = before.dueDate ?? before.endDate ?? null;
  const newDue = after.dueDate ?? after.endDate ?? null;
  if (!sameValue('dueDate', oldDue, newDue)) add({ action: 'updated', field: 'Due date', from: display('dueDate', oldDue), to: display('dueDate', newDue) });

  for (const key of keys) {
    if (SKIPPED.has(key) || key === 'title' || key === 'dueDate') continue;
    const a = before[key];
    const b = after[key];
    if (sameValue(key, a, b)) continue;
    if (key === 'status') { add({ action: 'status', field: 'Status', from: display(key, a), to: display(key, b) }); continue; }
    add({ action: 'updated', field: humanize(key), from: display(key, a), to: display(key, b) });
  }

  // Comments: added / edited / deleted (any level of replies).
  const oldComments = flattenComments(before.comments);
  const newComments = flattenComments(after.comments);
  for (const [id, comment] of newComments) {
    const old = oldComments.get(id);
    if (!old) add({ action: 'comment_added', field: 'Comment', to: commentText(comment) });
    else if (commentText(old) !== commentText(comment)) add({ action: 'comment_edited', field: 'Comment', from: commentText(old), to: commentText(comment) });
  }
  for (const [id, comment] of oldComments) if (!newComments.has(id)) add({ action: 'comment_deleted', field: 'Comment', from: commentText(comment) });

  // Links between work items.
  const linkId = (link) => `${link?.type || ''}|${link?.issueId || link?.targetId || ''}`;
  const linkText = (link) => `${link?.type || 'Relates to'} ${itemKey(link?.issueId || link?.targetId)}`.trim();
  const oldLinks = new Map((Array.isArray(before.links) ? before.links : []).map((link) => [linkId(link), link]));
  const newLinks = new Map((Array.isArray(after.links) ? after.links : []).map((link) => [linkId(link), link]));
  for (const [id, link] of newLinks) if (!oldLinks.has(id)) add({ action: 'link_added', field: 'Link', to: linkText(link) });
  for (const [id, link] of oldLinks) if (!newLinks.has(id)) add({ action: 'link_removed', field: 'Link', from: linkText(link) });

  // Attachments listed on the item (legacy entries removed through the item).
  const fileName = (file) => (typeof file === 'object' ? file?.name || file?.fileName || '' : String(file || ''));
  const oldFiles = new Set((Array.isArray(before.attachments) ? before.attachments : []).map(fileName).filter(Boolean));
  const newFiles = new Set((Array.isArray(after.attachments) ? after.attachments : []).map(fileName).filter(Boolean));
  for (const name of oldFiles) if (!newFiles.has(name)) add({ action: 'attachment_removed', field: 'Attachment', from: name });
}

/** History of a work item, newest first: recorded rows plus the old client-written entries. */
export function historyFor(itemId) {
  const rows = db.prepare('SELECT * FROM work_item_history WHERE work_item_id = ? ORDER BY created_at DESC, rowid DESC').all(itemId).map((row) => ({
    id: row.id,
    action: row.action,
    field: row.field,
    from: row.from_value,
    to: row.to_value,
    detail: row.detail,
    actor: row.actor_name,
    actorId: row.actor_id,
    createdAt: row.created_at
  }));
  const item = db.prepare('SELECT data_json FROM work_items WHERE id = ?').get(itemId);
  const legacy = (parseJson(item?.data_json, {}).history || [])
    .filter((entry) => entry && entry.action)
    .map((entry, index) => ({
      id: entry.id || `legacy-${index}`,
      action: 'legacy',
      field: null,
      from: null,
      to: null,
      detail: [entry.action, entry.detail].filter(Boolean).join(' · '),
      actor: entry.actor || 'System',
      actorId: null,
      createdAt: entry.createdAt || entry.date || null
    }));
  return [...rows, ...legacy].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}
