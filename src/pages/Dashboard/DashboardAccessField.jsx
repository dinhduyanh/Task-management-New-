import { useEffect, useRef, useState } from 'react';
import ChipSelect from '../../components/common/ChipSelect';
import Icon from '../../components/common/Icon';
import UserAvatar from '../../components/common/UserAvatar';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import { DASHBOARD_ACCESS } from '../../services/dashboards';
import SharePermissionMenu from './SharePermissionMenu';
import OutlinedSelect from './OutlinedSelect';
import { tr } from '../../i18n';

/**
 * Who can view and edit a dashboard (Create dashboard and Dashboard settings drawers): an
 * outlined "Permission" select (Private / Public / Share to). With Share to, one "Share to" box
 * holds the user search (top) and the people with access (below): each person added appears
 * at the top of the list, briefly highlighted, with an Edit / View menu (new people start with
 * View) and a remove button. An empty list says what to do, inside the same box.
 * value: { visibility: 'private' | 'public' | 'shared', sharedWith: [{ id, permission, name, email, avatarUrl }] }
 * Also used for SQL widgets (System settings → Widgets): pass their `accessOptions`, and
 * `permissions={false}` when people get no Edit / View choice.
 */
const ACCESS_OPTIONS = DASHBOARD_ACCESS.map((option) => ({ ...option, description: option.hint }));

export default function DashboardAccessField({
  value, onChange, disabled = false, idPrefix = 'dbx-access', ownerId = null,
  accessOptions = DASHBOARD_ACCESS, permissions = true,
  emptyHint = 'No one yet. Search above to add people, then choose Edit or View for each of them.',
  shareHint = 'Edit: view and change the widgets and layout. View: view only.'
}) {
  const { user } = useAppShell();
  const [users, setUsers] = useState(null);
  const [usersError, setUsersError] = useState('');
  const [recent, setRecent] = useState(null); // the person just added (highlighted)
  const recentTimer = useRef(null);
  useEffect(() => () => clearTimeout(recentTimer.current), []);
  const owner = ownerId || user?.id;

  useEffect(() => {
    let active = true;
    api.getUsers()
      .then((rows) => { if (active) setUsers(Array.isArray(rows) ? rows : []); })
      .catch((error) => { if (active) { setUsers([]); setUsersError(error.message); } });
    return () => { active = false; };
  }, []);

  const options = (users || [])
    .filter((person) => person.id !== owner)
    .map((person) => ({ value: person.id, label: person.fullName || person.username, sublabel: person.email || `@${person.username}`, user: person }));
  const byId = new Map(options.map((option) => [option.value, option]));
  const set = (patch) => onChange({ ...value, ...patch });
  const people = value.sharedWith;

  function addPeople(ids) {
    const kept = people.filter((person) => ids.includes(person.id));
    const added = ids.filter((id) => !people.some((person) => person.id === id)).map((id) => {
      const option = byId.get(id);
      return { id, permission: 'view', name: option?.label || id, email: option?.sublabel || '', avatarUrl: option?.user?.avatarUrl || '' };
    });
    set({ sharedWith: [...added, ...kept] });
    if (added.length) {
      setRecent(added[added.length - 1].id);
      clearTimeout(recentTimer.current);
      recentTimer.current = setTimeout(() => setRecent(null), 1600);
    }
  }

  const current = accessOptions.find((option) => option.value === value.visibility);
  const selectOptions = accessOptions === DASHBOARD_ACCESS ? ACCESS_OPTIONS : accessOptions.map((option) => ({ ...option, description: option.hint }));
  return (
    <>
      <OutlinedSelect
        id={`${idPrefix}-visibility`}
        label={tr('Permission')}
        required
        value={value.visibility}
        options={selectOptions}
        onChange={(visibility) => set({ visibility })}
        disabled={disabled}
      />
      {current && <small className="dbx-hint dbx-ofield-hint">{tr(current.hint)}</small>}
      {value.visibility === 'shared' && (
        <>
          <div className="dbx-sharebox" role="group" aria-labelledby={`${idPrefix}-share-label`}>
            <span className="dbx-ofield-label" id={`${idPrefix}-share-label`}>{tr('Share to')}{' '}<b>*</b></span>
            <div className="dbx-sharebox-search">
              <Icon name="search" size={15} className="dbx-sharebox-search-icon" />
              <ChipSelect
                id={`${idPrefix}-users`}
                options={options}
                value={people.map((person) => person.id)}
                onChange={addPeople}
                showChips={false}
                placeholder={users === null ? tr('Loading users…') : tr('Search users by name or email')}
                ariaLabel={tr('Share to')}
                emptyText={usersError || tr('User not found')}
                disabled={disabled}
              />
            </div>
            <div className="dbx-sharebox-head">
              <span>{tr('People with access')}</span>
              <span className="dbx-sharebox-count">{people.length}</span>
            </div>
            {people.length > 0 ? (
              <ul className="dbx-share-list" aria-label={tr('People with access')}>
                {people.map((person) => (
                  <li key={person.id} className={`dbx-share-row ${recent === person.id ? 'is-new' : ''}`} data-person={person.name} data-permission={person.permission}>
                    <UserAvatar user={{ fullName: person.name, avatarUrl: person.avatarUrl }} size={30} />
                    <span className="dbx-share-who">
                      <strong>{person.name}</strong>
                      {person.email && <small>{person.email}</small>}
                    </span>
                    {permissions && (
                      <SharePermissionMenu
                        value={person.permission}
                        personName={person.name}
                        disabled={disabled}
                        onChange={(permission) => set({ sharedWith: people.map((item) => (item.id === person.id ? { ...item, permission } : item)) })}
                      />
                    )}
                    <button
                      type="button"
                      className="dbx-share-remove"
                      onClick={() => set({ sharedWith: people.filter((item) => item.id !== person.id) })}
                      aria-label={tr('Remove $0', person.name)}
                      title={tr('Remove')}
                      disabled={disabled}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="dbx-share-empty">
                <Icon name="users" size={20} />
                <span>{tr(emptyHint)}</span>
              </div>
            )}
          </div>
          {shareHint && <small className="dbx-hint dbx-ofield-hint">{tr(shareHint)}</small>}
        </>
      )}
    </>
  );
}
