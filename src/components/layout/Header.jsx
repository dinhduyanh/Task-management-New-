import { useEffect, useRef, useState } from 'react';
import Icon from '../common/Icon';
import UserProfileMenu from './UserProfileMenu';
import NotificationBell from './NotificationBell';
import { useAppShell } from '../../context/appShellContext';
import './Header.css';
import { tr } from '../../i18n';

function getTaskKey(task) {
  return String(task?.key || task?.code || task?.taskCode || '').trim();
}
function getTaskTitle(task) {
  return task?.summary || task?.title || task?.name || 'Untitled work item';
}
function getTaskType(task) {
  return task?.issueType || task?.type || 'Task';
}
function getSpaceName(task, spaces) {
  const id = task?.spaceId ?? task?.projectId ?? task?.space?.id;
  const code = String(task?.spaceCode ?? task?.projectCode ?? '').toLowerCase();
  const space = (spaces || []).find((item) =>
    (id !== undefined && id !== null && String(item.id) === String(id)) ||
    (code && String(item.code || '').toLowerCase() === code)
  );
  return space?.name || space?.code || task?.spaceName || task?.projectName || 'Unknown Project';
}

export default function Header({
  spaces = [], tasks = [], onGlobalCreate = () => {}, onOpenTask = () => {}
}) {
  const { isAdmin, navigate, openAssistant, sidebarCollapsed, toggleSidebar } = useAppShell();
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const searchWrapRef = useRef(null);
  useEffect(() => {
    if (searchResults === null) return undefined;
    const handleOutside = (event) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) setSearchResults(null);
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') setSearchResults(null);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [searchResults]);

  function submitGlobalSearch(event) {
    event.preventDefault();
    const query = globalSearch.trim().toLowerCase();
    if (!query) { setSearchResults(null); return; }
    const matches = (Array.isArray(tasks) ? tasks : []).filter((task) => {
      const keys = [task?.key, task?.code, task?.taskCode].filter(Boolean)
        .map((value) => String(value).trim().toLowerCase());
      return keys.includes(query);
    });
    if (matches.length === 1) {
      const task = matches[0];
      setSearchResults(null);
      setGlobalSearch('');
      onOpenTask(task);
      return;
    }
    setSearchResults(matches);
  }

  function chooseTask(task) {
    setSearchResults(null);
    setGlobalSearch('');
    onOpenTask(task);
  }

  return (
    <header className="topbar">
      <div className="topbar-brand">
        <button
          type="button"
          className="header-icon-button menu-button"
          onClick={() => toggleSidebar()}
          aria-label={sidebarCollapsed ? tr('Expand sidebar') : tr('Collapse sidebar')}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? tr('Mở rộng thanh bên') : tr('Thu gọn thanh bên')}
        >
          <Icon name={sidebarCollapsed ? 'sidebarOpen' : 'sidebarClose'} size={19} />
        </button>
        <div className="brand-logo">{tr('TASK')}<span>{tr('FLOW')}</span></div>
      </div>

      <div className="topbar-main">
        <div className="global-search-wrap" ref={searchWrapRef}>
          <form className="global-search" onSubmit={submitGlobalSearch} role="search">
            <Icon name="search" size={17} />
            <input
              type="search" placeholder={tr('Search...')} value={globalSearch}
              onChange={(event) => {
                setGlobalSearch(event.target.value);
                if (searchResults !== null) setSearchResults(null);
              }}
              aria-label={tr('Search work items across all Projects')}
              aria-expanded={searchResults !== null && searchResults.length > 1}
              aria-controls="global-search-results"
            />
            {globalSearch && (
              <button type="button" className="global-search-clear"
                onClick={() => { setGlobalSearch(''); setSearchResults(null); }}
                aria-label={tr('Clear search')}>×</button>
            )}
          </form>

          {searchResults !== null && (
            <div className="global-search-dropdown" id="global-search-results" role="listbox">
              {searchResults.length > 0 ? (
                <>
                  {searchResults.length > 1 && <div className="global-search-heading">{tr('Found $0 work items with this key', searchResults.length)}</div>}
                  {searchResults.map((task, index) => (
                    <button type="button" className="global-search-result"
                      key={`${task.id || getTaskKey(task)}-${index}`}
                      onClick={() => chooseTask(task)} role="option">
                      <span className="global-search-result-main">
                        <strong>{getTaskKey(task)}</strong><span>{getTaskTitle(task)}</span>
                      </span>
                      <span className="global-search-result-meta">{getSpaceName(task, spaces)} · {getTaskType(task)}</span>
                    </button>
                  ))}
                </>
              ) : (
                <div className="global-search-empty">
                  <strong>{tr('No work item found')}</strong>
                  <span>{tr('No issue with key “$0” exists in the available Projects.', globalSearch.trim())}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <button type="button" className="create-button" onClick={onGlobalCreate} aria-label={tr('Create')} title={tr('Create')}>
          <Icon name="plus" size={16} /><span>{tr('Create')}</span>
        </button>
        <div className="header-spacer" />
        <button type="button" className="header-icon-button ai-header-button" aria-label={tr('AI Project Assistant')} title={tr('AI Project Assistant')} onClick={() => openAssistant()}>
          <Icon name="sparkles" size={19} />
        </button>
        <NotificationBell />
        {/* System Settings is for administrators only (the page and its API are guarded too). */}
        {isAdmin && (
          <button
            type="button"
            className="header-icon-button header-settings-button"
            aria-label={tr('System settings')}
            title={tr('System settings')}
            onClick={() => navigate('systemSettings', { tab: 'users' })}
          >
            <Icon name="settings" size={19} />
          </button>
        )}

        <UserProfileMenu />
      </div>
    </header>
  );
}
