import { useState } from 'react';
import Header from '../../components/layout/Header';
import Icon from '../../components/common/Icon';
import Toast from '../../components/common/Toast';
import UsersPanel from './UsersPanel';
import ProjectRolesPanel from './ProjectRolesPanel';
import MultilingualPanel from './MultilingualPanel';
import WidgetsPanel from './WidgetsPanel';
import './SystemSettings.css';
import { tr } from '../../i18n';

const TABS = [
  { id: 'users', label: 'User Management', icon: 'users', description: 'Accounts and system roles' },
  { id: 'project-roles', label: 'Project Roles', icon: 'shield', description: 'Roles for project members' },
  { id: 'multilingual', label: 'Multilingual', icon: 'file', description: 'Vietnamese / English' },
  { id: 'widgets', label: 'Widgets', icon: 'dashboard', description: 'SQL widgets for the Dashboard' }
];

/** System administration (admins only; App guards the route and the API checks the role). */
export default function SystemSettings({
  tab = 'users',
  onTabChange = () => {},
  onDataChanged = () => {},
  onBack = () => {},
  spaces = [],
  tasks = [],
  onNavigate = () => {},
  onGlobalCreate = () => {},
  onOpenTask = () => {}
}) {
  const [toast, setToast] = useState(null);
  const active = TABS.find((item) => item.id === tab) || TABS[0];

  return (
    <div className="ss-shell">
      <Header spaces={spaces} tasks={tasks} onGlobalCreate={onGlobalCreate} onOpenTask={onOpenTask} />

      <aside className="ss-sidebar">
        <button type="button" className="ss-back" onClick={onBack} aria-label={tr('Back to the previous screen')} title={tr('Back')}>
          <Icon name="arrowLeft" size={17} />
          <span>{tr('System settings')}</span>
        </button>

        <div className="ss-identity">
          <span className="ss-identity-icon"><Icon name="settings" size={18} /></span>
          <div>
            <strong>{tr('Administration')}</strong>
            <small>{tr('Only administrators can see this')}</small>
          </div>
        </div>

        <nav className="ss-nav" aria-label={tr('System settings sections')}>
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.id === active.id ? 'active' : ''}
              aria-current={item.id === active.id ? 'page' : undefined}
              onClick={() => onTabChange(item.id)}
            >
              <Icon name={item.icon} size={17} />
              <span>
                <strong>{tr(item.label)}</strong>
                <small>{tr(item.description)}</small>
              </span>
            </button>
          ))}
        </nav>
      </aside>

      <main className="ss-content">
        <div className="ss-content-inner">
          <div className="ss-crumb">{tr('System settings')}<span>/</span><strong>{tr(active.label)}</strong></div>
          <section className="ss-panel" aria-label={tr(active.label)}>
            {active.id === 'users' && <UsersPanel onToast={setToast} onDataChanged={onDataChanged} />}
            {active.id === 'project-roles' && <ProjectRolesPanel onToast={setToast} onDataChanged={onDataChanged} />}
            {active.id === 'multilingual' && <MultilingualPanel onToast={setToast} />}
            {active.id === 'widgets' && <WidgetsPanel onToast={setToast} onOpenDashboard={() => onNavigate('dashboard')} />}
          </section>
        </div>
      </main>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
