import { createPortal } from 'react-dom';
import Icon from '../../components/common/Icon';
import { tr } from '../../i18n';
import usePopupMenu from './usePopupMenu';

/**
 * Outlined select of the dashboard drawer (Permission, Status): the label sits on the top
 * border like the other fields; the field shows the current option with its icon (or colour
 * dot) and opens a floating list as wide as the field. Each option shows an icon, its label,
 * a short description and a check when selected. Options: { value, label, description?,
 * icon? | dot? ('green' | 'grey') }. Labels and descriptions are translated here.
 * Keyboard: Enter / Space / ↓ open, ↑ ↓ move, Enter picks, Escape closes.
 */
export default function OutlinedSelect({ id, label, required = false, value, options, onChange, disabled = false }) {
  const selectedIndex = options.findIndex((option) => option.value === value);
  const { open, position, active, setActive, buttonRef, menuRef, itemRefs, close, toggle, onButtonKey, onMenuKey, menuStyle } = usePopupMenu({ count: options.length, selectedIndex });
  const current = options[selectedIndex];
  const labelId = `${id}-label`;
  const listId = `${id}-list`;

  function choose(option) {
    if (option.value !== value) onChange(option.value);
    close();
  }

  const mark = (option, size) => (option.dot
    ? <span className={`dbx-oselect-dot is-${option.dot}`} aria-hidden="true" />
    : option.icon ? <Icon name={option.icon} size={size} /> : null);

  return (
    <div className={`dbx-ofield dbx-oselect ${open ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''}`}>
      <span className="dbx-ofield-label" id={labelId}>{label}{required && <>{' '}<b>*</b></>}</span>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className="dbx-oselect-button"
        onClick={() => { if (!disabled) toggle(); }}
        onKeyDown={onButtonKey}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={`${labelId} ${id}`}
        data-value={value}
        disabled={disabled}
      >
        {current && <span className="dbx-oselect-mark">{mark(current, 15)}</span>}
        <span className="dbx-oselect-value">{current ? tr(current.label) : ''}</span>
        <Icon name="chevron" size={15} className="dbx-ofield-chevron" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={listId}
          className={`dbx-perm-menu dbx-select-menu ${position?.up ? 'is-up' : ''}`}
          role="listbox"
          aria-labelledby={labelId}
          style={menuStyle}
          onKeyDown={onMenuKey}
        >
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                ref={(element) => { itemRefs.current[index] = element; }}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={index === active ? 0 : -1}
                className={`dbx-perm-option ${selected ? 'is-selected' : ''}`}
                data-value={option.value}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option)}
              >
                <span className="dbx-perm-option-icon">{mark(option, 15)}</span>
                <span className="dbx-perm-option-text">
                  <strong>{tr(option.label)}</strong>
                  {option.description && <small>{tr(option.description)}</small>}
                </span>
                <span className="dbx-perm-check" aria-hidden="true">{selected && <Icon name="check" size={15} />}</span>
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
}
