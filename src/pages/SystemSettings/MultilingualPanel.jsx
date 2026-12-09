import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../../components/common/Icon';
import { api } from '../../services/api';
import { loadTranslations, tr } from '../../i18n';
import MenuButton from '../SpaceBacklog/MenuButton';
import { ConfirmModal } from '../SpaceBacklog/SprintModals';
import SettingsModal from './SettingsModal';
import Select from '../../components/common/Select';
import TableEmptyState from '../../components/common/TableEmptyState';

const PAGE_SIZES = [10, 20, 50, 100];
const EMPTY_FILTERS = { name: '', vi: '', en: '', status: 'all' };
const NAME_RE = /^[A-Za-z0-9._-]{1,120}$/;
const EDITABLE = [
  { key: 'defaultValue', label: 'Default value' },
  { key: 'vi', label: 'Vietnamese' },
  { key: 'en', label: 'English' }
];

/** Applies saved strings to the running app at once (the whole UI re-renders). */
function refreshLiveStrings() {
  return loadTranslations(api.getI18n);
}

/** Page numbers with gaps: 1 … 4 5 6 … 20 */
function pageList(page, pageCount) {
  const pages = new Set([1, pageCount, page - 1, page, page + 1]);
  const sorted = [...pages].filter((value) => value >= 1 && value <= pageCount).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((value, index) => {
    if (index && value - sorted[index - 1] > 1) out.push(`gap-${value}`);
    out.push(value);
  });
  return out;
}

function StatusSwitch({ row, onChange, disabled }) {
  const active = row.status === 'active';
  return (
    <label className="ml-status" title={active ? tr('Click to deactivate') : tr('Click to activate')}>
      <span className="ss-switch">
        <input type="checkbox" checked={active} disabled={disabled} onChange={() => onChange(active ? 'inactive' : 'active')} aria-label={tr('Status of $0', row.name)} />
        <span />
      </span>
      <span className={`ss-status ${active ? 'is-active' : 'is-inactive'}`}>{active ? tr('Active') : tr('Inactive')}</span>
    </label>
  );
}

/** Click to edit; Enter or leaving the field saves, Escape cancels. Shift+Enter adds a line. */
function InlineCell({ row, field, label, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);
  const value = row[field] || '';

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  async function commit() {
    if (!editing || saving) return;
    if (draft === value) { setEditing(false); return; }
    setSaving(true);
    const ok = await onSave(row, { [field]: draft });
    setSaving(false);
    if (ok) setEditing(false);
    else inputRef.current?.focus();
  }

  if (!editing) {
    return (
      <button
        type="button"
        className={`ml-cell ${value ? '' : 'is-empty'}`}
        onClick={() => { setDraft(value); setEditing(true); }}
        title={tr('Click to edit')}
        aria-label={tr('Edit $0 of $1', tr(label), row.name)}
      >
        <span>{value || tr('Click to add')}</span>
        <Icon name="edit" size={13} />
      </button>
    );
  }
  return (
    <textarea
      ref={inputRef}
      className="ml-cell-input"
      value={draft}
      rows={Math.min(4, Math.max(1, draft.split('\n').length))}
      disabled={saving}
      aria-label={tr('$0 of $1', tr(label), row.name)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setEditing(false); }
        if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); commit(); }
      }}
    />
  );
}

function TranslationFormModal({ row = null, onClose, onSaved }) {
  const editing = Boolean(row);
  const [values, setValues] = useState({
    name: row?.name || '',
    defaultValue: row?.defaultValue || '',
    vi: row?.vi || '',
    en: row?.en || '',
    status: row?.status || 'active'
  });
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));
  const errors = {
    name: !NAME_RE.test(values.name.trim()) ? tr('Use 1-120 letters, numbers, ".", "_" or "-" (no spaces).') : '',
    defaultValue: !values.defaultValue.trim() ? tr('Default value is required.') : ''
  };
  const invalid = Object.values(errors).some(Boolean);

  async function save() {
    setTouched(true);
    if (invalid) return;
    setSaving(true);
    setError('');
    try {
      const body = { ...values, name: values.name.trim() };
      const saved = editing ? await api.admin.updateTranslation(row.id, body) : await api.admin.createTranslation(body);
      onSaved(saved, editing);
      onClose();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  const fieldError = (key) => (touched && errors[key] ? <small className="ss-field-error">{errors[key]}</small> : null);
  return (
    <SettingsModal
      title={editing ? tr('Edit multilingual') : tr('Create multilingual')}
      wide
      onClose={onClose}
      onSubmit={save}
      footer={<>
        {error && <span className="ss-form-error" role="alert">{error}</span>}
        <button type="button" className="ss-button" onClick={onClose}>{tr('Cancel')}</button>
        <button type="submit" className="ss-button is-primary" disabled={saving}>{saving ? tr('Saving…') : editing ? tr('Save changes') : tr('Create')}</button>
      </>}
    >
      <div className="ss-form-grid">
        <label className="ss-field ss-span-2">
          <span>{tr('Name')}{' '}<b>*</b></span>
          <input value={values.name} maxLength={120} autoFocus onChange={set('name')} placeholder="e.g. export.done" aria-invalid={touched && Boolean(errors.name)} autoComplete="off" />
          {fieldError('name') || <small className="ss-hint">{tr('Unique key used by the interface.')}</small>}
        </label>
        <label className="ss-field ss-span-2">
          <span>{tr('Default value')}{' '}<b>*</b></span>
          <textarea rows={2} value={values.defaultValue} maxLength={2000} onChange={set('defaultValue')} aria-invalid={touched && Boolean(errors.defaultValue)} />
          {fieldError('defaultValue') || <small className="ss-hint">{tr('Shown when a translation is missing or inactive. Use $0, $1… for values, e.g. "Exported $0/$1 files."')}</small>}
        </label>
        <label className="ss-field ss-span-2">
          <span>{tr('Vietnamese')}</span>
          <textarea rows={2} value={values.vi} maxLength={2000} onChange={set('vi')} lang="vi" />
        </label>
        <label className="ss-field ss-span-2">
          <span>{tr('English')}</span>
          <textarea rows={2} value={values.en} maxLength={2000} onChange={set('en')} lang="en" />
        </label>
        <div className="ss-field ss-span-2">
          <span>{tr('Status')}</span>
          <StatusSwitch row={{ name: values.name || tr('this string'), status: values.status }} onChange={(status) => setValues((current) => ({ ...current, status }))} />
        </div>
      </div>
    </SettingsModal>
  );
}

export default function MultilingualPanel({ onToast = () => {} }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [data, setData] = useState({ items: [], total: 0, summary: { total: 0, active: 0, inactive: 0 } });
  const [loadedKey, setLoadedKey] = useState('');
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(null);
  const [confirm, setConfirm] = useState(null);

  // Text filters apply after a short pause; the status filter applies at once.
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(filters); setPage(1); }, filters.status === query.status ? 300 : 0);
    return () => clearTimeout(timer);
  }, [filters, query.status]);

  const requestKey = JSON.stringify([query, page, pageSize, reloadKey]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    api.admin.getTranslations({ ...query, page, pageSize })
      .then((result) => {
        if (!active) return;
        setData(result);
        setLoadError('');
        if (result.page && result.page !== page) setPage(result.page);
      })
      .catch((error) => { if (active) setLoadError(error.message); })
      .finally(() => { if (active) setLoadedKey(JSON.stringify([query, page, pageSize, reloadKey])); });
    return () => { active = false; };
  }, [query, page, pageSize, reloadKey]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  const update = useCallback(async (row, changes, message) => {
    try {
      const saved = await api.admin.updateTranslation(row.id, changes);
      setData((current) => ({ ...current, items: current.items.map((item) => (item.id === saved.id ? saved : item)) }));
      if (changes.status) reload(); // counts and the status filter may change
      await refreshLiveStrings();
      onToast({ type: 'success', message: message || tr('"$0" saved.', saved.name) });
      return true;
    } catch (error) {
      onToast({ type: 'error', message: error.message });
      return false;
    }
  }, [onToast, reload]);

  const changeStatus = (row, status) => update(row, { status }, status === 'active' ? tr('"$0" is now active.', row.name) : tr('"$0" is now inactive.', row.name));

  function askDelete(row) {
    setConfirm({
      title: tr('Delete "$0"?', row.name),
      message: tr('The interface will show the source text wherever this string is used. This cannot be undone.'),
      onConfirm: async () => {
        setConfirm(null);
        try {
          await api.admin.deleteTranslation(row.id);
          await refreshLiveStrings();
          reload();
          onToast({ type: 'success', message: tr('"$0" deleted.', row.name) });
        } catch (error) {
          onToast({ type: 'error', message: error.message });
        }
      }
    });
  }

  const hasFilters = filters.name || filters.vi || filters.en || filters.status !== 'all';
  const pageCount = Math.max(1, Math.ceil(data.total / pageSize));
  const first = data.total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, data.total);
  const setFilter = (key) => (event) => setFilters((current) => ({ ...current, [key]: event.target.value }));

  return (
    <section className="ss-panel ml-panel" aria-labelledby="ml-title">
      <div className="ss-panel-head">
        <div>
          <h2 id="ml-title">{tr('Multilingual')} <span className="ml-count">({data.total})</span></h2>
          <p>{tr('Interface text in Vietnamese and English. Changes apply immediately for everyone.')}</p>
        </div>
        <div className="ss-head-actions">
          <button type="button" className="ss-button is-primary" onClick={() => setForm({ row: null })}>
            <Icon name="plus" size={15} />{' '}{tr('Create multilingual')}
          </button>
        </div>
      </div>

      <div className="ss-toolbar ml-filters" role="search" aria-label={tr('Filter multilingual strings')}>
        <label className="ml-search">
          <Icon name="search" size={14} />
          <input value={filters.name} onChange={setFilter('name')} placeholder={tr('Search name')} aria-label={tr('Search name')} />
        </label>
        <label className="ml-search">
          <Icon name="search" size={14} />
          <input value={filters.vi} onChange={setFilter('vi')} placeholder={tr('Search Vietnamese')} aria-label={tr('Search Vietnamese')} lang="vi" />
        </label>
        <label className="ml-search">
          <Icon name="search" size={14} />
          <input value={filters.en} onChange={setFilter('en')} placeholder={tr('Search English')} aria-label={tr('Search English')} />
        </label>
        <Select className="ml-select ml-status-filter" value={filters.status} tone={(status) => ({ active: 'green', inactive: 'grey' }[status])} onChange={setFilter('status')} aria-label={tr('Status')}>
          <option value="all">{tr('Status: All')}</option>
          <option value="active">{tr('Active')}</option>
          <option value="inactive">{tr('Inactive')}</option>
        </Select>
        <button type="button" className="ss-icon-button" onClick={() => setFilters(EMPTY_FILTERS)} disabled={!hasFilters} aria-label={tr('Reset filters')} title={tr('Reset filters')}>
          <Icon name="refresh" size={15} />
        </button>
      </div>

      <div className="ss-card">
        <div className="ss-scroll">
          <table className="ss-table ml-table">
            <thead>
              <tr>
                <th className="ml-col-name">{tr('Name')}</th>
                <th>{tr('Default value')}</th>
                <th>{tr('Vietnamese')}</th>
                <th>{tr('English')}</th>
                <th className="ml-col-status">{tr('Status')}</th>
                <th className="ss-actions"><span className="ss-visually-hidden">{tr('Actions')}</span></th>
              </tr>
            </thead>
            <tbody aria-busy={loading}>
              {data.items.map((row) => (
                <tr key={row.id} className={row.status === 'inactive' ? 'is-inactive' : ''}>
                  <td className="ml-col-name"><code title={row.name}>{row.name}</code></td>
                  {EDITABLE.map((column) => (
                    <td key={column.key} className="ml-col-text">
                      <InlineCell row={row} field={column.key} label={column.label} onSave={update} />
                    </td>
                  ))}
                  <td className="ml-col-status"><StatusSwitch row={row} onChange={(status) => changeStatus(row, status)} /></td>
                  <td className="ss-actions">
                    <MenuButton
                      label={tr('Actions for $0', row.name)}
                      icon="moreVertical"
                      items={[
                        { label: tr('Edit'), onSelect: () => setForm({ row }) },
                        row.status === 'active'
                          ? { label: tr('Deactivate'), onSelect: () => changeStatus(row, 'inactive') }
                          : { label: tr('Activate'), onSelect: () => changeStatus(row, 'active') },
                        { label: tr('Delete'), danger: true, onSelect: () => askDelete(row) }
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.items.length && (
            <TableEmptyState
              asRow={false}
              className="ss-empty"
              icon={loading || loadError ? null : 'file'}
              title={loading ? tr('Loading…') : loadError || (hasFilters ? tr('No strings match the filters.') : tr('No multilingual strings yet.'))}
              description={!loading && !loadError && hasFilters ? tr('Try changing the search or filters.') : null}
            />
          )}
        </div>

        <footer className="ml-pagination" aria-label={tr('Pagination')}>
          <span className="ml-range">{tr('$0-$1 of $2', first, last, data.total)}</span>
          <div className="ml-pages">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={tr('Previous page')}>‹</button>
            {pageList(page, pageCount).map((value) => (typeof value === 'string'
              ? <span key={value} className="ml-gap">…</span>
              : <button key={value} type="button" className={value === page ? 'is-current' : ''} aria-current={value === page ? 'page' : undefined} aria-label={tr('Page $0', value)} onClick={() => setPage(value)}>{value}</button>))}
            <button type="button" disabled={page >= pageCount} onClick={() => setPage(page + 1)} aria-label={tr('Next page')}>›</button>
            <Select className="ml-select" size="sm" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} aria-label={tr('Rows per page')}>
              {PAGE_SIZES.map((size) => <option key={size} value={size}>{tr('$0 / Page', size)}</option>)}
            </Select>
          </div>
        </footer>
      </div>

      {form && (
        <TranslationFormModal
          row={form.row}
          onClose={() => setForm(null)}
          onSaved={async (saved, editing) => {
            await refreshLiveStrings();
            reload();
            onToast({ type: 'success', message: editing ? tr('"$0" saved.', saved.name) : tr('"$0" created.', saved.name) });
          }}
        />
      )}
      {confirm && <ConfirmModal title={confirm.title} message={confirm.message} confirmLabel={tr('Delete')} onClose={() => setConfirm(null)} onConfirm={confirm.onConfirm} />}
    </section>
  );
}
