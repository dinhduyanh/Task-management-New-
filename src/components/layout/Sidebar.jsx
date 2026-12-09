import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppShell } from '../../context/appShellContext';
import { useSpaceStar } from '../common/useSpaceStar';
import Toast from '../common/Toast';
import { SidebarSlotContext } from '../../context/sidebarSlot';
import { SIDEBAR_DASHBOARD_LIMIT, recentDashboards } from '../../services/dashboards';
import { api } from '../../services/api';
import DashboardFormModal from '../../pages/Dashboard/DashboardFormModal';
import { canInSpace } from '../../services/projectPermissions';
import Icon from '../common/Icon';
import './Sidebar.css';
import { tr } from '../../i18n';

const SIDEBAR_SPACE_LIMIT = 8;

/**
 * Projects shown under Spaces: starred projects first (in the order they were starred), then the
 * other projects the user is involved in, up to SIDEBAR_SPACE_LIMIT. The open project is always listed.
 */
function sidebarSpaceList(spaces, activeSpaceId) {
  const pinned = spaces.filter((space) => space.pinned).sort((a, b) => String(a.pinnedAt || '').localeCompare(String(b.pinnedAt || '')));
  const others = spaces.filter((space) => !space.pinned && space.involved !== false);
  const list = [...pinned, ...others.slice(0, Math.max(0, SIDEBAR_SPACE_LIMIT - pinned.length))];
  const active = activeSpaceId && spaces.find((space) => space.id === activeSpaceId);
  if (active && !list.includes(active)) list.push(active);
  return list;
}

/**
 * Placed by each page. Inside the app it renders nothing and only reports the active item to the
 * persistent <SidebarPanel> rendered by App; without the app shell it renders the panel itself.
 */
export default function Sidebar(props) {
  const setSlot = useContext(SidebarSlotContext);
  const { activeSection = 'My Tasks', activeSpaceId = null, activeDashboardId = null, activeFilterView = null } = props;

  useLayoutEffect(() => {
    if (setSlot) setSlot({ activeSection, activeSpaceId, activeDashboardId, activeFilterView });
  }, [setSlot, activeSection, activeSpaceId, activeDashboardId, activeFilterView]);

  useLayoutEffect(() => {
    if (!setSlot) return undefined;
    return () => setSlot(null);
  }, [setSlot]);

  return setSlot ? null : <SidebarPanel {...props} />;
}

// Dashboard group expanded? Not stored anywhere, so every page load starts collapsed.
let dashboardsExpandedMemory = false;

export function SidebarPanel({
  activeSection = 'My Tasks',
  activeSpaceId = null,
  activeDashboardId = null,
  activeFilterView = null, // 'search' | 'all' on the Filters pages
  spaces = [],
  onCreateSpace = () => {},
  onNavigate = () => {},
  onOpenSpaceSettings = () => {},
  onDeleteSpace = () => {}
}) {
  const [spacesExpanded, setSpacesExpanded] = useState(true);
  // Collapsed whenever the app opens or reloads; only the user expands it. The choice is kept
  // in memory while the app runs, so pages without the sidebar (the builder) do not reset it.
  const [dashboardsExpanded, setDashboardsExpandedState] = useState(() => dashboardsExpandedMemory);
  const setDashboardsExpanded = (next) => setDashboardsExpandedState((current) => {
    dashboardsExpandedMemory = typeof next === 'function' ? next(current) : next;
    return dashboardsExpandedMemory;
  });
  const [filtersExpanded, setFiltersExpanded] = useState(activeSection === 'Filters');
  // Opening a Filters page (e.g. from a link) shows its submenu.
  const [lastSection, setLastSection] = useState(activeSection);
  if (lastSection !== activeSection) {
    setLastSection(activeSection);
    if (activeSection === 'Filters') setFiltersExpanded(true);
  }
  const { dashboards, upsertDashboard, removeDashboard, sidebarCollapsed, toggleSidebar } = useAppShell();
  const spaceStar = useSpaceStar();
  const [starToast, setStarToast] = useState(null);
  const [creatingDashboard, setCreatingDashboard] = useState(false);
  // "⋮" on a dashboard (creator / admin): Dashboard setting and Delete dashboard, like Spaces.
  const [dashboardSettings, setDashboardSettings] = useState(null);
  const [dashboardToDelete, setDashboardToDelete] = useState(null);
  const [dashboardError, setDashboardError] = useState('');
  const shortcutDashboards = recentDashboards(dashboards);
  const sidebarSpaces = sidebarSpaceList(spaces, activeSpaceId);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [spaceToDelete, setSpaceToDelete] = useState(null);
  // Position of the open project menu. It is rendered in a portal with fixed positioning so it
  // never stretches or scrolls the sidebar.
  const [menuPosition, setMenuPosition] = useState(null);
  const menuAreaRef = useRef(null);
  const dashboardMenuAreaRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!openMenuId) return undefined;
    const close = () => setOpenMenuId(null);
    function handlePointerDown(event) {
      if (menuRef.current?.contains(event.target) || menuAreaRef.current?.contains(event.target) || dashboardMenuAreaRef.current?.contains(event.target)) return;
      close();
    }
    const onKey = (event) => { if (event.key === 'Escape') close(); };
    const onScroll = (event) => { if (!menuRef.current?.contains(event.target)) close(); };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [openMenuId]);

  const navigate = (page, data = null) => onNavigate(page, data);

  /** Opens a row's "⋮" menu next to its button (spaces and dashboards share one menu slot). */
  function openRowMenu(event, menuId, items) {
    event.stopPropagation();
    if (openMenuId === menuId) { setOpenMenuId(null); return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const height = items * 36 + 12;
    const width = 176;
    // Below the button, or above it when there is no room at the bottom of the window.
    const top = rect.bottom + 4 + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 4) : rect.bottom + 4;
    const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
    setMenuPosition({ top, left });
    setOpenMenuId(menuId);
  }

  function openSpaceMenu(event, space) {
    openRowMenu(event, space.id, 1 + (canInSpace(space, 'project.setting') ? 1 : 0) + (space.permissions?.manage ? 1 : 0));
  }

  // Starring a project is personal, so every member gets it in the options menu.
  async function toggleSpaceStar(space) {
    setOpenMenuId(null);
    const result = await spaceStar.toggle(space);
    setStarToast({ type: result.ok ? 'success' : 'error', message: result.message });
  }

  async function saveDashboardSettings(values) {
    const saved = await api.updateDashboard(dashboardSettings.id, values);
    upsertDashboard(saved);
    setDashboardSettings(null);
  }

  async function confirmDeleteDashboard() {
    const target = dashboardToDelete;
    if (!target) return;
    try {
      await api.deleteDashboard(target.id);
      removeDashboard(target.id);
      setDashboardToDelete(null);
      // The open dashboard is gone: show the list instead.
      if (activeDashboardId === target.id) navigate('dashboards');
    } catch (error) {
      setDashboardError(error.message);
    }
  }

  // New dashboards start empty and open right away (name + Edit).
  async function createDashboard(values) {
    const saved = await api.createDashboard(values);
    upsertDashboard(saved);
    setCreatingDashboard(false);
    setDashboardsExpanded(true);
    navigate('dashboard', { id: saved.id });
  }

  function confirmDelete() {
    if (!spaceToDelete) return;
    onDeleteSpace(spaceToDelete.id);
    setSpaceToDelete(null);
    setOpenMenuId(null);
  }

  return (
    <aside className={`sidebar ${spaceToDelete || dashboardToDelete ? 'sidebar-with-dialog' : ''}`}>

      <nav className="sidebar-nav" aria-label={tr('Main navigation')}>
        <button
          type="button"
          className={`nav-item nav-item-button ${activeSection === 'My Tasks' ? 'nav-item-active' : ''}`}
          onClick={() => navigate('myTasks')}
          aria-current={activeSection === 'My Tasks' ? 'page' : undefined}
          data-tip={tr('My Tasks')}
        >
          <Icon name="tasks" />
          <span className="nav-label">{tr('My Tasks')}</span>
        </button>

        <button
          type="button"
          className={`nav-item nav-item-button ${activeSection === 'Space Involved' ? 'nav-item-active' : ''}`}
          onClick={() => navigate('spaceInvolved')}
          aria-current={activeSection === 'Space Involved' ? 'page' : undefined}
          data-tip={tr('Space Involved')}
        >
          <Icon name="users" />
          <span className="nav-label">{tr('Space Involved')}</span>
        </button>

        <button
          type="button"
          className={`nav-item nav-item-button ${activeSection === 'Documents' ? 'nav-item-active' : ''}`}
          onClick={() => navigate('documents')}
          aria-current={activeSection === 'Documents' ? 'page' : undefined}
          data-tip={tr('Documents')}
        >
          <Icon name="file" />
          <span className="nav-label">{tr('Documents')}</span>
        </button>

        <div className="sidebar-divider" role="separator" />

        {/* Dashboards: collapsed by default; the 5 most recently opened, then "More dashboard". */}
        <div className={`spaces-nav-row ${activeSection === 'Dashboard' && !activeDashboardId ? 'spaces-nav-row-active' : ''}`}>
          <button
            type="button"
            className="spaces-main-toggle sidebar-dashboard-toggle"
            onClick={() => {
              // Collapsed sidebar: open it on the dashboard list instead of toggling a hidden list.
              if (sidebarCollapsed) { toggleSidebar(false); setDashboardsExpanded(true); return; }
              setDashboardsExpanded((current) => !current);
            }}
            aria-expanded={dashboardsExpanded && !sidebarCollapsed}
            data-tip={tr('Dashboard')}
          >
            <Icon name="dashboard" />
            <span className="nav-label">{tr('Dashboard')}</span>
          </button>
          <div className="spaces-nav-actions">
            <button
              type="button"
              className="spaces-add-button"
              onClick={() => setCreatingDashboard(true)}
              aria-label={tr('New dashboard')}
              title={tr('New dashboard')}
            >
              <Icon name="plus" size={15} />
            </button>
            <button
              type="button"
              className={`spaces-chevron-button ${dashboardsExpanded ? 'is-expanded' : ''}`}
              onClick={() => setDashboardsExpanded((current) => !current)}
              aria-label={dashboardsExpanded ? tr('Collapse Dashboards') : tr('Expand Dashboards')}
              aria-expanded={dashboardsExpanded}
            >
              <Icon name="chevron" size={15} />
            </button>
          </div>
        </div>

        {dashboardsExpanded && !sidebarCollapsed && (
          <div className="spaces-submenu sidebar-dashboards" aria-label={tr('Dashboards')} ref={dashboardMenuAreaRef}>
            {shortcutDashboards.map((dashboard) => (
              <div className={`space-item-row ${activeDashboardId === dashboard.id ? 'space-item-row-active' : ''}`} key={dashboard.id}>
                <button
                  type="button"
                  className={`space-item space-item-button ${activeDashboardId === dashboard.id ? 'space-item-active' : ''}`}
                  title={dashboard.name}
                  onClick={() => navigate('dashboard', { id: dashboard.id })}
                  aria-current={activeDashboardId === dashboard.id ? 'page' : undefined}
                >
                  <span className="sidebar-dashboard-icon"><Icon name="chart" size={15} /></span>
                  <span className="space-item-name">{dashboard.name}</span>
                  {dashboard.starred && <span className="sidebar-dashboard-star" aria-label={tr('Starred')}><Icon name="starFilled" size={13} /></span>}
                </button>
                {dashboard.canManage ? (
                  <button
                    type="button"
                    className={`space-more-button ${openMenuId === `dashboard:${dashboard.id}` ? 'is-open' : ''}`}
                    onClick={(event) => openRowMenu(event, `dashboard:${dashboard.id}`, 2)}
                    aria-label={tr('More options for $0', dashboard.name)}
                    aria-haspopup="menu"
                    aria-expanded={openMenuId === `dashboard:${dashboard.id}`}
                    title={tr('More options')}
                  >
                    <Icon name="moreVertical" size={16} />
                  </button>
                ) : <span className="space-more-spacer" aria-hidden="true" />}
                {openMenuId === `dashboard:${dashboard.id}` && menuPosition && createPortal(
                  <div className="space-context-menu" role="menu" ref={menuRef} style={{ top: menuPosition.top, left: menuPosition.left }}>
                    <button type="button" role="menuitem" onClick={() => { setOpenMenuId(null); setDashboardSettings(dashboard); }}>
                      <Icon name="settings" size={15} />
                      <span>{tr('Dashboard setting')}</span>
                    </button>
                    <button type="button" role="menuitem" className="space-context-delete" onClick={() => { setOpenMenuId(null); setDashboardError(''); setDashboardToDelete(dashboard); }}>
                      <Icon name="trash" size={15} />
                      <span>{tr('Delete dashboard')}</span>
                    </button>
                  </div>,
                  document.body
                )}
              </div>
            ))}
            {!shortcutDashboards.length && (
              <button type="button" className="sidebar-more-link" onClick={() => setCreatingDashboard(true)}>
                <Icon name="plus" size={13} />{' '}{tr('Create a dashboard')}</button>
            )}
            {dashboards.length > SIDEBAR_DASHBOARD_LIMIT && (
              <button type="button" className="sidebar-more-link sidebar-more-dashboards" onClick={() => navigate('dashboards')}>
                <span>{tr('More dashboard')}</span>
                <Icon name="chevronsRight" size={14} />
              </button>
            )}
          </div>
        )}

        <div className={`spaces-nav-row ${activeSection === 'Spaces' ? 'spaces-nav-row-active' : ''}`}>
          <button
            type="button"
            className="spaces-main-toggle"
            onClick={() => {
              // Collapsed sidebar: open it on the project list instead of toggling a hidden list.
              if (sidebarCollapsed) { toggleSidebar(false); setSpacesExpanded(true); return; }
              setSpacesExpanded((current) => !current);
            }}
            aria-expanded={spacesExpanded && !sidebarCollapsed}
            data-tip={tr('Spaces')}
          >
            <Icon name="spaces" />
            <span className="nav-label">{tr('Spaces')}</span>
          </button>

          <div className="spaces-nav-actions">
            <button
              type="button"
              className="spaces-add-button"
              onClick={onCreateSpace}
              aria-label={tr('Create Space')}
              title={tr('Create Space')}
            >
              <Icon name="plus" size={15} />
            </button>
            <button
              type="button"
              className={`spaces-chevron-button ${spacesExpanded ? 'is-expanded' : ''}`}
              onClick={() => setSpacesExpanded((current) => !current)}
              aria-label={spacesExpanded ? tr('Collapse Spaces') : tr('Expand Spaces')}
              aria-expanded={spacesExpanded}
            >
              <Icon name="chevron" size={15} />
            </button>
          </div>
        </div>

        {spacesExpanded && !sidebarCollapsed && (
          <div className="spaces-submenu" ref={menuAreaRef}>
            {sidebarSpaces.length > 0 ? sidebarSpaces.map((space) => (
              <div className={`space-item-row ${activeSpaceId === space.id ? 'space-item-row-active' : ''}`} key={space.id}>
                <button
                  type="button"
                  className={`space-item space-item-button ${activeSpaceId === space.id ? 'space-item-active' : ''}`}
                  title={space.name}
                  onClick={() => navigate('space', { id: space.id, name: space.name })}
                >
                  {space.icon ? (
                    <img className="space-avatar space-avatar-image" src={space.icon} alt="" />
                  ) : (
                    <span className="space-avatar">
                      {(space.name || space.code || 'S').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="space-item-name">{space.name}</span>
                  {space.pinned && <span className="sidebar-space-star" aria-label={tr('Starred')} title={tr('Starred')}><Icon name="starFilled" size={13} /></span>}
                </button>

                <button
                  type="button"
                  className={`space-more-button ${openMenuId === space.id ? 'is-open' : ''}`}
                  onClick={(event) => openSpaceMenu(event, space)}
                  aria-label={tr('More options for $0', space.name)}
                  aria-haspopup="menu"
                  aria-expanded={openMenuId === space.id}
                  title={tr('More options')}
                >
                  <Icon name="moreVertical" size={16} />
                </button>

                {openMenuId === space.id && menuPosition && createPortal(
                  <div className="space-context-menu" role="menu" ref={menuRef} style={{ top: menuPosition.top, left: menuPosition.left }}>
                    <button type="button" role="menuitem" className="space-context-star" onClick={() => toggleSpaceStar(space)}>
                      <Icon name={space.pinned ? 'starFilled' : 'star'} size={15} />
                      <span>{space.pinned ? tr('Remove from starred') : tr('Add to starred')}</span>
                    </button>
                    {/* Project settings need the "Project Setting" permission. */}
                    {canInSpace(space, 'project.setting') && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          onOpenSpaceSettings(space);
                        }}
                      >
                        <Icon name="settings" size={15} />
                        <span>{tr('Space setting')}</span>
                      </button>
                    )}
                    {/* Only the project owner or an administrator may delete a project. */}
                    {space.permissions?.manage && (
                      <button
                        type="button"
                        role="menuitem"
                        className="space-context-delete"
                        onClick={() => {
                          setOpenMenuId(null);
                          setSpaceToDelete(space);
                        }}
                      >
                        <Icon name="trash" size={15} />
                        <span>{tr('Delete space')}</span>
                      </button>
                    )}
                  </div>,
                  document.body
                )}
              </div>
            )) : (
              <div className="spaces-empty">{tr('No spaces yet')}</div>
            )}
            {spaces.length > sidebarSpaces.length && (
              <button type="button" className="sidebar-more-link" onClick={() => navigate('spaceInvolved')}>
                <span>{tr('Show more spaces')}</span>
                <Icon name="chevronsRight" size={14} />
              </button>
            )}
          </div>
        )}

        <div className="sidebar-divider" role="separator" />

        {/* Filters: Search work items + View all filters. */}
        <div className={`spaces-nav-row ${activeSection === 'Filters' && !filtersExpanded ? 'spaces-nav-row-active' : ''}`}>
          <button
            type="button"
            className="spaces-main-toggle"
            onClick={() => {
              if (sidebarCollapsed) { navigate('filterSearch'); return; }
              setFiltersExpanded((current) => !current);
            }}
            aria-expanded={filtersExpanded}
            title={tr('Filters')}
            data-tip={tr('Filters')}
          >
            <Icon name="filter" />
            <span className="nav-label">{tr('Filters')}</span>
          </button>
          <div className="spaces-nav-actions">
            <button
              type="button"
              className={`spaces-chevron-button ${filtersExpanded ? 'is-expanded' : ''}`}
              onClick={() => setFiltersExpanded((current) => !current)}
              aria-label={filtersExpanded ? tr('Collapse Filters') : tr('Expand Filters')}
              aria-expanded={filtersExpanded}
            >
              <Icon name="chevron" size={15} />
            </button>
          </div>
        </div>

        {filtersExpanded && !sidebarCollapsed && (
          <div className="spaces-submenu sidebar-filters" aria-label={tr('Filters')}>
            {[
              { view: 'search', page: 'filterSearch', icon: 'search', label: tr('Search work items') },
              { view: 'all', page: 'filters', icon: 'list', label: tr('View all filters') }
            ].map((item) => {
              const active = activeSection === 'Filters' && activeFilterView === item.view;
              return (
                <div className={`space-item-row ${active ? 'space-item-row-active' : ''}`} key={item.view}>
                  <button
                    type="button"
                    className={`space-item space-item-button ${active ? 'space-item-active' : ''}`}
                    onClick={() => navigate(item.page)}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className="sidebar-dashboard-icon"><Icon name={item.icon} size={15} /></span>
                    <span className="space-item-name">{tr(item.label)}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className={`nav-item nav-item-button ${activeSection === 'Timesheet' ? 'nav-item-active' : ''}`}
          onClick={() => navigate('timesheet')}
          aria-current={activeSection === 'Timesheet' ? 'page' : undefined}
          data-tip={tr('Timesheet')}
        >
          <Icon name="clock" />
          <span className="nav-label">{tr('Timesheet')}</span>
        </button>
      </nav>

      <div className="sidebar-bottom">
        <div className="workspace-profile" data-tip={tr('TASKFLOW · Personal workspace')}>
          <div className="workspace-avatar">T</div>
          <div className="workspace-text">
            <strong>{tr('TASKFLOW')}</strong>
            <span>{tr('Personal workspace')}</span>
          </div>
        </div>
      </div>

      {spaceToDelete && (
        <div className="space-delete-overlay" role="presentation" onMouseDown={() => setSpaceToDelete(null)}>
          <section
            className="space-delete-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-space-title"
            aria-describedby="delete-space-description"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="space-delete-icon"><Icon name="trash" size={21} /></div>
            <h2 id="delete-space-title">{tr('Delete space?')}</h2>
            <p id="delete-space-description">{tr('Are you sure you want to delete')}{' '}<strong>{spaceToDelete.name || spaceToDelete.code}</strong>{tr('? This action cannot be undone.')}</p>
            <div className="space-delete-actions">
              <button type="button" className="space-delete-cancel" onClick={() => setSpaceToDelete(null)}>{tr('Cancel')}</button>
              <button type="button" className="space-delete-confirm" onClick={confirmDelete}>{tr('Delete space')}</button>
            </div>
          </section>
        </div>
      )}
      {dashboardToDelete && (
        <div className="space-delete-overlay" role="presentation" onMouseDown={() => setDashboardToDelete(null)}>
          <section
            className="space-delete-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-dashboard-title"
            aria-describedby="delete-dashboard-description"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="space-delete-icon"><Icon name="trash" size={21} /></div>
            <h2 id="delete-dashboard-title">{tr('Delete dashboard?')}</h2>
            <p id="delete-dashboard-description">{tr('Are you sure you want to delete')}{' '}<strong>{dashboardToDelete.name}</strong>{tr('? This action cannot be undone.')}</p>
            {dashboardError && <p className="dbx-error" role="alert">{dashboardError}</p>}
            <div className="space-delete-actions">
              <button type="button" className="space-delete-cancel" onClick={() => setDashboardToDelete(null)}>{tr('Cancel')}</button>
              <button type="button" className="space-delete-confirm" onClick={confirmDeleteDashboard}>{tr('Delete dashboard')}</button>
            </div>
          </section>
        </div>
      )}
      {dashboardSettings && createPortal(
        <DashboardFormModal dashboard={dashboardSettings} onClose={() => setDashboardSettings(null)} onSubmit={saveDashboardSettings} />,
        document.body
      )}
      {creatingDashboard && createPortal(
        <DashboardFormModal onClose={() => setCreatingDashboard(false)} onSubmit={createDashboard} />,
        document.body
      )}
      <Toast toast={starToast} onClose={() => setStarToast(null)} />
    </aside>
  );
}
