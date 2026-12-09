import { useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon';
import './TableEmptyState.css';

/** Nearest ancestor that scrolls sideways (the table's scroll box), or null. */
function scrollBoxOf(element) {
  for (let node = element?.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowX } = getComputedStyle(node);
    if (overflowX === 'auto' || overflowX === 'scroll') return node;
  }
  return null;
}

/**
 * Empty / loading / error message of a data table, centred horizontally and vertically in the
 * table's visible area. Inside a <tbody> it renders a full-width row (<td colSpan>); the message
 * is as wide as the table's scroll box and sticks to its left edge, so it stays centred on screen
 * when a wide table scrolls sideways. With `asRow={false}` it renders only the block (for empty
 * states placed under a table).
 * Props: colSpan, icon, title, description, action (node), children (extra content),
 * className (kept on the cell / block for page-specific hooks), compact (smaller height).
 */
export default function TableEmptyState({ colSpan = 1, icon, title, description, action, children, className = '', compact = false, asRow = true }) {
  const blockRef = useRef(null);
  const [width, setWidth] = useState(null);

  useLayoutEffect(() => {
    if (!asRow) return undefined;
    const box = scrollBoxOf(blockRef.current);
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => setWidth(box.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, [asRow]);

  const block = (
    <div
      ref={blockRef}
      className={`tbl-empty ${compact ? 'is-compact' : ''} ${asRow ? '' : className}`.trim()}
      style={width ? { width } : undefined}
      role="status"
    >
      {icon && <span className="tbl-empty-icon" aria-hidden="true"><Icon name={icon} size={compact ? 22 : 26} /></span>}
      {title && <strong className="tbl-empty-title">{title}</strong>}
      {description && <span className="tbl-empty-text">{description}</span>}
      {children}
      {action && <div className="tbl-empty-action">{action}</div>}
    </div>
  );

  if (!asRow) return block;
  return (
    <tr className="tbl-empty-row">
      <td colSpan={colSpan} className={`tbl-empty-cell ${className}`.trim()}>{block}</td>
    </tr>
  );
}
