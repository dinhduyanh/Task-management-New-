import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/common/Icon';
import { CHART_TYPE_LABELS } from '../../components/widgets/chartTypes';
import { tr } from '../../i18n';

const CHART_ICONS = { table: 'list', number: 'info', bar: 'chart', line: 'chart', pie: 'dashboard' };

/**
 * "Add widget": a panel on the right listing the SQL widgets the user may add (configured by
 * administrators). "Add" puts the gadget at the top of the target column; gadgets can also be
 * dragged from here into any column. The dashboard stays usable while the panel is open.
 */
export default function AddGadgetPanel({ widgets, usedIds, targetLabel, error = '', onAdd, onClose, onDragStart, onDragEnd }) {
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  const needle = query.trim().toLowerCase();
  const list = (widgets || []).filter((widget) => !needle || `${widget.name} ${widget.description || ''}`.toLowerCase().includes(needle));

  useEffect(() => {
    searchRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape' && !event.defaultPrevented) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside className="dbx-gadget-panel" aria-label={tr('Add widget')}>
      <div className="dbx-gadget-head">
        <div>
          <h2>{tr('Add widget')}</h2>
          <small>{tr('Added to the top of $0. You can also drag a gadget into any column.', targetLabel)}</small>
        </div>
        <button type="button" className="dbx-icon-button" onClick={onClose} aria-label={tr('Close')}><Icon name="close" size={16} /></button>
      </div>
      <label className="dbx-input dbx-gadget-search">
        <Icon name="search" size={14} />
        <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr('Search gadgets')} aria-label={tr('Search gadgets')} />
      </label>
      <div className="dbx-gadget-list">
        {error && <div className="dbx-palette-empty" role="alert">{error}</div>}
        {!error && widgets === null && <div className="dbx-palette-empty">{tr('Loading widgets…')}</div>}
        {!error && widgets !== null && !widgets.length && <div className="dbx-palette-empty">{tr('No widgets are available yet. An administrator can create them in System settings › Widgets.')}</div>}
        {!error && widgets !== null && widgets.length > 0 && !list.length && <div className="dbx-palette-empty">{tr('No widgets match “$0”.', query)}</div>}
        {list.map((widget) => (
          <div
            key={widget.id}
            className="dbx-gadget-item"
            draggable
            onDragStart={(event) => onDragStart(event, widget)}
            onDragEnd={onDragEnd}
            data-widget={widget.name}
          >
            <span className="dbx-palette-icon"><Icon name={CHART_ICONS[widget.chartType] || 'chart'} size={16} /></span>
            <span className="dbx-palette-text">
              <strong>{widget.name}</strong>
              <small>{CHART_TYPE_LABELS[widget.chartType] || tr('Widget')}{usedIds.has(widget.id) ? tr(' · on dashboard') : ''}</small>
              {widget.description && <em>{tr(widget.description)}</em>}
            </span>
            <button type="button" className="dbx-button dbx-gadget-add" onClick={() => onAdd(widget)} aria-label={tr('Add $0', widget.name)}>{tr('Add')}</button>
          </div>
        ))}
      </div>
    </aside>
  );
}
