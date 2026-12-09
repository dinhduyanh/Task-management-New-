import { useEffect, useRef, useState } from 'react';
import { COLUMN_LAYOUTS } from '../../services/dashboards';
import { tr } from '../../i18n';

/** A small picture of a column split: one box per column, widths in proportion. */
export function LayoutShape({ shape }) {
  return (
    <span className="dbx-layout-shape" aria-hidden="true">
      {shape.map((width, index) => <span key={index} style={{ flexGrow: width }} />)}
    </span>
  );
}

/**
 * "Change layout": a button that opens the five column splits (as in Jira). Choosing one
 * applies it right away; the current one is highlighted. Escape or a click outside closes it.
 */
export default function ChangeLayoutMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => { if (!wrapRef.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="dbx-layout-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`dbx-button dbx-change-layout ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="true"
        aria-expanded={open}
      >
        {tr('Change layout')}
      </button>
      {open && (
        <div className="dbx-layout-menu" role="radiogroup" aria-label={tr('Change layout')}>
          {COLUMN_LAYOUTS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={value === option.value}
              aria-label={tr(option.label)}
              title={tr(option.label)}
              data-layout={option.value}
              className={`dbx-layout-option ${value === option.value ? 'is-selected' : ''}`}
              onClick={() => { onChange(option.value); setOpen(false); }}
            >
              <LayoutShape shape={option.shape} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
