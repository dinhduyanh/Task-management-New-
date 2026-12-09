import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const GAP = 6;

/**
 * Shared behaviour of the dashboard drawer's floating menus (Permission, Status, Edit / View).
 * The menu is meant to be rendered in a portal with fixed positioning, so the drawer never clips
 * it. It opens below its button, or above when there is no room below, and stays inside the
 * window; it follows the button on scroll / resize and closes on a click outside.
 * `width`: a number of pixels, or 'match' to take the button's width. `align`: 'start' or 'end'.
 * Keyboard: ↑ ↓ Home End move, Escape closes (without closing the drawer), Tab leaves.
 */
export default function usePopupMenu({ count, selectedIndex = 0, width = 'match', align = 'start' }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const [active, setActive] = useState(0);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const itemRefs = useRef([]);

  function place() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = width === 'match' ? rect.width : width;
    const height = menuRef.current?.offsetHeight || 140;
    const below = window.innerHeight - rect.bottom;
    const up = below < height + GAP + 8 && rect.top > below;
    const preferred = align === 'end' ? rect.right - menuWidth : rect.left;
    const left = Math.min(Math.max(8, preferred), window.innerWidth - menuWidth - 8);
    setPosition({ left, top: up ? rect.top - height - GAP : rect.bottom + GAP, up, width: menuWidth });
  }

  // place() only reads refs and the window; re-running on open is enough.
  // eslint-disable-next-line react-hooks/exhaustive-deps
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => { if (open && position) itemRefs.current[active]?.focus(); }, [open, position, active]);

  function show() {
    setActive(Math.max(0, selectedIndex));
    setOpen(true);
  }

  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  function toggle() {
    if (open) close();
    else show();
  }

  /** On the button: ↓ / ↑ open the menu. */
  function onButtonKey(event) {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); show(); }
  }

  function onMenuKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive((index) => (index + 1) % count); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => (index - 1 + count) % count); }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0); }
    else if (event.key === 'End') { event.preventDefault(); setActive(count - 1); }
    else if (event.key === 'Tab') close(false);
  }

  const menuStyle = position
    ? { left: position.left, top: position.top, width: position.width }
    : { visibility: 'hidden', width: typeof width === 'number' ? width : undefined };

  return { open, position, active, setActive, buttonRef, menuRef, itemRefs, show, close, toggle, onButtonKey, onMenuKey, menuStyle };
}
