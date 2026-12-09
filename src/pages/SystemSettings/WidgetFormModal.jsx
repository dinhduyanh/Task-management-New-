import { Suspense, lazy, useEffect, useState } from 'react';
import Icon from '../../components/common/Icon';
import Select from '../../components/common/Select';
import WidgetView from '../../components/widgets/WidgetView';
import { CHART_TYPE_LABELS } from '../../components/widgets/chartTypes';
import DashboardAccessField from '../Dashboard/DashboardAccessField';
import { api } from '../../services/api';
import { WIDGET_ACCESS, widgetVisibility } from '../../services/dashboards';
import SettingsModal from './SettingsModal';
import { tr } from '../../i18n';
import '../Dashboard/Dashboards.css';

// @me = the id of the user viewing the widget (filled in by the server).
const MY_PROJECTS = "EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = w.space_id AND m.user_id = @me)";
const EXAMPLES = [
  {
    label: 'Assigned to me',
    chartType: 'table',
    description: 'Open work items assigned to the person viewing the dashboard.',
    sql: `SELECT w.issue_key AS "Key", w.title AS "Title", w.status AS "Status",
       w.priority AS "Priority", s.name AS "Project",
       COALESCE(w.due_date, '') AS "Due date"
FROM work_items w
JOIN spaces s ON s.id = w.space_id
WHERE w.assignee_id = @me
  AND w.status NOT IN ('Done', 'Cancel')
  AND ${MY_PROJECTS}
ORDER BY CASE w.priority WHEN 'Highest' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3
         WHEN 'Low' THEN 4 ELSE 5 END,
         w.due_date IS NULL, w.due_date`
  },
  {
    label: 'My open tasks (count)',
    chartType: 'number',
    description: 'How many open work items are assigned to you.',
    sql: `SELECT COUNT(*) AS my_open_tasks
FROM work_items w
WHERE w.assignee_id = @me
  AND w.status NOT IN ('Done', 'Cancel')
  AND ${MY_PROJECTS}`
  },
  {
    label: 'My tasks by status',
    chartType: 'pie',
    description: 'Your assigned work items grouped by status.',
    sql: `SELECT w.status, COUNT(*) AS total
FROM work_items w
WHERE w.assignee_id = @me
  AND ${MY_PROJECTS}
GROUP BY w.status
ORDER BY total DESC`
  },
  { label: 'Work items by status', chartType: 'bar', sql: 'SELECT status, COUNT(*) AS total\nFROM work_items\nGROUP BY status\nORDER BY total DESC' },
  { label: 'Work items per project', chartType: 'pie', sql: 'SELECT s.name AS project, COUNT(w.id) AS work_items\nFROM spaces s\nLEFT JOIN work_items w ON w.space_id = s.id\nGROUP BY s.id\nORDER BY work_items DESC' },
  { label: 'Open work items', chartType: 'number', sql: "SELECT COUNT(*) AS open_work_items\nFROM work_items\nWHERE status NOT IN ('Done', 'Cancel')" },
  { label: 'Created per day (30 days)', chartType: 'line', sql: "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS created\nFROM work_items\nWHERE created_at >= date('now', '-30 days')\nGROUP BY day\nORDER BY day" }
];

// The code editor (CodeMirror) is loaded only when the widget editor opens.
const SqlEditor = lazy(() => import('../../components/common/SqlEditor'));

const DETAILS_KEY = 'taskflow.widgetDetailsCollapsed';

function readCollapsed() {
  try { return window.localStorage.getItem(DETAILS_KEY) === '1'; } catch { return false; }
}

/**
 * Create / edit an SQL widget (System settings → Widgets).
 * - Widget details (name, display type, description, access, Show on Dashboard) can be collapsed
 *   to give the SQL editor and the preview more room; the values are kept.
 * - Access: Private / Public / Share to, like dashboards (Share to lists the people).
 * - The SQL editor (syntax colours, line numbers) and the preview open full screen together;
 *   Esc or "Exit full screen" goes back. Ctrl+Enter runs the query.
 */
export default function WidgetFormModal({ widget = null, onClose, onSaved }) {
  const [name, setName] = useState(widget?.name || '');
  const [description, setDescription] = useState(widget?.description || '');
  const [chartType, setChartType] = useState(widget?.chartType || 'table');
  const [access, setAccess] = useState({ visibility: widgetVisibility(widget?.visibility), sharedWith: widget?.sharedWith || [] });
  const [isActive, setIsActive] = useState(widget ? widget.isActive : true);
  const [sql, setSql] = useState(widget?.sql || '');
  const [preview, setPreview] = useState(null); // { result } | { error }
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [fullscreen, setFullscreen] = useState(false);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try { window.localStorage.setItem(DETAILS_KEY, next ? '1' : '0'); } catch { /* not stored */ }
  }

  // In full screen, Esc leaves full screen (the dialog stays open). Menus and the editor's
  // completion list handle their own Esc first.
  useEffect(() => {
    if (!fullscreen) return undefined;
    const onKey = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setFullscreen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  async function runQuery() {
    if (!sql.trim() || running) return;
    setRunning(true);
    try {
      setPreview({ result: await api.admin.previewWidget(sql) });
    } catch (runError) {
      setPreview({ error: runError.message });
    } finally {
      setRunning(false);
    }
  }

  async function save() {
    const fail = (message, { details = false } = {}) => {
      setError(message);
      // The message must be visible: show the details again when they hold the problem.
      if (details) { setFullscreen(false); setCollapsed(false); }
    };
    if (!name.trim()) return fail(tr('Widget name is required.'), { details: true });
    if (!sql.trim()) return fail(tr('SQL query is required.'));
    if (access.visibility === 'shared' && !access.sharedWith.length) return fail(tr('Choose at least one user to share the widget with.'), { details: true });
    setSaving(true);
    setError('');
    try {
      const values = {
        name: name.trim(),
        description: description.trim(),
        chartType,
        visibility: access.visibility,
        sharedWith: access.visibility === 'shared' ? access.sharedWith.map((person) => person.id) : [],
        isActive,
        sql
      };
      const saved = widget ? await api.admin.updateWidget(widget.id, values) : await api.admin.createWidget(values);
      onSaved(saved, Boolean(widget));
      onClose();
    } catch (saveError) {
      setError(saveError.message);
      setFullscreen(false);
    } finally {
      setSaving(false);
    }
  }

  function applyExample(example) {
    setSql(example.sql);
    setChartType(example.chartType);
    if (!name.trim()) setName(example.label);
    if (example.description && !description.trim()) setDescription(example.description);
    // Widgets filtered by @me only show each viewer their own data, so they can be shared.
    if (/@me\b/.test(example.sql) && access.visibility === 'private') setAccess((current) => ({ ...current, visibility: 'public' }));
    setPreview(null);
  }

  const accessOption = WIDGET_ACCESS.find((option) => option.value === access.visibility) || WIDGET_ACCESS[0];
  const saveLabel = saving ? tr('Saving…') : widget ? tr('Save widget') : tr('Create widget');
  const rowCount = preview?.result?.rows.length ?? 0;

  return (
    <SettingsModal
      wide
      escapeCloses={!fullscreen}
      title={widget ? tr('Edit widget: $0', widget.name) : tr('New SQL widget')}
      onClose={onClose}
      onSubmit={save}
      footer={<>
        {error && <span className="ss-form-error" role="alert">{error}</span>}
        <button type="button" className="ss-button" onClick={onClose}>{tr('Cancel')}</button>
        <button type="submit" className="ss-button is-primary" disabled={saving}>{saveLabel}</button>
      </>}
    >
      <section className={`ss-widget-details ${collapsed ? 'is-collapsed' : ''}`} aria-label={tr('Widget details')}>
        <div className="ss-widget-details-head">
          <button
            type="button"
            className="ss-widget-details-toggle"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="ss-widget-details-body"
            title={collapsed ? tr('Expand widget details') : tr('Collapse widget details')}
          >
            <strong>{tr('Widget details')}</strong>
          </button>
          {collapsed && (
            <div className="ss-widget-summary" data-testid="widget-summary">
              <span className="ss-widget-summary-name">{name.trim() || tr('Untitled widget')}</span>
              <span className="ss-widget-chip">{tr(CHART_TYPE_LABELS[chartType])}</span>
              <span className="ss-widget-chip"><Icon name={accessOption.icon} size={12} /> {tr(accessOption.label)}{access.visibility === 'shared' ? ` · ${access.sharedWith.length}` : ''}</span>
              <span className={`ss-widget-chip ${isActive ? 'is-on' : ''}`}>{isActive ? tr('Shown on Dashboard') : tr('Hidden')}</span>
            </div>
          )}
          <button
            type="button"
            className="ss-icon-button ss-widget-details-action"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="ss-widget-details-body"
            aria-label={collapsed ? tr('Expand widget details') : tr('Collapse widget details')}
            title={collapsed ? tr('Expand') : tr('Collapse')}
          >
            <Icon name="chevron" size={18} className="ss-widget-details-chevron" />
          </button>
        </div>
        <div id="ss-widget-details-body" className="ss-form-grid ss-widget-details-body" hidden={collapsed}>
          <label className="ss-field">
            <span>{tr('Widget name')}{' '}<b>*</b></span>
            <input value={name} maxLength={80} autoFocus={!collapsed} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="ss-field">
            <span>{tr('Display type')}</span>
            <Select block value={chartType} onChange={(event) => setChartType(event.target.value)}>
              {Object.entries(CHART_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
            </Select>
          </label>
          <label className="ss-field ss-span-2">
            <span>{tr('Description')}</span>
            <input value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} placeholder={tr('Shown under the widget title')} />
          </label>
          <div className="ss-widget-access">
            <DashboardAccessField
              value={access}
              onChange={(next) => { setAccess(next); setError(''); }}
              idPrefix="ss-widget-access"
              accessOptions={WIDGET_ACCESS}
              permissions={false}
              emptyHint="No one yet. Search above to add the people who can see this widget."
              shareHint="Shared people can see the widget and add it to their dashboards. Only administrators can change its SQL."
            />
          </div>
          <label className="ss-check ss-widget-active">
            <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
            <span><strong>{tr('Show on Dashboard')}</strong><small>{tr('Inactive widgets are kept but hidden.')}</small></span>
          </label>
          {access.visibility !== 'private' && (
            <p className="ss-warning ss-span-2"><Icon name="info" size={15} /> {/@me\b/.test(sql)
              ? tr('This query uses @me, so each viewer sees their own rows.')
              : tr('Query results are not limited to each viewer’s projects: everyone will see whatever this query returns.')}</p>
          )}
        </div>
      </section>

      <section
        className={`ss-sql-workspace ${fullscreen ? 'is-fullscreen' : ''} ${collapsed ? 'is-roomy' : ''}`}
        aria-label={tr('SQL query and preview')}
        {...(fullscreen ? { role: 'region', 'data-fullscreen': 'true' } : {})}
      >
        <div className="ss-sql-toolbar">
          <span className="ss-sql-title">
            {fullscreen && <strong className="ss-sql-widget-name">{name.trim() || tr('Untitled widget')}</strong>}
            <span>{tr('SQL query')}{' '}<b>*</b></span>
          </span>
          <span className="ss-examples">{tr('Examples:')}{EXAMPLES.map((example) => <button key={example.label} type="button" onClick={() => applyExample(example)}>{tr(example.label)}</button>)}</span>
          <span className="ss-sql-actions">
            {fullscreen && (
              <span className="ss-sql-type">
                <Select value={chartType} onChange={(event) => setChartType(event.target.value)} aria-label={tr('Display type')}>
                  {Object.entries(CHART_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
                </Select>
              </span>
            )}
            <button type="button" className="ss-button" onClick={runQuery} disabled={running || !sql.trim()} title={tr('Run query (Ctrl+Enter)')}>
              <Icon name="play" size={14} className="ss-run-icon" /> {running ? tr('Running…') : tr('Run query')}
            </button>
            {fullscreen && <button type="submit" className="ss-button is-primary" disabled={saving}>{saveLabel}</button>}
            <button
              type="button"
              className="ss-icon-button ss-sql-fullscreen"
              onClick={() => setFullscreen((value) => !value)}
              aria-label={fullscreen ? tr('Exit full screen') : tr('Full screen')}
              aria-pressed={fullscreen}
              title={fullscreen ? tr('Exit full screen (Esc)') : tr('Full screen')}
            >
              <Icon name={fullscreen ? 'minimize' : 'maximize'} size={16} />
            </button>
          </span>
        </div>
        {fullscreen && error && <p className="ss-form-error ss-sql-error" role="alert">{error}</p>}

        <div className="ss-sql-split">
          <div className="ss-sql-pane">
            <Suspense fallback={<div className="tf-sql-editor ss-sql-editor" aria-busy="true" />}>
              <SqlEditor
                className="ss-sql-editor"
                value={sql}
                onChange={(next) => { setSql(next); setPreview(null); }}
                onRun={runQuery}
                ariaLabel={tr('SQL query')}
                placeholder={tr('SELECT status, COUNT(*) AS total FROM work_items GROUP BY status')}
              />
            </Suspense>
            <small className="ss-hint">{tr('One read-only SELECT (or WITH … SELECT). The first column is the label; numeric columns become chart series. Up to 500 rows. Sign-in data (sessions, password hashes) cannot be queried. Use')}{' '}<code>@me</code>{' '}{tr('for the id of the person viewing the widget (e.g.')}{' '}<code>WHERE assignee_id = @me</code>).{' '}{tr('Ctrl+Enter runs the query.')}</small>
          </div>
          <div className="ss-preview">
            <div className="ss-preview-head">
              <strong>{tr('Preview')}</strong>
              {preview?.result && <small className="ss-hint">{tr('$0 row$1$2', rowCount, rowCount === 1 ? '' : 's', preview.result.truncated ? tr(' (first 500 shown)') : '')}</small>}
            </div>
            <div className="ss-preview-body">
              {preview?.error && <p className="ss-form-error" role="alert">{preview.error}</p>}
              {preview?.result && <WidgetView chartType={chartType} result={preview.result} height={fullscreen ? 420 : 220} />}
              {!preview && <small className="ss-hint">{tr('Run the query to preview the widget.')}</small>}
            </div>
          </div>
        </div>
      </section>
    </SettingsModal>
  );
}
