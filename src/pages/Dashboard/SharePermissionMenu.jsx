import { createPortal } from 'react-dom';
import Icon from '../../components/common/Icon';
import { SHARE_PERMISSIONS } from '../../services/dashboards';
import { tr } from '../../i18n';
import usePopupMenu from './usePopupMenu';

const MENU_WIDTH = 236;

/**
 * Edit / View picker for one person in "Share to": a small button that opens a menu with an
 * icon, a short description and a check on the current choice (see usePopupMenu for the
 * positioning and the keyboard).
 */
export default function SharePermissionMenu({ value, onChange, personName, disabled = false }) {
  const selectedIndex = SHARE_PERMISSIONS.findIndex((option) => option.value === value);
  const { open, position, active, setActive, buttonRef, menuRef, itemRefs, close, toggle, onButtonKey, onMenuKey, menuStyle } = usePopupMenu({ count: SHARE_PERMISSIONS.length, selectedIndex, width: MENU_WIDTH, align: 'end' });
  const current = SHARE_PERMISSIONS[selectedIndex] || SHARE_PERMISSIONS[0];
  const menuId = `dbx-perm-${String(personName).replace(/\W+/g, '-')}`;

  function choose(option) {
    if (option.value !== value) onChange(option.value);
    close();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`dbx-perm-button is-${current.value} ${open ? 'is-open' : ''}`}
        onClick={() => { if (!disabled) toggle(); }}
        onKeyDown={onButtonKey}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={tr('Permission of $0', personName)}
        data-permission={current.value}
        disabled={disabled}
      >
        <Icon name={current.icon} size={13} />
        <span>{tr(current.label)}</span>
        <Icon name="chevron" size={13} className="dbx-perm-chevron" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          className={`dbx-perm-menu ${position?.up ? 'is-up' : ''}`}
          role="menu"
          aria-label={tr('Permission of $0', personName)}
          style={menuStyle}
          onKeyDown={onMenuKey}
        >
          {SHARE_PERMISSIONS.map((option, index) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                ref={(element) => { itemRefs.current[index] = element; }}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                tabIndex={index === active ? 0 : -1}
                className={`dbx-perm-option ${selected ? 'is-selected' : ''}`}
                data-value={option.value}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option)}
              >
                <span className="dbx-perm-option-icon"><Icon name={option.icon} size={15} /></span>
                <span className="dbx-perm-option-text">
                  <strong>{tr(option.label)}</strong>
                  <small>{tr(option.description)}</small>
                </span>
                <span className="dbx-perm-check" aria-hidden="true">{selected && <Icon name="check" size={15} />}</span>
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}
