import { useEffect, useId, useState } from 'react';
import Icon from '../../components/common/Icon';
import DashboardAccessField from './DashboardAccessField';
import { tr } from '../../i18n';

/**
 * New dashboard (name, description, access) or, with `dashboard`, its access settings.
 * onSubmit(values) resolves when saved and rejects with the server's error.
 */
export default function DashboardFormModal({ dashboard = null, onClose, onSubmit }) {
  const titleId = useId();
  const editing = Boolean(dashboard);
  const [name, setName] = useState(dashboard?.name || '');
  const [description, setDescription] = useState(dashboard?.description || '');
  const [access, setAccess] = useState({
    visibility: dashboard?.visibility || 'private',
    sharedWith: (dashboard?.sharedWith || []).map((person) => person.id)
  });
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
        sharedWith: access.visibility === 'shared' ? access.sharedWith : []
      });
    } catch (submitError) {
      setError(submitError.message);
      setSaving(false);
    }
  }

  return (
    <div className="dbx-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="dbx-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={submit} noValidate>
        <div className="dbx-modal-head">
          <h2 id={titleId}>{editing ? tr('Edit $0', dashboard.name) : tr('New dashboard')}</h2>
          <button type="button" className="dbx-icon-button" onClick={onClose} aria-label={tr('Close')}><Icon name="close" size={15} /></button>
        </div>
        <div className="dbx-modal-body">
          <label className="dbx-field">
            <span>{tr('Name')}{' '}<b>*</b></span>
            <input value={name} maxLength={80} onChange={(event) => { setName(event.target.value); setError(''); }} placeholder={tr('e.g. Sprint health')} autoFocus />
          </label>
          <label className="dbx-field">
            <span>{tr('Description')}</span>
            <input value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} placeholder={tr('What is this dashboard for?')} />
          </label>
          <DashboardAccessField value={access} onChange={(next) => { setAccess(next); setError(''); }} idPrefix="dbx-modal-access" ownerId={dashboard?.owner?.id} />
          {error && <p className="dbx-error" role="alert">{error}</p>}
        </div>
        <div className="dbx-modal-foot">
          <button type="button" className="dbx-button" onClick={onClose}>{tr('Cancel')}</button>
          <button type="submit" className="dbx-button is-primary" disabled={saving}>
            <Icon name="check" size={14} />{' '}{saving ? tr('Saving…') : editing ? tr('Save') : tr('Create')}
          </button>
        </div>
      </form>
    </div>
  );
}
