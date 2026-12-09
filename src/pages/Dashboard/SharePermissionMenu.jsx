import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../../components/common/Icon';
import { SHARE_PERMISSIONS } from '../../services/dashboards';
import { tr } from '../../i18n';

const MENU_WIDTH = 236;
const GAP = 6;

/**
 * Edit / View picker for one person in "Share to": a small button that opens a menu with an
 * icon, a short description and a check on the current choice. The menu is rendered in a
 * portal with fixed positioning, so the drawer never clips it; it opens upwards when there is
 * no room below and stays inside the window. Keyboard: Enter / Space / ↓ open, ↑ ↓ move,
 * Enter picks, Escape closes (without closing the drawer), Tab leaves.
 */
export default function SharePermissionMenu({ value, onChange, personName, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const [active, setActive] = useState(0);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const itemRefs = useRef([]);
  const current = SHARE_PERMISSIONS.find((option) => option.value === value) || SHARE_PERMISSIONS[0];
  const menuId = `dbx-perm-${String(personName).replace(/\W+/g, '-')}`;

  function place() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const height = menuRef.current?.offsetHeight || 132;
    const below = window.innerHeight - rect.bottom;
    const up = below < height + GAP + 8 && rect.top > below;
    const left = Math.min(Math.max(8, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - 8);
    setPosition({ left, top: up ? rect.top - height - GAP : rect.bottom + GAP, up });
  }

  useLayoutEffect(() => { if (open) place(); }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!menuRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) setOpen(false);
    };
    const onScroll = (event) => { if (!menuRef.current?.contains(event.target)) place(); };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  useEffect(() => { if (open && position) itemRefs.current[active]?.focus(); }, [open, position, active]);

  function show() {
    if (disabled) return;
    setActive(Math.max(0, SHARE_PERMISSIONS.findIndex((option) => option.value === value)));
    setOpen(true);
  }

  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  function choose(option) {
    if (option.value !== value) onChange(option.value);
    close();
  }

  function onMenuKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive((index) => (index + 1) % SHARE_PERMISSIONS.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => (index - 1 + SHARE_PERMISSIONS.length) % SHARE_PERMISSIONS.length); }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0); }
    else if (event.key === 'End') { event.preventDefault(); setActive(SHARE_PERMISSIONS.length - 1); }
    else if (event.key === 'Tab') close(false);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`dbx-perm-button is-${current.value} ${open ? 'is-open' : ''}`}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => { if (event.key === 'ArrowDown' && !open) { event.preventDefault(); show(); } }}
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
          style={position ? { left: position.left, top: position.top, width: MENU_WIDTH } : { visibility: 'hidden', width: MENU_WIDTH }}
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
