import { useEffect, useMemo, useState } from 'react';
import Header from '../../components/layout/Header';
import Sidebar from '../../components/layout/Sidebar';
import Icon from '../../components/common/Icon';
import Toast from '../../components/common/Toast';
import PersonAvatar from '../../components/common/PersonAvatar';
import { api } from '../../services/api';
import { searchText } from '../../services/searchText';
import { ConfirmModal } from '../SpaceBacklog/SprintModals';
import SaveFilterModal from './components/SaveFilterModal';
import { classifyTokens } from '../../../shared/tql';
import './Filters.css';
// The table and modal styles of the List view are shared.
import '../SpacesList/SpacesList.css';
import '../MyTasks/components/TaskTable.css';
import '../../components/common/Pagination.css';
import { tr } from '../../i18n';
import TableEmptyState from '../../components/common/TableEmptyState';

let openCount = 0;

const TABS = [
  { id: 'all', label: 'All filters' },
  { id: 'mine', label: 'My filters' },
  { id: 'system', label: 'Default filters' },
  { id: 'shared', label: 'Shared with me' }
];

/** A query with the TQL colours (read-only). */
export function TqlText({ text }) {
  if (!text) return <span className="fl-tql-empty">{tr('All work items')}</span>;
  const tokens = classifyTokens(text);
  const parts = [];
  let at = 0;
  tokens.forEach((token, index) => {
    if (token.start > at) parts.push(text.slice(at, token.start));
    parts.push(<span key={index} className={`tql-${token.role}`}>{text.slice(token.start, token.end)}</span>);
    at = token.end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/** Filters > View all filters: saved filters of the user, the defaults and public filters. */
export default function FiltersList({ spaces = [], allTasks = [], onNavigate, onCreateSpace, onOpenSpaceSettings, onDeleteSpace, onGlobalCreate, onOpenTask }) {
  const [filters, setFilters] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState(null);

  const load = () => api.getSavedFilters()
    .then((rows) => { setFilters(rows); setError(''); })
    .catch((loadError) => setError(loadError.message || tr('Could not load the filters.')));
  useEffect(() => { load(); }, []);

  const counts = useMemo(() => {
    const list = filters || [];
    return { all: list.length, mine: list.filter((f) => f.isMine).length, system: list.filter((f) => f.isSystem).length, shared: list.filter((f) => !f.isMine && !f.isSystem).length };
  }, [filters]);

  const rows = useMemo(() => {
    const needle = searchText(query).trim();
    return (filters || []).filter((filter) => (
      tab === 'all' || (tab === 'mine' && filter.isMine) || (tab === 'system' && filter.isSystem) || (tab === 'shared' && !filter.isMine && !filter.isSystem)
    ) && (!needle || searchText(`${filter.name} ${filter.description} ${filter.tql} ${filter.owner?.fullName || ''}`).includes(needle)));
  }, [filters, tab, query]);

  const open = (filter) => onNavigate('filterSearch', { filterId: filter.id, openRequestId: `${filter.id}-${++openCount}` });

  async function copy(filter) {
    try {
      const created = await api.copySavedFilter(filter.id);
      setFilters((current) => [...(current || []), created]);
      setToast({ type: 'success', message: tr('"$0" created in My filters.', created.name) });
    } catch (copyError) { setToast({ type: 'error', message: copyError.message }); }
  }

  async function saveEdit(values) {
    try {
      const saved = await api.updateSavedFilter(editing.id, values);
      setFilters((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      setEditing(null);
      setToast({ type: 'success', message: tr('"$0" updated.', saved.name) });
      return '';
    } catch (saveError) { return saveError.message; }
  }

  async function remove() {
    try {
      await api.deleteSavedFilter(deleting.id);
      setFilters((current) => current.filter((item) => item.id !== deleting.id));
      setToast({ type: 'success', message: tr('"$0" deleted.', deleting.name) });
    } catch (deleteError) { setToast({ type: 'error', message: deleteError.message }); }
    setDeleting(null);
  }

  return (
    <div className="app-shell">
      <Header spaces={spaces} tasks={allTasks} onGlobalCreate={onGlobalCreate} onOpenTask={onOpenTask} />
      <Sidebar activeSection="Filters" activeFilterView="all" spaces={spaces} onCreateSpace={onCreateSpace} onNavigate={onNavigate} onOpenSpaceSettings={onOpenSpaceSettings} onDeleteSpace={onDeleteSpace} />
      <main className="main-content fs-page">
        <nav className="breadcrumb fs-breadcrumb" aria-label={tr('Breadcrumb')}><span>{tr('Filters')}</span><span>/</span><strong>{tr('View all filters')}</strong></nav>
        <div className="fs-head">
          <div className="fs-title"><h1>{tr('Filters')}</h1></div>
          <div className="fs-head-actions">
            <button type="button" className="slv-btn primary fl-create" onClick={() => onNavigate('filterSearch', { tql: '', openRequestId: `new-${++openCount}` })}><Icon name="plus" size={14} />{' '}{tr('Create filter')}</button>
          </div>
        </div>

        <div className="fl-toolbar">
          <div className="fl-tabs" role="tablist" aria-label={tr('Which filters')}>
            {TABS.map((item) => (
              <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'is-active' : ''} onClick={() => setTab(item.id)}>
                {tr(item.label)}<span>{counts[item.id]}</span>
              </button>
            ))}
          </div>
          <label className="fs-search fl-search">
            <Icon name="search" size={14} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr('Search filters')} aria-label={tr('Search filters')} />
          </label>
        </div>

        <section className="table-card fl-card">
          <div className="table-scroll">
            <table className="task-table fl-table">
              <thead>
                <tr>
                  <th>{tr('Name')}</th>
                  <th>{tr('Description')}</th>
                  <th>{tr('Query (TQL)')}</th>
                  <th>{tr('Owner')}</th>
                  <th>{tr('Access')}</th>
                  <th className="fl-actions-col" aria-label={tr('Actions')} />
                </tr>
              </thead>
              <tbody>
                {rows.map((filter) => (
                  <tr key={filter.id}>
                    <td>
                      <button type="button" className="fl-name" onClick={() => open(filter)} title={tr('Open $0', filter.name)}>
                        <Icon name={filter.isSystem ? 'starFilled' : 'filter'} size={14} />
                        <span>{filter.name}</span>
                      </button>
                    </td>
                    <td className="fl-desc" title={tr(filter.description)}>{tr(filter.description) || <span className="fl-muted">—</span>}</td>
                    <td><code className="fl-tql" title={filter.tql}><TqlText text={filter.tql} /></code></td>
                    <td>
                      {filter.owner
                        ? <span className="fl-owner"><PersonAvatar person={filter.owner} className="fl-owner-avatar" /><span>{filter.owner.fullName}{filter.isMine && <small>{' '}{tr('(You)')}</small>}</span></span>
                        : <span className="fl-owner"><span className="fl-owner-avatar fl-system-avatar" aria-hidden="true">T</span><span>{tr('TASKFLOW')}</span></span>}
                    </td>
                    <td><span className={`fl-access-badge is-${filter.isSystem ? 'system' : filter.visibility}`}><Icon name={filter.visibility === 'public' || filter.isSystem ? 'users' : 'lock'} size={11} />{filter.isSystem ? tr('Default') : filter.visibility === 'public' ? tr('Public') : tr('Private')}</span></td>
                    <td className="fl-actions">
                      <button type="button" onClick={() => open(filter)} aria-label={tr('Open $0', filter.name)} title={tr('Open')}><Icon name="search" size={14} /></button>
                      <button type="button" onClick={() => setEditing(filter)} disabled={!filter.permissions.edit} aria-label={tr('Edit $0', filter.name)} title={filter.permissions.edit ? tr('Rename / edit') : filter.isSystem ? tr('Default filters cannot be changed') : tr('Only the owner can edit')}><Icon name="edit" size={14} /></button>
                      <button type="button" onClick={() => copy(filter)} aria-label={tr('Copy $0', filter.name)} title={tr('Copy to My filters')}><Icon name="copy" size={14} /></button>
                      <button type="button" className="danger" onClick={() => setDeleting(filter)} disabled={!filter.permissions.delete} aria-label={tr('Delete $0', filter.name)} title={filter.permissions.delete ? tr('Delete') : tr('You cannot delete this filter')}><Icon name="trash" size={14} /></button>
                    </td>
                  </tr>
                ))}
                {filters && !rows.length && (
                  <TableEmptyState
                    colSpan={6}
                    className="empty-state"
                    icon="filter"
                    title={query ? tr('No filters match your search') : tab === 'mine' ? tr('You have not saved any filters yet') : tr('No filters here')}
                    description={tab === 'mine' && !query ? tr('Search work items, then click "Save filter".') : tr('Try another tab or search.')}
                  />
                )}
                {!filters && <TableEmptyState colSpan={6} className="empty-state" compact>{error || tr('Loading filters…')}</TableEmptyState>}
              </tbody>
            </table>
          </div>
          <footer className="pg-foot fl-foot"><span>{tr('$0/$1 filters', rows.length, counts.all)}</span><button type="button" onClick={load} aria-label={tr('Refresh filters')} title={tr('Refresh')}><Icon name="refresh" size={13} /></button></footer>
        </section>
      </main>

      {editing && (
        <SaveFilterModal title={tr('Edit filter')} submitLabel={tr('Save')} initial={editing} tql={editing.tql} showQuery onClose={() => setEditing(null)} onSubmit={saveEdit} />
      )}
      {deleting && (
        <ConfirmModal title={tr('Delete "$0"?', deleting.name)} message={deleting.visibility === 'public' ? tr('Other people using this public filter will lose it too. This cannot be undone.') : tr('This cannot be undone.')} onClose={() => setDeleting(null)} onConfirm={remove} />
      )}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
