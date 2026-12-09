import { Fragment, useEffect, useRef, useState } from 'react';
import Icon from '../../components/common/Icon';
import WidgetCard from './WidgetCard';
import { tr } from '../../i18n';

/** Where a dragged gadget would land in a column: before the first card whose middle is below the pointer. */
function indexAt(columnElement, clientY) {
  const cards = [...columnElement.querySelectorAll(':scope > .dbx-gadget')];
  const found = cards.findIndex((card) => {
    const rect = card.getBoundingClientRect();
    return clientY < rect.top + rect.height / 2;
  });
  return found === -1 ? cards.length : found;
}

function GadgetMenu({ slot, column, index, columns, onMove, onRemove }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const name = slot.widget.name;
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => { if (!wrapRef.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const items = [
    { key: 'up', label: tr('Move up'), disabled: index === 0 },
    { key: 'down', label: tr('Move down'), disabled: index === columns[column].length - 1 },
    { key: 'left', label: tr('Move to the left column'), disabled: column === 0 },
    { key: 'right', label: tr('Move to the right column'), disabled: column === columns.length - 1 }
  ].filter((item) => !item.disabled);
  return (
    <div className="dbx-gadget-menu-wrap" ref={wrapRef}>
      <button type="button" className="dbx-icon-button" onClick={() => setOpen((value) => !value)} aria-haspopup="menu" aria-expanded={open} aria-label={tr('More actions for $0', name)} title={tr('More actions')}>
        <Icon name="moreVertical" size={15} />
      </button>
      {open && (
        <div className="dbx-gadget-menu" role="menu">
          {items.map((item) => (
            <button key={item.key} type="button" role="menuitem" onClick={() => { setOpen(false); onMove(slot.key, item.key); }}>{item.label}</button>
          ))}
          <button type="button" role="menuitem" className="is-danger" onClick={() => { setOpen(false); onRemove(slot.key); }}>
            <Icon name="trash" size={13} />{' '}{tr('Remove')}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The dashboard's columns. Viewing: the gadgets, column by column. Editing (as in Jira): each
 * column is a drop area; gadgets are dragged by their card within and between columns, and a
 * line shows where they will land. Each gadget's ⋮ menu moves or removes it without dragging.
 */
export default function DashboardColumns({
  columns,
  template,
  editing = false,
  refreshKey = 0,
  dragging = null, // the key of the gadget being dragged
  dropTarget = null, // { column, index }
  isDragActive = () => false,
  onDropTargetChange = () => {},
  onDrop = () => {},
  onGadgetDragStart = () => {},
  onDragEnd = () => {},
  onMove = () => {},
  onRemove = () => {},
  onAddToColumn = () => {}
}) {
  return (
    <div className={`dbx-columns ${editing ? 'is-editing' : ''}`} style={{ gridTemplateColumns: template }} data-columns={columns.length}>
      {columns.map((slots, column) => {
        const over = dropTarget && dropTarget.column === column;
        const line = (index) => (over && dropTarget.index === index ? <div className="dbx-drop-line" aria-hidden="true" /> : null);
        return (
          <section
            key={column}
            className={`dbx-column ${over ? 'is-over' : ''} ${slots.length ? '' : 'is-empty'}`}
            data-column={column}
            aria-label={tr('Column $0', column + 1)}
            onDragOver={editing ? (event) => {
              if (!isDragActive()) return;
              event.preventDefault();
              const index = indexAt(event.currentTarget, event.clientY);
              if (!dropTarget || dropTarget.column !== column || dropTarget.index !== index) onDropTargetChange({ column, index });
            } : undefined}
            onDragLeave={editing ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) onDropTargetChange(null);
            } : undefined}
            onDrop={editing ? (event) => { event.preventDefault(); onDrop(column, indexAt(event.currentTarget, event.clientY)); } : undefined}
          >
            {slots.map((slot, index) => (
              <Fragment key={slot.key}>
                {line(index)}
                <WidgetCard
                  widget={slot.widget}
                  available={slot.available}
                  refreshKey={refreshKey}
                  className={`dbx-gadget ${dragging === slot.key ? 'is-dragging' : ''}`}
                  data-gadget={slot.widget.name}
                  draggable={editing || undefined}
                  onDragStart={editing ? (event) => onGadgetDragStart(event, slot) : undefined}
                  onDragEnd={editing ? onDragEnd : undefined}
                  toolbar={editing ? (
                    <div className="dbx-slot-tools">
                      <span className="dbx-slot-grip" title={tr('Drag to move')} aria-hidden="true"><Icon name="grip" size={14} /></span>
                      <GadgetMenu slot={slot} column={column} index={index} columns={columns} onMove={onMove} onRemove={onRemove} />
                    </div>
                  ) : null}
                />
              </Fragment>
            ))}
            {line(slots.length)}
            {editing && !slots.length && (
              <div className="dbx-column-empty">
                <span className="dbx-column-art" aria-hidden="true"><Icon name="file" size={44} /><span><Icon name="plus" size={16} /></span></span>
                <p>
                  {tr('Drag a gadget to this column or')}{' '}
                  <button type="button" className="dbx-link" onClick={() => onAddToColumn(column)}>{tr('add a new gadget')}</button>
                </p>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
