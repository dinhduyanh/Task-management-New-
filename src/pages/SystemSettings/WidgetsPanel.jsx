import { useEffect, useState } from 'react';
import Icon from '../../components/common/Icon';
import { CHART_TYPE_LABELS } from '../../components/widgets/chartTypes';
import { api } from '../../services/api';
import { ConfirmModal } from '../SpaceBacklog/SprintModals';
import WidgetFormModal from './WidgetFormModal';
import { WIDGET_ACCESS, widgetVisibility } from '../../services/dashboards';
import { tr } from '../../i18n';
import TableEmptyState from '../../components/common/TableEmptyState';

/** Private / Public / Share to (with the people, on hover). */
function WidgetAccessPill({ widget }) {
  const visibility = widgetVisibility(widget.visibility);
  const option = WIDGET_ACCESS.find((item) => item.value === visibility);
  const people = widget.sharedWith || [];
  return (
    <span
      className={`ss-pill ss-access-pill is-${visibility}`}
      title={visibility === 'shared' ? people.map((person) => person.name).join(', ') : tr(option.hint)}
    >
      <Icon name={option.icon} size={12} /> {tr(option.label)}{visibility === 'shared' ? ` (${people.length})` : ''}
    </span>
  );
}

export default function WidgetsPanel({ onToast, onOpenDashboard }) {
  const [widgets, setWidgets] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(null);
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    let active = true;
    api.admin.getWidgets()
      .then((rows) => { if (active) { setWidgets(rows); setError(''); } })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [reloadKey]);

  async function toggleActive(widget) {
    try {
      const saved = await api.admin.updateWidget(widget.id, { isActive: !widget.isActive });
      setWidgets((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    } catch (toggleError) {
      onToast({ type: 'error', message: toggleError.message });
    }
  }

  return (
    <>
      <div className="ss-panel-head">
        <div>
          <h2>{tr('Widgets')}</h2>
          <p>{tr('SQL widgets shown on the Dashboard. Queries run on a read-only connection.')}</p>
        </div>
        <div className="ss-head-actions">
          <button type="button" className="ss-button" onClick={onOpenDashboard}><Icon name="dashboard" size={15} />{' '}{tr('Open Dashboard')}</button>
          <button type="button" className="ss-button is-primary" onClick={() => setForm({ widget: null })}><Icon name="plus" size={15} />{' '}{tr('New widget')}</button>
        </div>
      </div>

      <div className="ss-card">
        <div className="ss-scroll">
          <table className="ss-table">
            <thead><tr><th>{tr('Widget')}</th><th>{tr('Display')}</th><th>{tr('Visible to')}</th><th>{tr('Dashboard')}</th><th>{tr('Updated')}</th><th className="ss-actions"><span className="ss-visually-hidden">{tr('Actions')}</span></th></tr></thead>
            <tbody>
              {(widgets || []).map((widget) => (
                <tr key={widget.id}>
                  <td>
                    <button type="button" className="ss-name-button" onClick={() => setForm({ widget })}>
                      <strong>{widget.name}</strong>
                      <small><code>{widget.sql.replace(/\s+/g, ' ').slice(0, 90)}{widget.sql.length > 90 ? '…' : ''}</code></small>
                    </button>
                  </td>
                  <td className="ss-nowrap">{CHART_TYPE_LABELS[widget.chartType]}</td>
                  <td><WidgetAccessPill widget={widget} /></td>
                  <td>
                    <label className="ss-switch" title={widget.isActive ? tr('Shown on the Dashboard') : tr('Hidden')}>
                      <input type="checkbox" checked={widget.isActive} onChange={() => toggleActive(widget)} aria-label={tr('Show $0 on the Dashboard', widget.name)} />
                      <span aria-hidden="true" />
                    </label>
                  </td>
                  <td className="ss-date">{new Date(widget.updatedAt).toLocaleDateString()}</td>
                  <td className="ss-actions">
                    <button type="button" className="ss-icon-button" onClick={() => setForm({ widget })} aria-label={tr('Edit $0', widget.name)} title={tr('Edit')}><Icon name="edit" size={15} /></button>
                    <button
                      type="button"
                      className="ss-icon-button is-danger"
                      aria-label={tr('Delete $0', widget.name)}
                      title={tr('Delete')}
                      onClick={() => setConfirm({
                        title: `Delete ${widget.name}?`,
                        message: tr('The widget is removed from the Dashboard for everyone.'),
                        onConfirm: async () => {
                          try {
                            await api.admin.deleteWidget(widget.id);
                            setWidgets((current) => current.filter((item) => item.id !== widget.id));
                            onToast({ type: 'success', message: tr('$0 deleted.', widget.name) });
                          } catch (deleteError) {
                            onToast({ type: 'error', message: deleteError.message });
                          }
                        }
                      })}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </td>
                </tr>
              ))}
              {widgets !== null && !widgets.length && <TableEmptyState colSpan={6} className="ss-empty" icon="dashboard" title={tr('No widgets yet')} description={tr('No widgets yet. Create one to show data on the Dashboard.')} />}
              {widgets === null && <TableEmptyState colSpan={6} className="ss-empty" compact>{error ? <span>{error} <button type="button" className="ss-link" onClick={() => setReloadKey((value) => value + 1)}>{tr('Retry')}</button></span> : tr('Loading widgets…')}</TableEmptyState>}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <WidgetFormModal
          widget={form.widget}
          onClose={() => setForm(null)}
          onSaved={(saved, editing) => {
            setWidgets((current) => (editing ? current.map((item) => (item.id === saved.id ? saved : item)) : [...current, saved]));
            onToast({ type: 'success', message: editing ? tr('"$0" saved.', saved.name) : tr('$0 created.', saved.name) });
          }}
        />
      )}
      {confirm && <ConfirmModal title={confirm.title} message={confirm.message} onClose={() => setConfirm(null)} onConfirm={() => { confirm.onConfirm(); setConfirm(null); }} />}
    </>
  );
}
