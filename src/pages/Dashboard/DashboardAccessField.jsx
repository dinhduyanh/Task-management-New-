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
 * variant: 'cards' (builder) or 'select' (Create dashboard drawer: an outlined "Permission" dropdown).
 */
export default function DashboardAccessField({ value, onChange, disabled = false, idPrefix = 'dbx-access', ownerId = null, variant = 'cards' }) {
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
  const picker = (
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
  );

  if (variant === 'select') {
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
          <div className="dbx-ofield dbx-ofield-share">
            <span className="dbx-ofield-label">{tr('Share to')}{' '}<b>*</b></span>
            {picker}
          </div>
        )}
      </>
    );
  }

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
          {picker}
          <small className="dbx-hint">{tr('These people can view and edit the dashboard.')}</small>
        </label>
      )}
    </fieldset>
  );
}
