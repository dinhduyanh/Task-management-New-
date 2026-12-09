import { useMemo, useState } from 'react';
import Icon from '../../../components/common/Icon';
import Pagination from '../../../components/common/Pagination';
import { useAppShell } from '../../../context/appShellContext';
import { canInSpace, spaceOfItem } from '../../../services/projectPermissions';
import { AssigneeCell, EditableDateCell, PriorityCell, StatusCell } from '../../SpacesList/SpacesList';
import { dateValue, formatDateTime, iconForType, isInSpace, issueKey, issueSummary, issueType } from '../../SpacesList/issueHelpers';
import './TaskTable.css';
import { tr } from '../../../i18n';
import TableEmptyState from '../../../components/common/TableEmptyState';

/**
 * My Tasks table: every cell edits the work item in place, like the List view of a
 * project. Each row follows the permissions of the project it belongs to.
 */
export default function TaskTable({
  tasks,
  allTasks = [],
  spaces = [],
  title = tr('All Tasks'),
  subtitle = '',
  onOpenTask = () => {},
  onUpdateTask = () => {},
  onChangeStatus = () => {},
  onMoveSelected = null,
  onDeleteSelected = null,
  // Server-side paging (Filters): rows are already one page; total / page come from the API.
  paging = null, // { page, pageSize, total, onPageChange, onPageSizeChange }
  // Sortable headers: sort = { field, direction }, onSort(field)
  sort = null,
  onSort = null,
  headerActions = null,
  loading = false,
  emptyTitle = tr('No tasks found'),
  emptyText = tr('Try changing your search or filters.')
}) {
  const { user } = useAppShell();
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const total = paging ? paging.total : tasks.length;
  const size = paging ? paging.pageSize : pageSize;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const currentPage = paging ? paging.page : Math.min(page, pageCount);
  const pageRows = paging ? tasks : tasks.slice((currentPage - 1) * size, currentPage * size);
  const sortHeader = (field, label, className = '') => {
    if (!onSort) return <th className={className}>{tr(label)}</th>;
    const active = sort?.field === field;
    return (
      <th className={className} aria-sort={active ? (sort.direction === 'DESC' ? 'descending' : 'ascending') : 'none'}>
        <button type="button" className={`mt-sort ${active ? 'is-active' : ''}`} onClick={() => onSort(field)} title={tr('Sort by $0', label)}>
          {tr(label)}<span className="mt-sort-icon" aria-hidden="true">{active ? (sort.direction === 'DESC' ? '↓' : '↑') : '↕'}</span>
        </button>
      </th>
    );
  };
  const visibleTaskIds = useMemo(() => pageRows.map((task) => task.id), [pageRows]);
  const selectedVisibleCount = visibleTaskIds.filter((id) => selectedTaskIds.includes(id)).length;
  const allVisibleSelected = visibleTaskIds.length > 0 && selectedVisibleCount === visibleTaskIds.length;
  const selectedTasks = tasks.filter((task) => selectedTaskIds.includes(task.id));
  const can = (key, task) => canInSpace(spaceOfItem(spaces, task), key, task, user);
  const sameProject = selectedTasks.length > 0 && selectedTasks.every((task) => String(task.spaceId) === String(selectedTasks[0].spaceId));

  const handleSelectOne = (taskId) => {
    setSelectedTaskIds((current) => (current.includes(taskId) ? current.filter((id) => id !== taskId) : [...current, taskId]));
  };
  const handleSelectAll = () => {
    if (allVisibleSelected) setSelectedTaskIds((current) => current.filter((id) => !visibleTaskIds.includes(id)));
    else setSelectedTaskIds((current) => [...new Set([...current, ...visibleTaskIds])]);
  };

  return (
    <section className="table-card" aria-label={tr('Task list')}>
      <div className="table-card-header">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="mt-header-right">
          <span className="task-count">{tr(paging ? '$0 work item$1' : '$0 task$1', total, total === 1 ? '' : 's')}</span>
          {headerActions}
        </div>
      </div>

      {selectedTasks.length > 0 && (
        <div className="mt-bulk" role="region" aria-label={tr('Selected tasks')}>
          <strong>{tr('$0 selected', selectedTasks.length)}</strong>
          {onMoveSelected && sameProject && selectedTasks.every((task) => can('task.move', task)) && (
            <button type="button" onClick={() => onMoveSelected(selectedTasks, () => setSelectedTaskIds([]))}><Icon name="spaces" size={14} />{' '}{tr('Move to project')}</button>
          )}
          {onDeleteSelected && selectedTasks.every((task) => can('task.delete', task)) && (
            <button type="button" className="danger" onClick={() => onDeleteSelected(selectedTasks, () => setSelectedTaskIds([]))}><Icon name="trash" size={14} />{' '}{tr('Delete')}</button>
          )}
          {!sameProject && <span className="mt-bulk-hint">{tr('Select tasks of one project to move them.')}</span>}
          <button type="button" onClick={() => setSelectedTaskIds([])}>{tr('Clear selection')}</button>
        </div>
      )}

      <div className="table-scroll">
        <table className="task-table">
          <thead>
            <tr>
              <th className="checkbox-column">
                <input type="checkbox" checked={allVisibleSelected} onChange={handleSelectAll} aria-label={tr('Select all visible tasks')} disabled={!pageRows.length} />
              </th>
              {sortHeader('key', 'Work', 'work-column')}
              {sortHeader('project', 'Project', 'is-center')}
              {sortHeader('assignee', 'Assignee', 'is-center')}
              {sortHeader('priority', 'Priority', 'is-center')}
              {sortHeader('status', 'Status', 'is-center')}
              {sortHeader('created', 'Create Date', 'is-center')}
              {sortHeader('startDate', 'Start Date', 'is-center')}
              {sortHeader('dueDate', 'Due Date', 'is-center')}
            </tr>
          </thead>

          <tbody className={loading ? 'is-loading' : ''} aria-busy={loading || undefined}>
            {pageRows.length > 0 ? pageRows.map((task) => {
              const space = spaceOfItem(spaces, task);
              const type = issueType(task);
              const spaceTasks = space ? allTasks.filter((item) => isInSpace(item, space)) : [];
              return (
                <tr key={task.id} className={selectedTaskIds.includes(task.id) ? 'selected-row' : ''}>
                  <td className="checkbox-column">
                    <input type="checkbox" checked={selectedTaskIds.includes(task.id)} onChange={() => handleSelectOne(task.id)} aria-label={tr('Select $0', issueKey(task))} />
                  </td>
                  <td>
                    <div className="work-cell slv-work-cell">
                      <span className={`slv-type-icon type-${type.toLowerCase().replace(/[^a-z]+/g, '-')}`} title={type}><Icon name={iconForType(type)} size={15} /></span>
                      <button type="button" className="slv-key" onClick={() => onOpenTask(task)} title={tr('Open $0 details', issueKey(task))}>{issueKey(task)}</button>
                      <button type="button" className="task-name mt-title" onClick={() => onOpenTask(task)} title={issueSummary(task)}>{issueSummary(task)}</button>
                    </div>
                  </td>
                  <td className="is-center"><span className={`mt-project ${task.readOnly ? 'is-read-only' : ''}`} title={task.readOnly ? tr('You are not a member of this project: view only') : space?.name || ''}>{task.readOnly && <Icon name="lock" size={11} />}{space?.name || task.project?.name || task.spaceCode || '—'}</span></td>
                  <td className="is-center">
                    <AssigneeCell value={task.assignee} members={space?.members || []} disabled={!can('task.assign', task)} onAssign={(member) => onUpdateTask(task.id, { assignee: member })} />
                  </td>
                  <td className="is-center"><PriorityCell value={task.priority} disabled={!can('task.update', task)} onChange={(value) => onUpdateTask(task.id, { priority: value })} /></td>
                  <td className="is-center"><StatusCell issue={task} allIssues={spaceTasks} disabled={!can('task.move', task)} onChange={(value) => onChangeStatus(task, value)} /></td>
                  <td className="date-cell is-center">{formatDateTime(dateValue(task, 'createdAt'))}</td>
                  <td className="date-cell slv-date-cell is-center"><EditableDateCell value={dateValue(task, 'startDate')} label={tr('Start Date')} disabled={!can('task.update', task)} onChange={(value) => onUpdateTask(task.id, { startDate: value })} /></td>
                  <td className="date-cell slv-date-cell is-center"><EditableDateCell value={dateValue(task, 'dueDate')} label={tr('Due Date')} disabled={!can('task.update', task)} onChange={(value) => onUpdateTask(task.id, { dueDate: value })} /></td>
                </tr>
              );
            }) : (
              <TableEmptyState
                colSpan={9}
                className="empty-state"
                icon="file"
                title={loading ? tr('Loading…') : emptyTitle}
                description={loading ? null : tr(emptyText)}
              />
            )}
          </tbody>
        </table>
      </div>
      <Pagination
        page={currentPage}
        pageSize={size}
        total={total}
        pageSizes={paging ? [20, 50, 100] : [10, 20, 50]}
        label={paging ? tr('work items') : tr('tasks')}
        onPageChange={paging ? paging.onPageChange : setPage}
        onPageSizeChange={paging ? paging.onPageSizeChange : (next) => { setPageSize(next); setPage(1); }}
      />
    </section>
  );
}
