import { useCallback, useEffect, useRef, useState } from 'react';
import Header from '../../components/layout/Header';
import Sidebar from '../../components/layout/Sidebar';
import Icon from '../../components/common/Icon';
import Toast from '../../components/common/Toast';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import { accessLabel, columnLayoutOf, fitColumns, fromColumns, shareSummary, toColumns } from '../../services/dashboards';
import AddGadgetPanel from './AddGadgetPanel';
import ChangeLayoutMenu from './ChangeLayoutMenu';
import DashboardColumns from './DashboardColumns';
import './Dashboards.css';
import { tr } from '../../i18n';

const DRAG_TYPE = 'application/x-taskflow-gadget';
const SAVE_DELAY = 400;
let slotSeed = 0;
const slotKey = () => `gadget-${(slotSeed += 1)}`;
const toSlots = (layout) => layout.map((slot) => ({ ...slot, key: slotKey() }));

/** Moves a gadget to (column, index); `index` counts the gadgets as they are before the move. */
function moveTo(columns, key, column, index) {
  const fromColumn = columns.findIndex((slots) => slots.some((slot) => slot.key === key));
  if (fromColumn === -1) return columns;
  const fromIndex = columns[fromColumn].findIndex((slot) => slot.key === key);
  const target = fromColumn === column && fromIndex < index ? index - 1 : index;
  if (fromColumn === column && target === fromIndex) return columns;
  const next = columns.map((slots) => [...slots]);
  const [slot] = next[fromColumn].splice(fromIndex, 1);
  next[column].splice(Math.min(target, next[column].length), 0, slot);
  return next;
}

/**
 * One dashboard. Viewing: its gadgets in columns (single, two, three or with a narrow side
 * column). Opening it records the visit.
 * Edit (as in Jira, on the same page): Add widget, Change layout, drag gadgets within and
 * between columns, ⋮ › Move / Remove. Every change is saved automatically; Done leaves Edit.
 */
export default function DashboardView({
  dashboardId,
  initialEditing = false,
  spaces = [],
  tasks = [],
  onNavigate = () => {},
  onCreateSpace = () => {},
  onOpenSpaceSettings = () => {},
  onDeleteSpace = () => {},
  onGlobalCreate = () => {},
  onOpenTask = () => {},
  onBack = () => {}
}) {
  const { upsertDashboard, dashboards } = useAppShell();
  const [loaded, setLoaded] = useState(null);
  // Settings saved elsewhere (sidebar "⋮" › Dashboard setting) update the shared list; show them here too.
  const summary = dashboards.find((item) => item.id === dashboardId);
  const dashboard = loaded && summary ? { ...loaded, ...summary, layout: loaded.layout } : loaded;
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState(null);

  // ---- Edit ----------------------------------------------------------------------------
  const [draft, setDraft] = useState(null); // { columnLayout, columns } while editing
  const [widgets, setWidgets] = useState(null);
  const [widgetsError, setWidgetsError] = useState('');
  const [panel, setPanel] = useState(null); // { column } — the Add widget panel
  const [dragging, setDragging] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const dragRef = useRef(null); // { type: 'gadget', key } | { type: 'widget', widget }
  const pendingRef = useRef(null); // the draft waiting to be saved
  const timerRef = useRef(null);
  const chainRef = useRef(Promise.resolve());
  const editing = Boolean(draft);

  useEffect(() => {
    let active = true;
    api.getDashboard(dashboardId)
      .then((result) => {
        if (!active) return;
        setLoaded(result);
        upsertDashboard(result);
        if (initialEditing && result.canEdit) startEditing(result);
      })
      .catch((loadError) => { if (active) setError(loadError.status === 404 ? 'not-found' : loadError.message); });
    return () => { active = false; };
    // upsertDashboard changes every render of App; the dashboard only loads per id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboardId]);

  const save = useCallback(() => {
    clearTimeout(timerRef.current);
    chainRef.current = chainRef.current.then(async () => {
      const payload = pendingRef.current;
      if (!payload) return true;
      pendingRef.current = null;
      setSaveState('saving');
      try {
        const saved = await api.updateDashboard(dashboardId, { columnLayout: payload.columnLayout, layout: fromColumns(payload.columns) });
        setLoaded(saved);
        upsertDashboard(saved);
        if (!pendingRef.current) setSaveState('saved');
        return true;
      } catch (saveError) {
        if (!pendingRef.current) pendingRef.current = payload; // keep it for Retry
        setSaveState('error');
        setToast({ type: 'error', message: saveError.message });
        return false;
      }
    });
    return chainRef.current;
  }, [dashboardId, upsertDashboard]);

  // Leaving the page while a change waits: save it anyway.
  useEffect(() => () => {
    clearTimeout(timerRef.current);
    const payload = pendingRef.current;
    if (payload) api.updateDashboard(dashboardId, { columnLayout: payload.columnLayout, layout: fromColumns(payload.columns) }).catch(() => {});
  }, [dashboardId]);

  function startEditing(source = loaded) {
    setDraft({ columnLayout: source.columnLayout, columns: toColumns(toSlots(source.layout), source.columnLayout) });
    setSaveState('idle');
    if (widgets === null) {
      api.getDashboardWidgets()
        .then((rows) => setWidgets(Array.isArray(rows) ? rows : []))
        .catch((loadError) => { setWidgets([]); setWidgetsError(loadError.message); });
    }
  }

  function change(next) {
    setDraft(next);
    pendingRef.current = next;
    setSaveState('saving');
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(save, SAVE_DELAY);
  }

  async function finishEditing() {
    const ok = await save();
    if (!ok) return; // stay in Edit; the banner offers Retry
    setDraft(null);
    setPanel(null);
    setDropTarget(null);
  }

  const setColumns = (columns) => change({ ...draft, columns });

  function addGadget(widget, column = panel?.column ?? 0, index = 0) {
    const slot = { key: slotKey(), widgetId: widget.id, widget, available: true };
    const columns = draft.columns.map((slots) => [...slots]);
    columns[column].splice(index, 0, slot);
    setColumns(columns);
    setToast({ type: 'success', message: tr('$0 added.', widget.name) });
  }

  function moveGadget(key, direction) {
    const column = draft.columns.findIndex((slots) => slots.some((slot) => slot.key === key));
    const index = draft.columns[column].findIndex((slot) => slot.key === key);
    if (direction === 'up') setColumns(moveTo(draft.columns, key, column, index - 1));
    if (direction === 'down') setColumns(moveTo(draft.columns, key, column, index + 2));
    if (direction === 'left') setColumns(moveTo(draft.columns, key, column - 1, 0));
    if (direction === 'right') setColumns(moveTo(draft.columns, key, column + 1, 0));
  }

  function removeGadget(key) {
    setColumns(draft.columns.map((slots) => slots.filter((slot) => slot.key !== key)));
  }

  function changeLayout(columnLayout) {
    if (columnLayout === draft.columnLayout) return;
    change({ columnLayout, columns: fitColumns(draft.columns, columnLayout) });
  }

  // ---- drag and drop -------------------------------------------------------------------
  function startDrag(event, payload, label) {
    dragRef.current = payload;
    event.dataTransfer.effectAllowed = payload.type === 'widget' ? 'copy' : 'move';
    event.dataTransfer.setData(DRAG_TYPE, label);
    event.dataTransfer.setData('text/plain', label);
    if (payload.type === 'gadget') setTimeout(() => setDragging(payload.key), 0); // after the browser takes the drag image
  }

  function endDrag() {
    dragRef.current = null;
    setDragging(null);
    setDropTarget(null);
  }

  function dropAt(column, index) {
    const payload = dragRef.current;
    endDrag();
    if (!payload) return;
    if (payload.type === 'widget') addGadget(payload.widget, column, index);
    else setColumns(moveTo(draft.columns, payload.key, column, index));
  }

  async function toggleStar() {
    const next = !dashboard.starred;
    upsertDashboard({ id: dashboard.id, starred: next });
    try {
      upsertDashboard(await api.starDashboard(dashboard.id, next));
    } catch (starError) {
      upsertDashboard({ id: dashboard.id, starred: !next });
      setToast({ type: 'error', message: starError.message });
    }
  }

  const shell = (content) => (
    <div className="app-shell">
      <Header spaces={spaces} tasks={tasks} onGlobalCreate={onGlobalCreate} onOpenTask={onOpenTask} />
      <Sidebar activeSection="Dashboard" activeDashboardId={dashboardId} spaces={spaces} onNavigate={onNavigate} onCreateSpace={onCreateSpace} onOpenSpaceSettings={onOpenSpaceSettings} onDeleteSpace={onDeleteSpace} />
      <main className={`main-content dbx-main ${panel ? 'has-gadget-panel' : ''}`}>{content}</main>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );

  if (error) {
    return shell(
      <div className="dbx-state" role="alert">
        <Icon name="dashboard" size={30} />
        <strong>{error === 'not-found' ? tr('Dashboard not found') : tr('The dashboard could not be loaded')}</strong>
        <span>{error === 'not-found' ? tr('It was deleted, is no longer shared with you or was deactivated by its owner.') : error}</span>
        <button type="button" className="dbx-button" onClick={() => onNavigate('dashboards')}>{tr('All dashboards')}</button>
      </div>
    );
  }
  if (!dashboard) return shell(<div className="dbx-state">{tr('Loading dashboard…')}</div>);

  const starButton = (
    <button
      type="button"
      className={`dbx-star ${dashboard.starred ? 'is-starred' : ''}`}
      onClick={toggleStar}
      aria-pressed={dashboard.starred}
      aria-label={dashboard.starred ? tr('Unstar dashboard') : tr('Star dashboard')}
      title={dashboard.starred ? tr('Remove from starred') : tr('Star (pin to the sidebar)')}
    >
      <Icon name={dashboard.starred ? 'starFilled' : 'star'} size={18} />
    </button>
  );

  if (editing) {
    const usedIds = new Set(draft.columns.flat().map((slot) => slot.widgetId));
    const layoutOption = columnLayoutOf(draft.columnLayout);
    return shell(
      <>
        <div className="dbx-heading is-editing">
          <h1>{dashboard.name}</h1>
          <div className="dbx-head-actions">
            {starButton}
            <button type="button" className={`dbx-button dbx-add-gadget ${panel ? 'is-open' : ''}`} onClick={() => setPanel(panel ? null : { column: 0 })} aria-expanded={Boolean(panel)}>
              {tr('Add widget')}
            </button>
            <ChangeLayoutMenu value={draft.columnLayout} onChange={changeLayout} />
            <button type="button" className="dbx-button is-primary dbx-done" onClick={finishEditing}>
              {tr('Done')}
            </button>
          </div>
        </div>
        <div className="dbx-edit-banner" role="status">
          <span className="dbx-edit-banner-icon"><Icon name="edit" size={15} /></span>
          <span>{tr('You are currently editing your dashboard. Changes will be saved automatically.')}</span>
          <span className={`dbx-save-state is-${saveState}`} aria-live="polite">
            {saveState === 'saving' && tr('Saving…')}
            {saveState === 'saved' && <><Icon name="check" size={13} />{' '}{tr('All changes saved')}</>}
            {saveState === 'error' && (
              <>{tr('Changes could not be saved.')}{' '}<button type="button" className="dbx-link" onClick={save}>{tr('Retry')}</button></>
            )}
          </span>
        </div>
        <DashboardColumns
          columns={draft.columns}
          template={layoutOption.template}
          editing
          refreshKey={refreshKey}
          dragging={dragging}
          dropTarget={dropTarget}
          isDragActive={() => Boolean(dragRef.current)}
          onDropTargetChange={setDropTarget}
          onDrop={dropAt}
          onGadgetDragStart={(event, slot) => startDrag(event, { type: 'gadget', key: slot.key }, slot.widget.name)}
          onDragEnd={endDrag}
          onMove={moveGadget}
          onRemove={removeGadget}
          onAddToColumn={(column) => setPanel({ column })}
        />
        {panel && (
          <AddGadgetPanel
            widgets={widgets}
            error={widgetsError}
            usedIds={usedIds}
            targetLabel={draft.columns.length > 1 ? tr('column $0', panel.column + 1) : tr('the column')}
            onAdd={(widget) => addGadget(widget)}
            onClose={() => setPanel(null)}
            onDragStart={(event, widget) => startDrag(event, { type: 'widget', widget }, widget.name)}
            onDragEnd={endDrag}
          />
        )}
      </>
    );
  }

  const editButton = dashboard.canEdit && (
    <button type="button" className="dbx-button is-primary dbx-edit" onClick={() => startEditing()}>
      <Icon name="edit" size={14} />{' '}{tr('Edit')}</button>
  );

  // Shared with this user as View: no Edit anywhere, and the page says so.
  const viewOnly = !dashboard.canEdit && (
    <span className="dbx-pill is-view-only" title={tr('You can view this dashboard but not change it.')}><Icon name="eye" size={12} />{' '}{tr('View only')}</span>
  );

  // A new (empty) dashboard shows only its name and Edit.
  if (!dashboard.layout.length) {
    return shell(
      <>
        <div className="dbx-heading is-empty-dashboard">
          <h1>{dashboard.name}</h1>
          <div className="dbx-head-actions">{viewOnly}{editButton}</div>
        </div>
        {viewOnly && <p className="dbx-description">{tr('This dashboard has no gadgets yet.')}</p>}
      </>
    );
  }

  const viewColumns = toColumns(dashboard.layout.map((slot, index) => ({ ...slot, key: `${slot.widgetId}-${index}` })), dashboard.columnLayout);
  return shell(
    <>
      <div className="dbx-heading">
        <div className="dbx-title">
          <button type="button" className="dbx-icon-button" onClick={onBack} aria-label={tr('Back')} title={tr('Back')}><Icon name="arrowLeft" size={17} /></button>
          <h1>{dashboard.name}</h1>
          {starButton}
          <span className="dbx-code-pill">{dashboard.code}</span>
          <span className={`dbx-pill is-${dashboard.visibility}`} title={dashboard.visibility === 'shared' ? shareSummary(dashboard.sharedWith) : undefined}>{accessLabel(dashboard.visibility)}</span>
          {viewOnly}
          {dashboard.status === 'inactive' && <span className="dbx-status is-inactive">{tr('Inactive')}</span>}
        </div>
        <div className="dbx-head-actions">
          <button type="button" className="dbx-button" onClick={() => setRefreshKey((value) => value + 1)}><Icon name="refresh" size={14} />{' '}{tr('Refresh')}</button>
          {editButton}
        </div>
      </div>
      {dashboard.description && <p className="dbx-description">{tr(dashboard.description)}</p>}
      <DashboardColumns columns={viewColumns} template={columnLayoutOf(dashboard.columnLayout).template} refreshKey={refreshKey} />
    </>
  );
}
