import { useEffect, useState } from 'react';
import ChipSelect from '../../components/common/ChipSelect';
import Icon from '../../components/common/Icon';
import UserAvatar from '../../components/common/UserAvatar';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import { DASHBOARD_ACCESS, SHARE_PERMISSIONS } from '../../services/dashboards';
import { tr } from '../../i18n';

/**
 * Who can view and edit a dashboard (Create dashboard and Dashboard settings drawers): an
 * outlined "Permission" select (Private / Public / Share to). With Share to, a user search adds
 * people to a list where each person gets Edit (view and edit) or View (view only) and can be
 * removed. People added here start with View.
 * value: { visibility: 'private' | 'public' | 'shared', sharedWith: [{ id, permission, name, email, avatarUrl }] }
 */
export default function DashboardAccessField({ value, onChange, disabled = false, idPrefix = 'dbx-access', ownerId = null }) {
  const { user } = useAppShell();
  const [users, setUsers] = useState(null);
  const [usersError, setUsersError] = useState('');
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
    set({ sharedWith: [...kept, ...added] });
  }

  const current = DASHBOARD_ACCESS.find((option) => option.value === value.visibility);
  return (
    <>
      <label className="dbx-ofield dbx-ofield-select" htmlFor={`${idPrefix}-visibility`}>
        <span className="dbx-ofield-label">{tr('Permission')}{' '}<b>*</b></span>
        <select id={`${idPrefix}-visibility`} value={value.visibility} onChange={(event) => set({ visibility: event.target.value })} disabled={disabled}>
          {DASHBOARD_ACCESS.map((option) => <option key={option.value} value={option.value}>{tr(option.label)}</option>)}
        </select>
        <Icon name="chevron" size={15} className="dbx-ofield-chevron" />
      </label>
      {current && <small className="dbx-hint dbx-ofield-hint">{tr(current.hint)}</small>}
      {value.visibility === 'shared' && (
        <div className="dbx-share">
          <div className="dbx-ofield dbx-ofield-share">
            <span className="dbx-ofield-label">{tr('Share to')}{' '}<b>*</b></span>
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
          {people.length > 0 ? (
            <ul className="dbx-share-list" aria-label={tr('People with access')}>
              {people.map((person) => (
                <li key={person.id} className="dbx-share-row" data-person={person.name}>
                  <UserAvatar user={{ fullName: person.name, avatarUrl: person.avatarUrl }} size={28} />
                  <span className="dbx-share-who">
                    <strong>{person.name}</strong>
                    {person.email && <small>{person.email}</small>}
                  </span>
                  <span className="dbx-share-perm">
                    <select
                      value={person.permission}
                      onChange={(event) => set({ sharedWith: people.map((item) => (item.id === person.id ? { ...item, permission: event.target.value } : item)) })}
                      aria-label={tr('Permission of $0', person.name)}
                      disabled={disabled}
                    >
                      {SHARE_PERMISSIONS.map((option) => <option key={option.value} value={option.value}>{tr(option.label)}</option>)}
                    </select>
                    <Icon name="chevron" size={13} />
                  </span>
                  <button
                    type="button"
                    className="dbx-icon-button is-danger"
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
            <p className="dbx-share-empty">{tr('Search for people above, then choose Edit or View for each of them.')}</p>
          )}
          <small className="dbx-hint dbx-ofield-hint">{tr('Edit: view and change the gadgets and layout. View: view only.')}</small>
        </div>
      )}
    </>
  );
}
