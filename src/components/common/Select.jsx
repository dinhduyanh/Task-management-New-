import { Children, Fragment, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { searchText } from '../../services/searchText';
import { tr } from '../../i18n';
import './Select.css';

const GAP = 6;
const MENU_MAX = 300;
const SEARCH_FROM = 10;

/** Plain text of an option's children (for type-ahead and search). */
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf(node.props.children);
  return '';
}

/** Reads <option> children (also inside fragments / arrays) like a native <select> does. */
function readOptions(children, out = []) {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) { readOptions(child.props.children, out); return; }
    if (child.type === 'option') {
      const text = textOf(child.props.children);
      out.push({
        value: String(child.props.value ?? text),
        label: child.props.children,
        text,
        disabled: Boolean(child.props.disabled),
        title: child.props.title
      });
    }
  });
  return out;
}

/**
 * Drop-in replacement for a native <select>: same props (value, onChange, disabled, id,
 * className, aria-label, title, name, onClick) and the same <option> children, so callers keep
 * `event.target.value`. It renders a styled button and a floating list in a portal (never clipped
 * by tables, modals or drawers), opening downwards or upwards depending on the room.
 * Extra props:
 *   options   [{ value, label, disabled?, tone? }] instead of <option> children
 *   tone      colour of a pill trigger ('green' | 'grey' | 'blue' | 'purple' | 'yellow' | 'red' …);
 *             a function (value) => tone also colours the options
 *   variant   'field' (default) | 'inline' (blue text inside a labelled filter box) |
 *             'pill' (compact coloured badge) | 'ghost' (borderless)
 *   block     take the full width of the form field
 *   size      'md' (default) | 'sm'
 *   placeholder  text shown when the value matches no option / an empty option
 * Keyboard: Enter / Space / ↑ ↓ open; ↑ ↓ Home End move; Enter picks; Esc closes (without
 * closing the dialog around it); typing jumps to an option; long lists get a search box.
 */
export default function Select({
  value,
  defaultValue,
  onChange,
  options: optionsProp,
  children,
  disabled = false,
  id,
  name,
  className = '',
  title,
  onClick,
  tone,
  variant = 'field',
  block = false,
  size = 'md',
  placeholder,
  menuWidth,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  required
}) {
  const options = optionsProp
    ? optionsProp.map((option) => ({ ...option, value: String(option.value), text: option.text ?? textOf(option.label) }))
    : readOptions(children);
  const [innerValue, setInnerValue] = useState(defaultValue === undefined ? undefined : String(defaultValue));
  const current = value === undefined || value === null ? innerValue : String(value);
  const matchIndex = options.findIndex((option) => option.value === current);
  const selectedIndex = matchIndex >= 0 ? matchIndex : (current === undefined && !placeholder ? 0 : -1);
  const selected = options[selectedIndex];

  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState('');
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const typeahead = useRef({ text: '', at: 0 });
  const autoId = useId();
  const listId = `${id || autoId}-listbox`;
  const optionId = (index) => `${id || autoId}-option-${index}`;

  const searchable = options.length > SEARCH_FROM;
  const needle = searchText(query).trim();
  const visible = options
    .map((option, index) => ({ option, index }))
    .filter(({ option }) => !needle || needle.split(/\s+/).every((word) => searchText(option.text).includes(word)));
  const activeVisible = Math.min(active, Math.max(visible.length - 1, 0));

  function place() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(Math.max(menuWidth || 0, rect.width, 160), window.innerWidth - 16);
    const height = Math.min(menuRef.current?.offsetHeight || MENU_MAX, MENU_MAX + 60);
    const below = window.innerHeight - rect.bottom;
    const up = below < height + GAP + 8 && rect.top > below;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    const room = (up ? rect.top : below) - GAP - 8;
    setPosition({ left, top: up ? undefined : rect.bottom + GAP, bottom: up ? window.innerHeight - rect.top + GAP : undefined, up, width, maxHeight: Math.max(120, Math.min(MENU_MAX + 60, room)) });
  }

  // place() only reads refs and the window; re-running on open / filter is enough.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (open) place(); }, [open, visible.length]);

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

  useEffect(() => {
    if (open && position && searchable) searchRef.current?.focus();
  }, [open, position, searchable]);

  useEffect(() => {
    if (!open) return;
    const element = menuRef.current?.querySelector(`[data-index="${visible[activeVisible]?.index}"]`);
    element?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeVisible, visible]);

  function show() {
    if (disabled) return;
    setQuery('');
    const start = selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => !option.disabled);
    setActive(Math.max(0, start));
    setOpen(true);
  }

  function close(focusButton = true) {
    setOpen(false);
    setQuery('');
    if (focusButton) buttonRef.current?.focus();
  }

  function choose(option) {
    if (!option || option.disabled) return;
    close();
    if (option.value === current) return;
    if (value === undefined) setInnerValue(option.value);
    const target = { value: option.value, name, id };
    onChange?.({ target, currentTarget: target, type: 'change', preventDefault() {}, stopPropagation() {} });
  }

  function move(step) {
    if (!visible.length) return;
    let next = activeVisible;
    for (let tries = 0; tries < visible.length; tries += 1) {
      next = (next + step + visible.length) % visible.length;
      if (!visible[next].option.disabled) break;
    }
    setActive(next);
  }

  function edge(last) {
    const list = last ? [...visible].reverse() : visible;
    const found = list.findIndex(({ option }) => !option.disabled);
    if (found >= 0) setActive(last ? visible.length - 1 - found : found);
  }

  function jumpTo(char, now) {
    const state = typeahead.current;
    state.text = now - state.at > 700 ? char : state.text + char;
    state.at = now;
    const wanted = searchText(state.text);
    const from = open ? activeVisible : Math.max(selectedIndex, 0);
    const list = open ? visible : options.map((option, index) => ({ option, index }));
    for (let step = state.text.length === 1 ? 1 : 0; step <= list.length; step += 1) {
      const entry = list[(from + step) % list.length];
      if (entry && !entry.option.disabled && searchText(entry.option.text).startsWith(wanted)) {
        if (!open) show();
        setActive((from + step) % list.length);
        return;
      }
    }
  }

  function onKey(event) {
    const { key } = event;
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') { event.preventDefault(); event.stopPropagation(); show(); }
      else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) jumpTo(key, event.timeStamp);
      return;
    }
    if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (key === 'ArrowDown') { event.preventDefault(); move(1); }
    else if (key === 'ArrowUp') { event.preventDefault(); move(-1); }
    else if (key === 'Home' && event.target === buttonRef.current) { event.preventDefault(); edge(false); }
    else if (key === 'End' && event.target === buttonRef.current) { event.preventDefault(); edge(true); }
    else if (key === 'Enter' || (key === ' ' && event.target === buttonRef.current)) { event.preventDefault(); event.stopPropagation(); choose(visible[activeVisible]?.option); }
    else if (key === 'Tab') close(false);
    else if (key.length === 1 && event.target === buttonRef.current && !event.ctrlKey && !event.metaKey) jumpTo(key, event.timeStamp);
  }

  const toneOf = (optionValue) => (typeof tone === 'function' ? tone(optionValue) : null);
  const triggerTone = typeof tone === 'function' ? toneOf(selected?.value) : tone;
  const isPlaceholder = !selected || selected.value === '';
  const shown = selected ? selected.label : (placeholder ?? '');

  const classes = [
    'ui-select',
    `ui-select--${variant}`,
    size === 'sm' ? 'ui-select--sm' : '',
    block ? 'ui-select--block' : '',
    triggerTone ? `ui-tone-${triggerTone}` : '',
    open ? 'is-open' : '',
    isPlaceholder ? 'is-placeholder' : '',
    className
  ].filter(Boolean).join(' ');

  const stop = (event) => event.stopPropagation();

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        name={name}
        type="button"
        className={classes}
        title={title}
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && !searchable && visible[activeVisible] ? optionId(visible[activeVisible].index) : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-required={required || undefined}
        data-value={current ?? ''}
        onClick={(event) => { onClick?.(event); if (open) close(); else show(); }}
        onKeyDown={onKey}
      >
        <span className="ui-select-value">{shown}</span>
        <Icon name="chevron" size={14} className="ui-select-chevron" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className={`ui-select-menu ${position?.up ? 'is-up' : ''}`}
          style={position
            ? { left: position.left, top: position.top, bottom: position.bottom, width: position.width, maxHeight: position.maxHeight }
            : { visibility: 'hidden' }}
          onMouseDown={stop}
          onPointerDown={stop}
          onClick={stop}
          onKeyDown={(event) => { onKey(event); event.stopPropagation(); }}
        >
          {searchable && (
            <div className="ui-select-search">
              <Icon name="search" size={14} />
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => { setQuery(event.target.value); setActive(0); }}
                placeholder={tr('Search')}
                aria-label={tr('Search')}
                aria-controls={listId}
                aria-activedescendant={visible[activeVisible] ? optionId(visible[activeVisible].index) : undefined}
              />
            </div>
          )}
          <div id={listId} className="ui-select-list" role="listbox" aria-label={ariaLabel}>
            {visible.map(({ option, index }, position_) => {
              const isSelected = index === selectedIndex;
              const optionTone = toneOf(option.value) || option.tone;
              return (
                <div
                  key={`${option.value}-${index}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  data-index={index}
                  title={option.title}
                  data-value={option.value}
                  className={[
                    'ui-select-option',
                    isSelected ? 'is-selected' : '',
                    position_ === activeVisible ? 'is-active' : '',
                    option.disabled ? 'is-disabled' : '',
                    option.value === '' ? 'is-empty' : ''
                  ].filter(Boolean).join(' ')}
                  onMouseEnter={() => setActive(position_)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                >
                  {optionTone && <span className={`ui-select-dot ui-tone-${optionTone}`} aria-hidden="true" />}
                  <span className="ui-select-option-label">{option.label}</span>
                  <span className="ui-select-check" aria-hidden="true">{isSelected && <Icon name="check" size={14} />}</span>
                </div>
              );
            })}
            {!visible.length && <div className="ui-select-empty">{tr('No matches')}</div>}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
