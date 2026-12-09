import { tr } from '../i18n';

// Sidebar: the dashboards the user opened most recently (at most 5). Dashboards the user has
// not opened yet fill the remaining places, newest first. "More dashboard" appears when the
// user can open more than SIDEBAR_DASHBOARD_LIMIT dashboards.
export const SIDEBAR_DASHBOARD_LIMIT = 5;

/** Access options for a dashboard (create and edit). */
export const DASHBOARD_ACCESS = [
  { value: 'private', label: 'Private', hint: 'Only you can view and edit it.', icon: 'lock' },
  { value: 'public', label: 'Public', hint: 'Everyone in the system can view and edit it.', icon: 'users' },
  { value: 'shared', label: 'Share to', hint: 'You and the people you choose. Each of them can edit it or only view it.', icon: 'user' }
];

/**
 * Access options for an SQL widget (System settings → Widgets). Administrators always see every
 * widget; only they can change its SQL. Shared people can see the widget and add it to dashboards.
 */
export const WIDGET_ACCESS = [
  { value: 'private', label: 'Private', hint: 'Only administrators can see it and add it to dashboards.', icon: 'lock' },
  { value: 'public', label: 'Public', hint: 'Everyone in the system can see it and add it to their dashboards.', icon: 'users' },
  { value: 'shared', label: 'Share to', hint: 'Administrators and the people you choose can see it and add it to their dashboards.', icon: 'user' }
];

/** Widget access saved before Private / Public / Share to. */
export function widgetVisibility(value) {
  if (value === 'admins') return 'private';
  if (value === 'everyone') return 'public';
  return WIDGET_ACCESS.some((option) => option.value === value) ? value : 'private';
}

/** "Share to": what each person the dashboard is shared with may do. */
export const SHARE_PERMISSIONS = [
  { value: 'edit', label: 'Edit', icon: 'edit', description: 'View and change the widgets and layout' },
  { value: 'view', label: 'View', icon: 'eye', description: 'View only, no changes' }
];

/** "Alice (Edit), Bob (View)" — the people a dashboard is shared with and their permission. */
export function shareSummary(people = []) {
  return people.map((person) => `${person.name} (${tr(person.permission === 'view' ? 'View' : 'Edit')})`).join(', ');
}

export function accessLabel(visibility) {
  const option = DASHBOARD_ACCESS.find((item) => item.value === visibility) || DASHBOARD_ACCESS[0];
  return tr(option.label);
}

function time(value) {
  const parsed = value ? new Date(value).getTime() : 0;
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function recentDashboards(dashboards, limit = SIDEBAR_DASHBOARD_LIMIT) {
  return [...(Array.isArray(dashboards) ? dashboards : [])]
    .sort((left, right) => (time(right.lastVisitedAt) - time(left.lastVisitedAt))
      || (time(right.createdAt) - time(left.createdAt))
      || left.name.localeCompare(right.name))
    .slice(0, limit);
}

/** View all dashboard: favourites pinned on top (A–Z), then the others (A–Z). */
export function sortWithFavoritesFirst(dashboards) {
  return [...dashboards].sort((left, right) => (Number(right.starred) - Number(left.starred))
    || left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    || left.code.localeCompare(right.code));
}

/**
 * "Change layout": how a dashboard is split into columns (as in Jira). `template` is the CSS
 * grid-template-columns; `shape` draws the option's icon (relative column widths).
 */
export const COLUMN_LAYOUTS = [
  { value: 'single', label: 'Single column', template: 'minmax(0, 1fr)', shape: [1] },
  { value: 'two', label: 'Two columns', template: 'repeat(2, minmax(0, 1fr))', shape: [1, 1] },
  { value: 'three', label: 'Three columns', template: 'repeat(3, minmax(0, 1fr))', shape: [1, 1, 1] },
  { value: 'sidebar-left', label: 'Narrow left, wide right', template: 'minmax(0, 1fr) minmax(0, 2fr)', shape: [1, 2] },
  { value: 'sidebar-right', label: 'Wide left, narrow right', template: 'minmax(0, 2fr) minmax(0, 1fr)', shape: [2, 1] }
];

export function columnLayoutOf(value) {
  return COLUMN_LAYOUTS.find((option) => option.value === value) || COLUMN_LAYOUTS[1];
}

/** Stored layout (a list with `column`) → one list of slots per column, top to bottom. */
export function toColumns(layout, columnLayout) {
  const count = columnLayoutOf(columnLayout).shape.length;
  const columns = Array.from({ length: count }, () => []);
  (layout || []).forEach((slot) => {
    const column = Math.min(Math.max(Number(slot.column) || 0, 0), count - 1);
    columns[column].push(slot);
  });
  return columns;
}

/** Columns → the stored layout ({ widgetId, column } in order). */
export function fromColumns(columns) {
  return columns.flatMap((slots, column) => slots.map((slot) => ({ widgetId: slot.widgetId, column })));
}

/**
 * Another column split: with fewer columns, the gadgets of the removed columns move to the
 * bottom of the last remaining column (nothing is lost); with more, the new columns start empty.
 */
export function fitColumns(columns, columnLayout) {
  const count = columnLayoutOf(columnLayout).shape.length;
  const next = Array.from({ length: count }, (_, index) => [...(columns[index] || [])]);
  columns.slice(count).forEach((slots) => next[count - 1].push(...slots));
  return next;
}
