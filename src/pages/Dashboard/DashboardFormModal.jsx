import { useEffect, useId, useState } from 'react';
import Icon from '../../components/common/Icon';
import DashboardAccessField from './DashboardAccessField';
import { tr } from '../../i18n';
import './Dashboards.css';

/**
 * "Create dashboard" drawer (right side): Name, Description and Permission only. The new
 * dashboard starts empty; widgets are added later with Edit. With `dashboard` it edits
 * those same fields (owner only). onSubmit(values) resolves when saved, rejects on error.
 */
export default function DashboardFormModal({ dashboard = null, onClose, onSubmit }) {
  const titleId = useId();
  const editing = Boolean(dashboard);
  const [name, setName] = useState(dashboard?.name || '');
  const [description, setDescription] = useState(dashboard?.description || '');
  const [access, setAccess] = useState({
    visibility: dashboard?.visibility || 'public',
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
    <div className="dbx-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="dbx-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={submit} noValidate>
        <div className="dbx-drawer-head">
          <h2 id={titleId}>{editing ? tr('Edit dashboard') : tr('Create dashboard')}</h2>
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
            variant="select"
            value={access}
            onChange={(next) => { setAccess(next); setError(''); }}
            idPrefix="dbx-drawer-access"
            ownerId={dashboard?.owner?.id}
          />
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
