import { useMemo, useState } from 'react';
import Header from '../../components/layout/Header';
import Sidebar from '../../components/layout/Sidebar';
import Icon from '../../components/common/Icon';
import Pagination from '../../components/common/Pagination';
import Toast from '../../components/common/Toast';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import MenuButton from '../SpaceBacklog/MenuButton';
import { ConfirmModal } from '../SpaceBacklog/SprintModals';
import DashboardFormModal from './DashboardFormModal';
import { accessLabel, shareSummary, sortWithFavoritesFirst } from '../../services/dashboards';
import './Dashboards.css';
import { searchText } from '../../services/searchText';
import { tr } from '../../i18n';
import Select from '../../components/common/Select';
import TableEmptyState from '../../components/common/TableEmptyState';

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (number) => String(number).padStart(2, '0');
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

/**
 * View all dashboard: every dashboard the user may open. Search by name, filter by access,
 * create one in place (Private / Public / Share to) and star favourites, which stay on top.
 */
export default function DashboardsList({
  spaces = [],
  tasks = [],
  onNavigate = () => {},
  onCreateSpace = () => {},
  onOpenSpaceSettings = () => {},
  onDeleteSpace = () => {},
  onGlobalCreate = () => {},
  onOpenTask = () => {}
}) {
  const { dashboards, upsertDashboard, removeDashboard, reloadDashboards } = useAppShell();
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState('all');
  const [form, setForm] = useState(null); // { dashboard: null } to create, { dashboard } to edit access
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState(null);

  const filtered = useMemo(() => {
    const needle = searchText(name).trim();
    return sortWithFavoritesFirst(dashboards
      .filter((item) => !needle || searchText(item.name).includes(needle))
      .filter((item) => visibility === 'all' || item.visibility === visibility));
  }, [dashboards, name, visibility]);
  const hasFilters = Boolean(name || visibility !== 'all');
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const filterSetter = (setter) => (value) => { setter(value); setPage(1); };

  async function toggleStar(dashboard) {
    upsertDashboard({ ...dashboard, starred: !dashboard.starred });
    try {
      upsertDashboard(await api.starDashboard(dashboard.id, !dashboard.starred));
    } catch (error) {
      upsertDashboard(dashboard);
      setToast({ type: 'error', message: error.message });
    }
  }

  async function setDashboardStatus(dashboard, next) {
    try {
      upsertDashboard(await api.updateDashboard(dashboard.id, { status: next }));
      setToast({ type: 'success', message: tr('$0 is now $1.', dashboard.name, next) });
    } catch (error) {
      setToast({ type: 'error', message: error.message });
    }
  }

  async function submitForm(values) {
    if (form?.dashboard) {
      const saved = await api.updateDashboard(form.dashboard.id, values);
      upsertDashboard(saved);
      setToast({ type: 'success', message: tr('$0 updated.', saved.name) });
    } else {
      // A new dashboard is empty: open it (name + Edit); widgets are added with Edit.
      const saved = await api.createDashboard(values);
      upsertDashboard(saved);
      setForm(null);
      onNavigate('dashboard', { id: saved.id });
      return;
    }
    setForm(null);
  }

  function confirmDelete(dashboard) {
    setConfirm({
      title: tr('Delete $0?', dashboard.name),
      message: tr('The dashboard is deleted for everyone. Its widgets stay available in System settings.'),
      onConfirm: async () => {
        try {
          await api.deleteDashboard(dashboard.id);
          removeDashboard(dashboard.id);
          setToast({ type: 'success', message: tr('$0 deleted.', dashboard.name) });
        } catch (error) {
          setToast({ type: 'error', message: error.message });
          reloadDashboards();
        }
      }
    });
  }

  return (
    <div className="app-shell">
      <Header spaces={spaces} tasks={tasks} onGlobalCreate={onGlobalCreate} onOpenTask={onOpenTask} />
      <Sidebar activeSection="Dashboard" spaces={spaces} onNavigate={onNavigate} onCreateSpace={onCreateSpace} onOpenSpaceSettings={onOpenSpaceSettings} onDeleteSpace={onDeleteSpace} />

      <main className="main-content dbx-main">
        <div className="dbx-heading">
          <h1>{tr('View all dashboard')}{' '}<span className="dbx-total">( {dashboards.length} )</span></h1>
          <button type="button" className="dbx-button is-primary dbx-new" onClick={() => setForm({ dashboard: null })}>
            <Icon name="plus" size={15} />{' '}{tr('New dashboard')}</button>
        </div>

        <div className="dbx-toolbar" role="search">
          <label className="dbx-input dbx-search">
            <Icon name="search" size={14} />
            <input type="search" value={name} onChange={(event) => filterSetter(setName)(event.target.value)} placeholder={tr('Search')} aria-label={tr('Search dashboards by name')} />
          </label>
          <label className="dbx-select">
            <span>{tr('Access')}</span>
            <Select variant="inline" value={visibility} onChange={(event) => filterSetter(setVisibility)(event.target.value)} aria-label={tr('Access')}>
              <option value="all">{tr('All')}</option>
              <option value="private">{tr('Private')}</option>
              <option value="public">{tr('Public')}</option>
              <option value="shared">{tr('Share to')}</option>
            </Select>
          </label>
          {hasFilters && (
            <button type="button" className="dbx-clear" onClick={() => { setName(''); setVisibility('all'); setPage(1); }}>
              <Icon name="close" size={13} />{' '}{tr('Clear')}</button>
          )}
        </div>

        <section className="dbx-card">
          <div className="dbx-scroll">
            <table className="dbx-table">
              <thead>
                <tr>
                  <th className="dbx-fav"><span className="dbx-visually-hidden">{tr('Favorite')}</span><Icon name="star" size={14} /></th>
                  <th className="dbx-code">{tr('Code')}</th>
                  <th>{tr('Name')}</th>
                  <th>{tr('Access')}</th>
                  <th>{tr('Status')}</th>
                  <th>{tr('Owner')}</th>
                  <th>{tr('Widgets')}</th>
                  <th>{tr('Updated')}</th>
                  <th className="dbx-actions"><span className="dbx-visually-hidden">{tr('Actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((dashboard) => (
                  <tr key={dashboard.id} className={`${dashboard.status === 'inactive' ? 'is-inactive' : ''} ${dashboard.starred ? 'is-favorite' : ''}`} data-dashboard={dashboard.name}>
                    <td className="dbx-fav">
                      <button
                        type="button"
                        className={`dbx-star ${dashboard.starred ? 'is-starred' : ''}`}
                        onClick={() => toggleStar(dashboard)}
                        aria-pressed={dashboard.starred}
                        aria-label={dashboard.starred ? tr('Unstar $0', dashboard.name) : tr('Star $0', dashboard.name)}
                        title={dashboard.starred ? tr('Remove from favorites') : tr('Add to favorites (pinned to the top)')}
                      >
                        <Icon name={dashboard.starred ? 'starFilled' : 'star'} size={16} />
                      </button>
                    </td>
                    <td className="dbx-code"><span>{dashboard.code}</span></td>
                    <td>
                      <button type="button" className="dbx-name" onClick={() => onNavigate('dashboard', { id: dashboard.id })}>
                        <Icon name="chart" size={15} />
                        <span>{dashboard.name}</span>
                      </button>
                      {dashboard.description && <small className="dbx-desc">{tr(dashboard.description)}</small>}
                    </td>
                    <td>
                      <span
                        className={`dbx-pill is-${dashboard.visibility}`}
                        title={dashboard.visibility === 'shared' ? shareSummary(dashboard.sharedWith) : undefined}
                      >
                        {accessLabel(dashboard.visibility)}{dashboard.visibility === 'shared' ? ` (${dashboard.sharedWith.length})` : ''}
                      </span>
                      {!dashboard.canEdit && <span className="dbx-pill is-view-only" title={tr('You can view this dashboard but not change it.')}>{tr('View only')}</span>}
                    </td>
                    <td><span className={`dbx-status is-${dashboard.status}`}>{dashboard.status === 'active' ? tr('Active') : tr('Inactive')}</span></td>
                    <td className="dbx-owner">{dashboard.owner?.name || '—'}</td>
                    <td className="dbx-num">{dashboard.widgetCount}</td>
                    <td className="dbx-date">{formatDate(dashboard.updatedAt)}</td>
                    <td className="dbx-actions">
<MenuButton
                        label={tr('Actions for $0', dashboard.name)}
                        icon="moreVertical"
                        items={[
                          { label: tr('Open'), onSelect: () => onNavigate('dashboard', { id: dashboard.id }) },
                          dashboard.canEdit ? { label: tr('Edit'), onSelect: () => onNavigate('dashboard', { id: dashboard.id, edit: true }) } : null,
                          dashboard.canManage ? { label: tr('Setting'), onSelect: () => setForm({ dashboard }) } : null,
                          dashboard.canManage ? (dashboard.status === 'active'
                            ? { label: tr('Deactivate'), onSelect: () => setDashboardStatus(dashboard, 'inactive') }
                            : { label: tr('Activate'), onSelect: () => setDashboardStatus(dashboard, 'active') }) : null,
                          dashboard.canManage ? { label: tr('Delete'), danger: true, onSelect: () => confirmDelete(dashboard) } : null
                        ]}
                      />
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <TableEmptyState
                    colSpan={9}
                    className="dbx-empty"
                    icon="dashboard"
                    title={dashboards.length ? tr('No dashboards match your filters') : tr('No dashboards yet')}
                    description={dashboards.length ? tr('Try another name or access.') : tr('Create a dashboard and arrange the SQL widgets you need.')}
                    action={!dashboards.length && <button type="button" className="dbx-button is-primary" onClick={() => setForm({ dashboard: null })}><Icon name="plus" size={14} />{' '}{tr('New dashboard')}</button>}
                  />
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filtered.length}
            pageSizes={[10, 20, 50]}
            label="dashboards"
            onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />
        </section>
      </main>

      {form && <DashboardFormModal dashboard={form.dashboard} onClose={() => setForm(null)} onSubmit={submitForm} />}
      {confirm && <ConfirmModal title={confirm.title} message={confirm.message} onClose={() => setConfirm(null)} onConfirm={() => { confirm.onConfirm(); setConfirm(null); }} />}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
