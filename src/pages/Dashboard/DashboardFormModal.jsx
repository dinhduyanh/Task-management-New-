import { useEffect, useId, useState } from 'react';
import Icon from '../../components/common/Icon';
import DashboardAccessField from './DashboardAccessField';
import OutlinedSelect from './OutlinedSelect';
import { tr } from '../../i18n';
import './Dashboards.css';

/** Status of a dashboard (settings only). */
const STATUS_OPTIONS = [
  { value: 'active', label: 'Active', dot: 'green', description: 'Visible to everyone who has access' },
  { value: 'inactive', label: 'Inactive', dot: 'grey', description: 'Hidden from everyone except its creator' }
];

/**
 * "Create dashboard" drawer (right side): Name, Description and Permission only. The new
 * dashboard starts empty; widgets are added later with Edit.
 * With `dashboard` it is the dashboard's settings (creator and administrators only): the same
 * fields plus Status. onSubmit(values) resolves when saved, rejects on error.
 */
export default function DashboardFormModal({ dashboard = null, onClose, onSubmit }) {
  const titleId = useId();
  const editing = Boolean(dashboard);
  const [name, setName] = useState(dashboard?.name || '');
  const [description, setDescription] = useState(dashboard?.description || '');
  const [access, setAccess] = useState({
    visibility: dashboard?.visibility || 'public',
    sharedWith: (dashboard?.sharedWith || []).map((person) => ({
      id: person.id, permission: person.permission || 'edit', name: person.name, email: person.email, avatarUrl: person.avatarUrl
    }))
  });
  const [status, setStatus] = useState(dashboard?.status || 'active');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !event.defaultPrevented) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function submit(event) {
    event.preventDefault();
    if (!name.trim()) { setError(tr('Dashboard name is required.')); return; }
    if (access.visibility === 'shared' && !access.sharedWith.length) { setError(tr('Choose at least one user to share the dashboard with.')); return; }
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        visibility: access.visibility,
        sharedWith: access.visibility === 'shared' ? access.sharedWith.map(({ id, permission }) => ({ id, permission })) : [],
        ...(editing ? { status } : {})
      });
    } catch (submitError) {
      setError(submitError.message);
      setSaving(false);
    }
  }

  return (
    <div className="dbx-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="dbx-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={submit} noValidate>
        <div className="dbx-drawer-head">
          <h2 id={titleId}>{editing ? tr('Dashboard settings') : tr('Create dashboard')}</h2>
          <button type="button" className="dbx-icon-button" onClick={onClose} aria-label={tr('Close')}><Icon name="close" size={16} /></button>
        </div>
        <div className="dbx-drawer-body">
          <label className="dbx-ofield">
            <span className="dbx-ofield-label">{tr('Name')}{' '}<b>*</b></span>
            <input value={name} maxLength={80} onChange={(event) => { setName(event.target.value); setError(''); }} placeholder="..." aria-label={tr('Name')} autoFocus />
          </label>
          <label className="dbx-ofield">
            <span className="dbx-ofield-label">{tr('Description')}</span>
            <textarea value={description} maxLength={300} rows={3} onChange={(event) => setDescription(event.target.value)} placeholder="..." aria-label={tr('Description')} />
          </label>
          <DashboardAccessField
            value={access}
            onChange={(next) => { setAccess(next); setError(''); }}
            idPrefix="dbx-drawer-access"
            ownerId={dashboard?.owner?.id}
          />
          {editing && (
            <OutlinedSelect
              id="dbx-drawer-status"
              label={tr('Status')}
              value={status}
              options={STATUS_OPTIONS}
              onChange={setStatus}
            />
          )}
          {editing && <small className="dbx-hint dbx-ofield-hint">{tr('Inactive dashboards are hidden from everyone except their creator.')}</small>}
          {error && <p className="dbx-error" role="alert">{error}</p>}
        </div>
        <div className="dbx-drawer-foot">
          <button type="button" className="dbx-button" onClick={onClose}>{tr('Cancel')}</button>
          <button type="submit" className="dbx-button is-primary" disabled={saving}>{saving ? tr('Saving…') : tr('Save')}</button>
        </div>
      </form>
    </div>
  );
}
