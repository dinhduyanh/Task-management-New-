import { useEffect, useState } from 'react';
import Header from '../../components/layout/Header';
import Sidebar from '../../components/layout/Sidebar';
import Icon from '../../components/common/Icon';
import Toast from '../../components/common/Toast';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import WidgetCard from './WidgetCard';
import { accessLabel } from '../../services/dashboards';
import DashboardFormModal from './DashboardFormModal';
import './Dashboards.css';
import { tr } from '../../i18n';

/** One dashboard: its widgets on a 3-column grid. Opening it records the visit. */
export default function DashboardView({
  dashboardId,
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
  const { upsertDashboard } = useAppShell();
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api.getDashboard(dashboardId)
      .then((result) => {
        if (!active) return;
        setDashboard(result);
        upsertDashboard(result);
      })
      .catch((loadError) => { if (active) setError(loadError.status === 404 ? 'not-found' : loadError.message); });
    return () => { active = false; };
    // upsertDashboard changes every render of App; the dashboard only loads per id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboardId]);

  // Dashboard settings (name, description, permission, status): creator and administrators.
  async function saveSettings(values) {
    const saved = await api.updateDashboard(dashboard.id, values);
    setDashboard(saved);
    upsertDashboard(saved);
    setSettingsOpen(false);
    setToast({ type: 'success', message: tr('$0 updated.', saved.name) });
  }

  async function toggleStar() {
    const next = !dashboard.starred;
    setDashboard((current) => ({ ...current, starred: next }));
    try {
      upsertDashboard(await api.starDashboard(dashboard.id, next));
    } catch (starError) {
      setDashboard((current) => ({ ...current, starred: !next }));
      setToast({ type: 'error', message: starError.message });
    }
  }

  const shell = (content) => (
    <div className="app-shell">
      <Header spaces={spaces} tasks={tasks} onGlobalCreate={onGlobalCreate} onOpenTask={onOpenTask} />
      <Sidebar activeSection="Dashboard" activeDashboardId={dashboardId} spaces={spaces} onNavigate={onNavigate} onCreateSpace={onCreateSpace} onOpenSpaceSettings={onOpenSpaceSettings} onDeleteSpace={onDeleteSpace} />
      <main className="main-content dbx-main">{content}</main>
      {settingsOpen && dashboard && <DashboardFormModal dashboard={dashboard} onClose={() => setSettingsOpen(false)} onSubmit={saveSettings} />}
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

  const settingsButton = dashboard.canManage && (
    <button type="button" className="dbx-button dbx-settings-button" onClick={() => setSettingsOpen(true)} aria-label={tr('Dashboard settings')} title={tr('Dashboard settings')}>
      <Icon name="settings" size={14} />{' '}{tr('Setting')}</button>
  );
  const editButton = dashboard.canEdit && (
    <button type="button" className="dbx-button is-primary dbx-edit" onClick={() => onNavigate('dashboardBuilder', { id: dashboard.id })}>
      <Icon name="edit" size={14} />{' '}{tr('Edit')}</button>
  );

  // A new (empty) dashboard shows only its name and Edit.
  if (!dashboard.layout.length) {
    return shell(
      <div className="dbx-heading is-empty-dashboard">
        <h1>{dashboard.name}</h1>
        <div className="dbx-head-actions">{settingsButton}{editButton}</div>
      </div>
    );
  }

  return shell(
    <>
      <div className="dbx-heading">
        <div className="dbx-title">
          <button type="button" className="dbx-icon-button" onClick={onBack} aria-label={tr('Back')} title={tr('Back')}><Icon name="arrowLeft" size={17} /></button>
          <h1>{dashboard.name}</h1>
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
          <span className="dbx-code-pill">{dashboard.code}</span>
          <span className={`dbx-pill is-${dashboard.visibility}`} title={dashboard.visibility === 'shared' ? dashboard.sharedWith.map((person) => person.name).join(', ') : undefined}>{accessLabel(dashboard.visibility)}</span>
          {dashboard.status === 'inactive' && <span className="dbx-status is-inactive">{tr('Inactive')}</span>}
        </div>
        <div className="dbx-head-actions">
          <button type="button" className="dbx-button" onClick={() => setRefreshKey((value) => value + 1)}><Icon name="refresh" size={14} />{' '}{tr('Refresh')}</button>
          {settingsButton}
          {editButton}
        </div>
      </div>
      {dashboard.description && <p className="dbx-description">{tr(dashboard.description)}</p>}
      <div className="db-grid dbx-grid">
        {dashboard.layout.map((slot, index) => (
          <WidgetCard key={`${slot.widgetId}-${index}`} widget={slot.widget} available={slot.available} size={slot.size} refreshKey={refreshKey} />
        ))}
      </div>
    </>
  );
}
