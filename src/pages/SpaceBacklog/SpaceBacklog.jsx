import { useEffect, useMemo, useRef, useState } from 'react';
import Header from '../../components/layout/Header';
import Sidebar from '../../components/layout/Sidebar';
import Icon from '../../components/common/Icon';
import Toast from '../../components/common/Toast';
import { api } from '../../services/api';
import TaskDetailDrawer from '../SpacesList/TaskDetailDrawer';
import { IssueModal, StartTransitionModal } from '../SpacesList/SpacesList';
import IssueToolbar from '../SpacesList/IssueToolbar';
import ProjectHeader from '../SpacesList/ProjectHeader';
import { isFeatureVisible, navigateProjectTab } from '../SpacesList/projectNavigation';
import useIssueFilters from '../SpacesList/useIssueFilters';
import { assigneeName, isInSpace, issueKey } from '../SpacesList/issueHelpers';
import { getChildIssues } from '../SpacesList/workflows';
import { ISSUE_DRAG_TYPE } from '../SpaceBoard/BoardCard';
import BacklogRow from './BacklogRow';
import MenuButton from './MenuButton';
import useSprints from './useSprints';
import { CompleteSprintModal, ConfirmModal, SprintFormModal } from './SprintModals';
import {
  BACKLOG_ID,
  DEFAULT_VIEW_SETTINGS,
  daysLeft,
  formatShortDate,
  groupByList,
  insertIds,
  isPlannable,
  summarize
} from './backlogModel';
import { useProjectPermissions } from '../../services/projectPermissions';
import './SpaceBacklog.css';
import { tr } from '../../i18n';
import Select from '../../components/common/Select';

const SETTINGS_KEY = 'taskflow.backlog.view';

function readSettings() {
  try {
    return { ...DEFAULT_VIEW_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return DEFAULT_VIEW_SETTINGS;
  }
}

function StatusCounters({ counts }) {
  return (
    <span className="bl-counters" aria-label={tr('$0 to do, $1 in progress, $2 done', counts.todo, counts.progress, counts.done)}>
      <span className="is-todo" title={tr('To do')}>{counts.todo}</span>
      <span className="is-progress" title={tr('In progress')}>{counts.progress}</span>
      <span className="is-done" title={tr('Done')}>{counts.done}</span>
    </span>
  );
}

function PlanIllustration() {
  return (
    <svg className="bl-plan-art" width="76" height="64" viewBox="0 0 76 64" aria-hidden="true">
      <path d="M14 4 30 30H-2Z" transform="translate(4 2)" fill="#a77cf2" />
      <circle cx="38" cy="32" r="13" fill="#f59e0b" />
      <rect x="40" y="36" width="22" height="22" rx="2" fill="#7ab800" />
      <path d="M6 44c10 8 28 8 46-6" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function ViewSettings({ settings, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const toggle = (key) => onChange({ ...settings, [key]: !settings[key] });
  return (
    <div className="bl-menu-wrap" ref={ref}>
      <button type="button" className="bl-icon-button bl-tool" aria-label={tr('View settings')} title={tr('View settings')} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Icon name="sliders" size={16} />
      </button>
      {open && (
        <div className="bl-menu bl-settings align-right">
          <div className="bl-menu-heading">{tr('View settings')}</div>
          <label><input type="checkbox" checked={settings.showEpics} onChange={() => toggle('showEpics')} />{' '}{tr('Show Epics and Features')}</label>
          <label><input type="checkbox" checked={settings.showSubtasks} onChange={() => toggle('showSubtasks')} />{' '}{tr('Show Sub-tasks')}</label>
          <label><input type="checkbox" checked={settings.showEstimates} onChange={() => toggle('showEstimates')} />{' '}{tr('Show estimates')}</label>
          <p>{tr('Epics, Features and Sub-tasks are usually planned through their child or parent work items.')}</p>
        </div>
      )}
    </div>
  );
}

function InsightsPanel({ sprints, summaries, onClose }) {
  const active = sprints.find((sprint) => sprint.status === 'active');
  const activeSummary = active ? summaries.get(String(active.id)) : null;
  const backlog = summaries.get(BACKLOG_ID);
  const future = sprints.filter((sprint) => sprint.status === 'future');
  const percent = (part, total) => (total ? Math.round((part / total) * 100) : 0);
  const remaining = active ? daysLeft(active.endDate) : null;
  return (
    <aside className="bl-insights" aria-label={tr('Backlog insights')}>
      <header>
        <h2>{tr('Insights')}</h2>
        <button type="button" className="bl-icon-button" onClick={onClose} aria-label={tr('Close insights')}><Icon name="close" size={15} /></button>
      </header>
      <section>
        <h3>{tr('Active sprint')}</h3>
        {active && activeSummary ? (
          <>
            <p className="bl-insights-title">{active.name}</p>
            <p className="bl-insights-muted">
              {formatShortDate(active.startDate)} – {formatShortDate(active.endDate)}
              {remaining !== null && ` · ${remaining >= 0 ? `${remaining} day${remaining === 1 ? '' : 's'} left` : `${-remaining} day${remaining === -1 ? '' : 's'} over`}`}
            </p>
            {active.goal && <p className="bl-insights-goal">{active.goal}</p>}
            <div className="bl-progress" role="img" aria-label={tr('$0 of $1 work items done', activeSummary.counts.done, activeSummary.total)}>
              <span className="is-done" style={{ width: `${percent(activeSummary.counts.done, activeSummary.total)}%` }} />
              <span className="is-progress" style={{ width: `${percent(activeSummary.counts.progress, activeSummary.total)}%` }} />
            </div>
            <dl>
              <div><dt>{tr('Work items done')}</dt><dd>{activeSummary.counts.done} / {activeSummary.total}</dd></div>
              <div><dt>{tr('Estimate done')}</dt><dd>{activeSummary.doneEstimate} / {activeSummary.estimate}</dd></div>
            </dl>
          </>
        ) : <p className="bl-insights-muted">{tr('No sprint is running.')}</p>}
      </section>
      <section>
        <h3>{tr('Planning')}</h3>
        <dl>
          <div><dt>{tr('Future sprints')}</dt><dd>{future.length}</dd></div>
          <div><dt>{tr('Backlog work items')}</dt><dd>{backlog?.total ?? 0}</dd></div>
          <div><dt>{tr('Backlog estimate')}</dt><dd>{backlog?.estimate ?? 0}</dd></div>
        </dl>
      </section>
    </aside>
  );
}

export default function SpaceBacklog({
  space = {},
  tasks = [],
  spaces = [],
  onNavigate = () => {},
  onCreateSpace = () => {},
  onOpenSpaceSettings = () => {},
  onDeleteSpace = () => {},
  onCreateTask = () => {},
  onUpdateTask = () => {},
  onDeleteTasks = () => {},
  onRankTasks = async () => false,
  onRefreshTasks = () => {},
  onGlobalCreate = () => {},
  onOpenTask = () => {}
}) {
  const { sprints, setSprints, error: loadError, reload: reloadSprints } = useSprints(space.id);
  const [settings, setSettingsState] = useState(readSettings);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [collapsedLists, setCollapsedLists] = useState(() => new Set());
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [detailIssueId, setDetailIssueId] = useState(null);
  const [createRequest, setCreateRequest] = useState(null); // { listId, parentId, allowedIssueTypes }
  const [sprintForm, setSprintForm] = useState(null); // { mode, sprint }
  const [completeSprint, setCompleteSprint] = useState(null);
  const [confirm, setConfirm] = useState(null); // { title, message, confirmLabel, onConfirm }
  const [startRequest, setStartRequest] = useState(null); // { issue, status }
  const [startAssigneeId, setStartAssigneeId] = useState('');
  const [dragIds, setDragIds] = useState(null);
  const [drop, setDrop] = useState(null); // { listId, rowId, position }
  const [toast, setToast] = useState(null);

  function setSettings(next) {
    setSettingsState(next);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* per-viewer preference only */ }
  }

  const { can } = useProjectPermissions(space);
  const maySprintCreate = can('sprint.create');
  const maySprintUpdate = can('sprint.update');
  const maySprintDelete = can('sprint.delete');
  const inSpace = useMemo(() => (Array.isArray(tasks) ? tasks : []).filter((task) => isInSpace(task, space)), [tasks, space]);
  const plannable = useMemo(() => inSpace.filter((issue) => isPlannable(issue, settings)), [inSpace, settings]);
  const filters = useIssueFilters(plannable);
  const sortedByFilter = filters.orderBy !== 'All';
  const visibleOrder = useMemo(() => new Map(filters.filtered.map((issue, index) => [String(issue.id), index])), [filters.filtered]);

  const sprintList = useMemo(() => sprints || [], [sprints]);
  const openSprints = sprintList.filter((sprint) => sprint.status !== 'completed');
  const lists = useMemo(() => groupByList(plannable, sprintList), [plannable, sprintList]);
  const visibleLists = useMemo(() => {
    const result = new Map();
    lists.forEach((items, id) => {
      const shown = items.filter((issue) => visibleOrder.has(String(issue.id)));
      if (sortedByFilter) shown.sort((a, b) => visibleOrder.get(String(a.id)) - visibleOrder.get(String(b.id)));
      result.set(id, shown);
    });
    return result;
  }, [lists, visibleOrder, sortedByFilter]);
  const summaries = useMemo(() => new Map([...lists].map(([id, items]) => [id, summarize(items)])), [lists]);
  const childCounts = useMemo(() => new Map(inSpace.map((issue) => [String(issue.id), getChildIssues(issue, inSpace).length])), [inSpace]);

  const totalCount = [...lists.values()].reduce((sum, items) => sum + items.length, 0);
  const visibleCount = [...visibleLists.values()].reduce((sum, items) => sum + items.length, 0);
  const totalEstimate = [...summaries.values()].reduce((sum, item) => sum + item.estimate, 0);
  const visibleEstimate = [...visibleLists.values()].reduce((sum, items) => sum + summarize(items).estimate, 0);
  const hasActiveSprint = openSprints.some((sprint) => sprint.status === 'active');
  const listName = (listId) => listId === BACKLOG_ID ? 'Backlog' : openSprints.find((sprint) => String(sprint.id) === listId)?.name || 'Sprint';
  const listOf = (issueId) => [...lists].find(([, items]) => items.some((issue) => String(issue.id) === String(issueId)))?.[0] || BACKLOG_ID;
  const visualOrderIds = [...visibleLists.values()].flat().map((issue) => String(issue.id));

  async function moveIssues(ids, targetListId, beforeId = null) {
    const targetIds = (lists.get(targetListId) || []).map((issue) => String(issue.id));
    const nextIds = insertIds(targetIds, ids, beforeId);
    if (nextIds.join() === targetIds.join()) return;
    const ok = await onRankTasks(nextIds, targetListId === BACKLOG_ID ? null : targetListId);
    if (!ok) {
      setToast({ type: 'error', message: tr('The work items could not be moved. Please try again.') });
      return;
    }
    const sameList = ids.every((id) => listOf(id) === targetListId);
    if (!sameList) {
      setToast({ type: 'success', message: `${ids.length === 1 ? issueKey(inSpace.find((issue) => String(issue.id) === String(ids[0])) || {}) : `${ids.length} work items`} moved to ${listName(targetListId)}.` });
    }
  }

  function moveToEdge(issue, edge) {
    const listId = listOf(issue.id);
    const ids = (lists.get(listId) || []).map((item) => String(item.id));
    const first = ids.find((id) => id !== String(issue.id)) || null;
    moveIssues([String(issue.id)], listId, edge === 'top' ? first : null);
  }

  // ---- drag and drop -------------------------------------------------------------
  function dragIdsFor(issue) {
    const id = String(issue.id);
    return selectedIds.has(id) ? visualOrderIds.filter((item) => selectedIds.has(item)) : [id];
  }

  function handleRowDragOver(event, listId, issue) {
    if (!Array.from(event.dataTransfer.types || []).includes(ISSUE_DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    const position = sortedByFilter ? null : (event.clientY < rect.top + rect.height / 2 ? 'before' : 'after');
    const next = { listId, rowId: position ? String(issue.id) : null, position };
    if (!drop || drop.listId !== next.listId || drop.rowId !== next.rowId || drop.position !== next.position) setDrop(next);
  }

  function handleListDragOver(event, listId) {
    if (!Array.from(event.dataTransfer.types || []).includes(ISSUE_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (!drop || drop.listId !== listId || drop.rowId) setDrop({ listId, rowId: null, position: null });
  }

  function handleDrop(event, listId) {
    event.preventDefault();
    event.stopPropagation();
    let ids = [];
    try { ids = JSON.parse(event.dataTransfer.getData(ISSUE_DRAG_TYPE) || '[]'); } catch { ids = []; }
    const target = drop && drop.listId === listId ? drop : { listId, rowId: null, position: null };
    setDrop(null);
    setDragIds(null);
    if (!ids.length) return;
    const locked = ids.map((id) => inSpace.find((issue) => String(issue.id) === String(id))).filter((issue) => issue && !can('task.move', issue));
    if (locked.length) {
      setToast({ type: 'error', message: tr('You do not have the Move task permission for $0.', locked.map(issueKey).join(', ')) });
      return;
    }
    let beforeId = null;
    if (target.rowId) {
      const full = (lists.get(listId) || []).map((issue) => String(issue.id));
      if (target.position === 'before') beforeId = target.rowId;
      else {
        const index = full.indexOf(target.rowId);
        beforeId = full.slice(index + 1).find((id) => !ids.includes(id)) || null;
      }
    }
    moveIssues(ids, listId, beforeId);
    setSelectedIds(new Set());
  }

  // ---- work item actions --------------------------------------------------------
  function changeStatus(issue, status) {
    if (status === 'In Progress' && !assigneeName(issue)) {
      setStartRequest({ issue, status });
      setStartAssigneeId('');
      return;
    }
    onUpdateTask(issue.id, { status });
  }

  function confirmDeleteIssues(ids) {
    const label = ids.length === 1 ? issueKey(inSpace.find((issue) => String(issue.id) === ids[0]) || {}) : `${ids.length} work items`;
    setConfirm({
      title: `Delete ${label}?`,
      message: tr('$0 will be permanently deleted. This cannot be undone.', label),
      onConfirm: () => {
        onDeleteTasks(ids);
        setSelectedIds(new Set());
        setToast({ type: 'success', message: tr('$0 deleted.', label) });
      }
    });
  }

  function toggleSelected(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleList(listId) {
    setCollapsedLists((current) => {
      const next = new Set(current);
      if (next.has(listId)) next.delete(listId);
      else next.add(listId);
      return next;
    });
  }

  // ---- sprint actions -------------------------------------------------------------
  async function createSprint() {
    try {
      const sprint = await api.createSprint(space.id);
      setSprints((current) => [...(current || []), sprint]);
      setToast({ type: 'success', message: tr('$0 created.', sprint.name) });
    } catch (error) {
      setToast({ type: 'error', message: error.message });
    }
  }

  async function submitSprintForm(values) {
    const { mode, sprint } = sprintForm;
    try {
      const saved = mode === 'start' ? await api.startSprint(sprint.id, values) : await api.updateSprint(sprint.id, values);
      setSprints((current) => current.map((item) => item.id === saved.id ? saved : item));
      if (mode === 'start') setToast({ type: 'success', message: tr('$0 started.', saved.name) });
      return '';
    } catch (error) {
      return error.message;
    }
  }

  async function submitComplete(moveTo) {
    try {
      const result = await api.completeSprint(completeSprint.id, moveTo);
      reloadSprints();
      onRefreshTasks();
      setToast({ type: 'success', message: tr('$0 completed$1.', result.sprint.name, result.movedCount ? `; ${result.movedCount} open work item${result.movedCount === 1 ? '' : 's'} moved to ${result.target ? result.target.name : 'Backlog'}` : '') });
      return '';
    } catch (error) {
      return error.message;
    }
  }

  function confirmDeleteSprint(sprint) {
    const count = (lists.get(String(sprint.id)) || []).length;
    setConfirm({
      title: `Delete ${sprint.name}?`,
      message: count
        ? tr('Its $0 work item$1 will move to the backlog. The work items are not deleted.', count, count === 1 ? '' : 's')
        : tr('This sprint has no work items.'),
      onConfirm: async () => {
        try {
          await api.deleteSprint(sprint.id);
          setSprints((current) => current.filter((item) => item.id !== sprint.id));
          onRefreshTasks();
          setToast({ type: 'success', message: tr('$0 deleted.', sprint.name) });
        } catch (error) {
          setToast({ type: 'error', message: error.message });
        }
      }
    });
  }

  // ---- rendering ------------------------------------------------------------------
  const moveTargetsFor = (listId) => [
    ...openSprints.filter((sprint) => String(sprint.id) !== listId).map((sprint) => ({ id: String(sprint.id), name: sprint.name })),
    ...(listId !== BACKLOG_ID ? [{ id: BACKLOG_ID, name: 'Backlog' }] : [])
  ];

  function renderRows(listId) {
    const items = visibleLists.get(listId) || [];
    return items.map((issue) => {
      const id = String(issue.id);
      return (
        <BacklogRow
          key={id}
          issue={issue}
          allIssues={inSpace}
          childCount={childCounts.get(id) || 0}
          selected={selectedIds.has(id)}
          showEstimate={settings.showEstimates}
          dragging={Boolean(dragIds?.includes(id))}
          dropPosition={drop && drop.listId === listId && drop.rowId === id ? drop.position : null}
          moveTargets={moveTargetsFor(listId)}
          onToggleSelect={() => toggleSelected(id)}
          onOpen={() => setDetailIssueId(issue.id)}
          onStatusChange={(status) => changeStatus(issue, status)}
          onEstimateChange={(estimate) => onUpdateTask(issue.id, { estimate })}
          onMove={(targetId) => moveIssues([id], targetId)}
          onMoveToEdge={(edge) => moveToEdge(issue, edge)}
          onDelete={() => confirmDeleteIssues([id])}
          onDragStart={(event) => {
            const ids = dragIdsFor(issue);
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(ISSUE_DRAG_TYPE, JSON.stringify(ids));
            event.dataTransfer.setData('text/plain', ids.length > 1 ? `${ids.length} work items` : `${issueKey(issue)}`);
            setDragIds(ids);
          }}
          onDragEnd={() => { setDragIds(null); setDrop(null); }}
          onDragOver={(event) => handleRowDragOver(event, listId, issue)}
          onDrop={(event) => handleDrop(event, listId)}
          canMove={can('task.move', issue)}
          canUpdate={can('task.update', issue)}
          canDelete={can('task.delete', issue)}
        />
      );
    });
  }

  function renderSection({ listId, sprint = null }) {
    const all = lists.get(listId) || [];
    const shown = visibleLists.get(listId) || [];
    const summary = summaries.get(listId) || summarize([]);
    const collapsed = collapsedLists.has(listId);
    const isBacklog = listId === BACKLOG_ID;
    const selectedInList = shown.filter((issue) => selectedIds.has(String(issue.id)));
    const allSelected = shown.length > 0 && selectedInList.length === shown.length;
    const title = isBacklog ? 'Backlog' : sprint.name;
    const startBlocked = sprint && sprint.status === 'future' && (hasActiveSprint ? tr('Complete the active sprint first.') : all.length === 0 ? tr('Add work items to start this sprint.') : '');
    const isDropTarget = drop && drop.listId === listId && !drop.rowId;

    return (
      <section
        key={listId}
        className={`bl-section ${isBacklog ? 'is-backlog' : ''} ${sprint?.status === 'active' ? 'is-active' : ''} ${isDropTarget ? 'is-drop-target' : ''}`}
        aria-label={tr('$0, $1 work items', title, all.length)}
        onDragOver={(event) => handleListDragOver(event, listId)}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDrop(null); }}
        onDrop={(event) => handleDrop(event, listId)}
      >
        <header className="bl-section-head">
          <input
            type="checkbox"
            className="bl-check"
            checked={allSelected}
            disabled={!shown.length}
            ref={(node) => { if (node) node.indeterminate = selectedInList.length > 0 && !allSelected; }}
            onChange={() => setSelectedIds((current) => {
              const next = new Set(current);
              shown.forEach((issue) => (allSelected ? next.delete(String(issue.id)) : next.add(String(issue.id))));
              return next;
            })}
            aria-label={tr('Select all work items in $0', title)}
          />
          <button type="button" className="bl-collapse" aria-expanded={!collapsed} aria-label={collapsed ? tr('Expand $0', title) : tr('Collapse $0', title)} onClick={() => toggleList(listId)}>
            <Icon name="chevron" size={15} />
          </button>
          <h2>{title}</h2>
          {sprint?.status === 'active' && <span className="bl-active-badge">{tr('Active')}</span>}
          {sprint && (
            <button type="button" className="bl-dates" disabled={!maySprintUpdate} onClick={() => setSprintForm({ mode: 'edit', sprint })}>
              <Icon name="edit" size={14} />
              {sprint.startDate || sprint.endDate
                ? `${formatShortDate(sprint.startDate) || '…'} – ${formatShortDate(sprint.endDate) || '…'}`
                : tr('Add dates')}
            </button>
          )}
          <span className="bl-count">{tr('($0$1 work item$2)', shown.length !== all.length ? tr('$0 of ', shown.length) : '', all.length, all.length === 1 ? '' : 's')}</span>
          <span className="bl-head-spacer" />
          {settings.showEstimates && summary.estimate > 0 && <span className="bl-points" title={tr('Total estimate')}>{tr('$0 pts', summary.estimate)}</span>}
          <StatusCounters counts={summary.counts} />
          {isBacklog && maySprintCreate && (
            <button type="button" className="bl-button" onClick={createSprint}>{tr('Create sprint')}</button>
          )}
          {sprint?.status === 'future' && maySprintUpdate && (
            <button
              type="button"
              className="bl-button"
              disabled={Boolean(startBlocked)}
              title={startBlocked || undefined}
              onClick={() => setSprintForm({ mode: 'start', sprint })}
            >{tr('Start sprint')}</button>
          )}
          {sprint?.status === 'active' && (
            <>
              {isFeatureVisible(space, 'Active Sprints') && <button type="button" className="bl-button" onClick={() => navigateProjectTab(onNavigate, space, 'Active Sprints')}>{tr('Open board')}</button>}
              {maySprintUpdate && <button type="button" className="bl-button is-primary" onClick={() => setCompleteSprint(sprint)}>{tr('Complete sprint')}</button>}
            </>
          )}
          {sprint && (maySprintUpdate || maySprintDelete) && (
            <MenuButton
              label={tr('$0 actions', sprint.name)}
              items={[
                ...(maySprintUpdate ? [{ label: tr('Edit sprint'), onSelect: () => setSprintForm({ mode: 'edit', sprint }) }] : []),
                ...(maySprintDelete ? [{ label: tr('Delete sprint'), danger: true, onSelect: () => confirmDeleteSprint(sprint) }] : [])
              ]}
            />
          )}
        </header>

        {sprint?.goal && !collapsed && <p className="bl-goal"><strong>{tr('Goal:')}</strong> {sprint.goal}</p>}

        {!collapsed && (
          <>
            <div className="bl-list">
              {shown.length > 0 ? renderRows(listId) : (
                all.length > 0
                  ? <div className="bl-empty">{tr('No work items match your filters.')}</div>
                  : isBacklog
                    ? <div className="bl-empty bl-dropzone">{tr('Your backlog is empty. Create work items or drag them here from a sprint.')}</div>
                    : (
                      <div className="bl-dropzone bl-plan">
                        <PlanIllustration />
                        <div>
                          <strong>{tr('Plan your sprint')}</strong>
                          <p>{tr('Drag work items from the')}{' '}<b>{tr('Backlog')}</b>{' '}{tr('section or create new ones to plan the work for this sprint. Select')}{' '}<b>{tr('Start sprint')}</b>{' '}{tr('when you\'re ready.')}</p>
                        </div>
                      </div>
                    )
              )}
            </div>
            {can('task.create') && (
              <button type="button" className="bl-create" onClick={() => setCreateRequest({ listId, parentId: '', allowedIssueTypes: null })}>
                <Icon name="plus" size={15} />{' '}{tr('Create')}</button>
            )}
          </>
        )}
      </section>
    );
  }

  const detailIssue = detailIssueId === null ? null : inSpace.find((issue) => String(issue.id) === String(detailIssueId));
  const selectedList = visualOrderIds.filter((id) => selectedIds.has(id));

  return (
    <div className="app-shell spaces-list-shell">
      <Header spaces={spaces} tasks={tasks} onGlobalCreate={onGlobalCreate} onOpenTask={onOpenTask} />
      <Sidebar activeSection="Spaces" activeSpaceId={space.id} spaces={spaces} onCreateSpace={onCreateSpace} onNavigate={onNavigate} onOpenSpaceSettings={onOpenSpaceSettings} onDeleteSpace={onDeleteSpace} />

      <main className="spaces-list-main bl-main">
        <ProjectHeader space={space} title={tr('$0 backlog', space.code || space.name || 'Space')} activeTab="Backlog" onNavigate={onNavigate} />

        <IssueToolbar filters={filters} collapsible searchPlaceholder={tr('Search backlog')} searchLabel={tr('Search backlog')}>
          <div className="bl-tools">
            <button type="button" className={`bl-icon-button bl-tool ${insightsOpen ? 'is-on' : ''}`} aria-label={tr('Insights')} title={tr('Insights')} aria-pressed={insightsOpen} onClick={() => setInsightsOpen((value) => !value)}>
              <Icon name="chart" size={16} />
            </button>
            <ViewSettings settings={settings} onChange={setSettings} />
            <MenuButton
              label={tr('More backlog actions')}
              className="bl-tool"
              items={[
                ...(maySprintCreate ? [{ label: tr('Create sprint'), onSelect: createSprint }] : []),
                { label: tr('Expand all'), onSelect: () => setCollapsedLists(new Set()) },
                { label: tr('Collapse all'), onSelect: () => setCollapsedLists(new Set([...lists.keys()])) }
              ]}
            />
          </div>
        </IssueToolbar>

        {selectedList.length > 0 && (
          <div className="bl-bulk" role="region" aria-label={tr('Selected work items')}>
            <strong>{tr('$0 selected', selectedList.length)}</strong>
            {selectedList.every((id) => can('task.move', inSpace.find((issue) => String(issue.id) === id))) && <label>{tr('Move to')}<Select size="sm" value="" onChange={(event) => { if (event.target.value) { moveIssues(selectedList, event.target.value); setSelectedIds(new Set()); } }}>
                <option value="">{tr('Choose…')}</option>
                {openSprints.map((sprint) => <option key={sprint.id} value={String(sprint.id)}>{sprint.name}</option>)}
                <option value={BACKLOG_ID}>{tr('Backlog')}</option>
              </Select>
            </label>}
            {selectedList.every((id) => can('task.delete', inSpace.find((issue) => String(issue.id) === id))) && <button type="button" className="danger" onClick={() => confirmDeleteIssues(selectedList)}><Icon name="trash" size={14} />{' '}{tr('Delete')}</button>}
            <button type="button" onClick={() => setSelectedIds(new Set())}>{tr('Clear selection')}</button>
          </div>
        )}

        {sortedByFilter && <p className="bl-hint"><Icon name="info" size={14} />{' '}{tr('Sorted by “$0”. Reset Order by to drag work items into a custom order.', filters.orderBy)}</p>}

        <div className={`bl-layout ${insightsOpen ? 'with-insights' : ''}`}>
          <div className="bl-sections">
            {loadError && (
              <div className="bl-error" role="alert">
                {loadError} <button type="button" onClick={reloadSprints}>{tr('Retry')}</button>
              </div>
            )}
            {sprints === null && !loadError && <div className="bl-loading">{tr('Loading sprints…')}</div>}
            {sprints !== null && openSprints.map((sprint) => renderSection({ listId: String(sprint.id), sprint }))}
            {sprints !== null && (
              <div className="bl-summary">
                <span>{tr('$0 of $1 work items visible', visibleCount, totalCount)}</span>
                {settings.showEstimates && (
                  <>
                    <span className="bl-divider" aria-hidden="true">|</span>
                    <span>{tr('Estimate:')}{' '}<strong>{visibleEstimate}</strong>{' '}{tr('of')}{' '}<strong>{totalEstimate}</strong></span>
                  </>
                )}
              </div>
            )}
            {sprints !== null && renderSection({ listId: BACKLOG_ID })}
          </div>
          {insightsOpen && sprints !== null && <InsightsPanel sprints={sprintList} summaries={summaries} onClose={() => setInsightsOpen(false)} />}
        </div>
      </main>

      <Toast toast={toast} onClose={() => setToast(null)} />

      {detailIssue && (
        <TaskDetailDrawer
          issue={detailIssue}
          allIssues={inSpace}
          space={space}
          onClose={() => setDetailIssueId(null)}
          onUpdateTask={onUpdateTask}
          onDeleteTask={(issue) => { onDeleteTasks([issue.id]); setDetailIssueId(null); }}
          onCloneTask={(payload) => onCreateTask(payload)}
          onCreateChild={(parentIssue, allowedIssueTypes) => setCreateRequest({ listId: listOf(parentIssue.id), parentId: String(parentIssue.id), allowedIssueTypes })}
          onOpenIssue={(issueId) => setDetailIssueId(issueId)}
        />
      )}

      {createRequest && (
        <IssueModal
          space={space}
          existingIssues={inSpace}
          initialParentId={createRequest.parentId}
          allowedIssueTypes={createRequest.allowedIssueTypes}
          onClose={() => setCreateRequest(null)}
          onCreate={async (payload) => {
            const { listId } = createRequest;
            const created = await onCreateTask({ ...payload, sprintId: listId === BACKLOG_ID ? null : listId });
            if (created) setToast({ type: 'success', message: tr('$0 created in $1.', issueKey(created), listName(listId)) });
            return created;
          }}
        />
      )}

      {sprintForm && (
        <SprintFormModal
          sprint={sprintForm.sprint}
          mode={sprintForm.mode}
          itemCount={(lists.get(String(sprintForm.sprint.id)) || []).length}
          onClose={() => setSprintForm(null)}
          onSubmit={submitSprintForm}
        />
      )}

      {completeSprint && (
        <CompleteSprintModal
          sprint={completeSprint}
          summary={summaries.get(String(completeSprint.id)) || summarize([])}
          futureSprints={openSprints.filter((sprint) => sprint.status === 'future')}
          onClose={() => setCompleteSprint(null)}
          onSubmit={submitComplete}
        />
      )}

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          onClose={() => setConfirm(null)}
          onConfirm={() => { confirm.onConfirm(); setConfirm(null); }}
        />
      )}

      {startRequest && (
        <StartTransitionModal
          issues={[startRequest.issue]}
          members={space.members}
          assigneeId={startAssigneeId}
          onAssigneeChange={setStartAssigneeId}
          onClose={() => setStartRequest(null)}
          onConfirm={(assignee) => {
            onUpdateTask(startRequest.issue.id, { status: startRequest.status, assignee });
            setStartRequest(null);
          }}
        />
      )}
    </div>
  );
}
