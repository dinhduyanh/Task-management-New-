import { useEffect, useState } from 'react';
import ChipSelect from '../../components/common/ChipSelect';
import Icon from '../../components/common/Icon';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import { DASHBOARD_ACCESS } from '../../services/dashboards';
import { tr } from '../../i18n';

/**
 * Who can view and edit a dashboard: Private, Public or Share to (with a user picker).
 * value: { visibility: 'private' | 'public' | 'shared', sharedWith: [userId] }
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
  const set = (patch) => onChange({ ...value, ...patch });

  return (
    <fieldset className="dbx-access" disabled={disabled}>
      <legend>{tr('Access')}</legend>
      <div className="dbx-access-options" role="radiogroup" aria-label={tr('Access')}>
        {DASHBOARD_ACCESS.map((option) => (
          <label key={option.value} className={`dbx-access-option ${value.visibility === option.value ? 'is-selected' : ''}`} data-access={option.value}>
            <input
              type="radio"
              name={`${idPrefix}-visibility`}
              value={option.value}
              checked={value.visibility === option.value}
              onChange={() => set({ visibility: option.value })}
            />
            <Icon name={option.icon} size={16} />
            <span>
              <strong>{tr(option.label)}</strong>
              <small>{tr(option.hint)}</small>
            </span>
          </label>
        ))}
      </div>
      {value.visibility === 'shared' && (
        <label className="dbx-field dbx-share-field" htmlFor={`${idPrefix}-users`}>
          <span>{tr('Share to')}{' '}<b>*</b></span>
          <ChipSelect
            id={`${idPrefix}-users`}
            options={options}
            value={value.sharedWith}
            onChange={(sharedWith) => set({ sharedWith })}
            placeholder={users === null ? tr('Loading users…') : tr('Search users by name or email')}
            ariaLabel={tr('Share to')}
            emptyText={usersError || tr('User not found')}
            disabled={disabled}
          />
          <small className="dbx-hint">{tr('These people can view and edit the dashboard.')}</small>
        </label>
      )}
    </fieldset>
  );
}
