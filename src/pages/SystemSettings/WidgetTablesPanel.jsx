import { useMemo, useState } from 'react';
import Icon from '../../components/common/Icon';
import { tr } from '../../i18n';

/**
 * "Tables" of the SQL widget editor: the tables of the system database that widget queries can
 * read, with their columns (type, primary key, reference). A search box filters tables and
 * columns; a click on a table or column name types it into the query at the cursor.
 * tables: [{ name, rows, columns: [{ name, type, primaryKey, notNull, references }] }] | null
 */
export default function WidgetTablesPanel({ tables, error, onInsert, onClose, onRetry }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const search = query.trim().toLowerCase();

  const visible = useMemo(() => (tables || []).map((table) => {
    if (!search || table.name.toLowerCase().includes(search)) return { table, columns: table.columns, match: false };
    const columns = table.columns.filter((column) => column.name.toLowerCase().includes(search));
    return columns.length ? { table, columns, match: true } : null;
  }).filter(Boolean), [tables, search]);

  function toggle(name) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  }

  return (
    <aside
      className="ss-tables"
      aria-label={tr('Tables')}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}
    >
      <div className="ss-tables-head">
        <strong>{tr('Tables')}{tables ? <span className="ss-tables-count">{tables.length}</span> : null}</strong>
        <button type="button" className="ss-icon-button ss-tables-close" onClick={onClose} aria-label={tr('Close tables')} title={tr('Close')}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <label className="ss-tables-search">
        <Icon name="search" size={14} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={tr('Search tables or columns')}
          aria-label={tr('Search tables or columns')}
        />
      </label>
      <small className="ss-tables-hint">{tr('Click a name to add it to the query.')}</small>
      <div className="ss-tables-list" role="tree" aria-label={tr('Tables')}>
        {error && <p className="ss-form-error">{error} <button type="button" className="ss-link" onClick={onRetry}>{tr('Retry')}</button></p>}
        {!error && tables === null && <p className="ss-tables-empty">{tr('Loading tables…')}</p>}
        {tables && !visible.length && <p className="ss-tables-empty">{tr('No tables or columns match "$0".', query.trim())}</p>}
        {visible.map(({ table, columns, match }) => {
          const expanded = match || open.has(table.name);
          return (
            <div key={table.name} className={`ss-table-item ${expanded ? 'is-open' : ''}`} role="treeitem" aria-expanded={expanded} data-table={table.name}>
              <div className="ss-table-row">
                <button
                  type="button"
                  className="ss-table-toggle"
                  onClick={() => toggle(table.name)}
                  aria-label={expanded ? tr('Hide columns of $0', table.name) : tr('Show columns of $0', table.name)}
                  title={expanded ? tr('Hide columns') : tr('Show columns')}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {expanded ? <path d="m7 10 5 5 5-5" /> : <path d="m10 7 5 5-5 5" />}
                  </svg>
                </button>
                <button type="button" className="ss-table-name" onClick={() => onInsert(table.name)} title={tr('Add $0 to the query', table.name)}>
                  <Icon name="database" size={14} />
                  <span>{table.name}</span>
                </button>
                {table.rows !== null && <span className="ss-table-rows" title={tr('$0 rows', table.rows)}>{table.rows.toLocaleString()}</span>}
              </div>
              {expanded && (
                <ul className="ss-table-columns" role="group">
                  {columns.map((column) => (
                    <li key={column.name}>
                      <button type="button" className="ss-column-name" onClick={() => onInsert(column.name)} title={column.references ? tr('References $0', column.references) : tr('Add $0 to the query', column.name)}>
                        <span className="ss-column-label">{column.name}</span>
                        {column.primaryKey && <span className="ss-column-badge is-pk">PK</span>}
                        {column.references && <span className="ss-column-badge is-fk">FK</span>}
                        <span className="ss-column-type">{column.type.toLowerCase() || '—'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
