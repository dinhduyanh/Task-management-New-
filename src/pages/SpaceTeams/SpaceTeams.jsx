import { useEffect, useMemo, useState } from 'react';
import Header from '../../components/layout/Header';
import Sidebar from '../../components/layout/Sidebar';
import Icon from '../../components/common/Icon';
import Toast from '../../components/common/Toast';
import UserAvatar from '../../components/common/UserAvatar';
import Pagination from '../../components/common/Pagination';
import { api } from '../../services/api';
import ProjectHeader from '../SpacesList/ProjectHeader';
import { MultiFilter } from '../SpacesList/IssueFilters';
import MenuButton from '../SpaceBacklog/MenuButton';
import { ConfirmModal } from '../SpaceBacklog/SprintModals';
import TeamFormModal from './TeamFormModal';
import { useProjectPermissions } from '../../services/projectPermissions';
import './SpaceTeams.css';
import { tr } from '../../i18n';
import Select from '../../components/common/Select';
import TableEmptyState from '../../components/common/TableEmptyState';

const PAGE_SIZES = [10, 20, 50];
const STATUS_LABELS = { active: 'Active', inactive: 'Inactive' };

function formatDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '—';
  const pad = (number) => String(number).padStart(2, '0');
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

const personName = (person) => person?.fullName || person?.name || person?.username || '';
const uniqueSorted = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));

function Person({ person }) {
  if (!person) return <span className="tt-muted">—</span>;
  return (
    <span className="tt-person">
      <UserAvatar user={{ fullName: personName(person), avatarUrl: person.avatarUrl }} size={22} />
      <span>{personName(person)}</span>
    </span>
  );
}

export default function SpaceTeams({
  space = {},
  tasks = [],
  spaces = [],
  onNavigate = () => {},
  onCreateSpace = () => {},
  onOpenSpaceSettings = () => {},
  onDeleteSpace = () => {},
  onRefreshData = () => {},
  onGlobalCreate = () => {},
  onOpenTask = () => {}
}) {
  const [teams, setTeams] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [users, setUsers] = useState([]);
  const [usersError, setUsersError] = useState('');
  const [search, setSearch] = useState('');
  const [statuses, setStatuses] = useState([]);
  const [leads, setLeads] = useState([]);
  const [creators, setCreators] = useState([]);
  const [memberFilter, setMemberFilter] = useState([]);
  const [units, setUnits] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [form, setForm] = useState(null); // { team } (team null = create)
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState(null);
  const mayManageTeams = useProjectPermissions(space).can('team');

  // Teams belong to this project only; App remounts the page per Space (key={space.id}).
  useEffect(() => {
    if (!space.id) return undefined;
    let active = true;
    api.getTeams(space.id)
      .then((rows) => { if (active) { setTeams(rows); setLoadError(''); } })
      .catch((error) => { if (active) setLoadError(error.message || tr('Unable to load teams.')); });
    return () => { active = false; };
  }, [space.id, reloadKey]);

  useEffect(() => {
    let active = true;
    api.getUsers()
      .then((rows) => { if (active) setUsers(rows); })
      .catch((error) => { if (active) setUsersError(error.status === 401 ? tr('Sign in again to load the user directory.') : error.message); });
    return () => { active = false; };
  }, []);

  const list = useMemo(() => teams || [], [teams]);
  const options = useMemo(() => ({
    leads: uniqueSorted(list.map((team) => personName(team.lead))),
    creators: uniqueSorted(list.map((team) => personName(team.creator))),
    members: uniqueSorted(list.flatMap((team) => team.members.map(personName))),
    units: uniqueSorted(list.map((team) => team.unit))
  }), [list]);

  const filtered = useMemo(() => {
    const text = search.trim().toLowerCase();
    return list.filter((team) => {
      if (text && ![team.code, team.name, team.description].some((value) => String(value || '').toLowerCase().includes(text))) return false;
      if (statuses.length && !statuses.includes(STATUS_LABELS[team.status])) return false;
      if (leads.length && !leads.includes(personName(team.lead))) return false;
      if (creators.length && !creators.includes(personName(team.creator))) return false;
      if (memberFilter.length && !team.members.some((member) => memberFilter.includes(personName(member)))) return false;
      if (units.length && !units.includes(team.unit)) return false;
      return true;
    });
  }, [list, search, statuses, leads, creators, memberFilter, units]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasFilters = Boolean(search || statuses.length || leads.length || creators.length || memberFilter.length || units.length);
  const selectedOnPage = pageRows.filter((team) => selectedIds.has(team.id));
  const allOnPageSelected = pageRows.length > 0 && selectedOnPage.length === pageRows.length;
  const selectedTeams = list.filter((team) => selectedIds.has(team.id));

  // Any filter change goes back to page 1.
  function filterSetter(setter) {
    return (value) => { setter(value); setPage(1); };
  }

  function clearFilters() {
    setSearch(''); setStatuses([]); setLeads([]); setCreators([]); setMemberFilter([]); setUnits([]); setPage(1);
  }

  function replaceTeam(saved) {
    setTeams((current) => {
      const exists = (current || []).some((team) => team.id === saved.id);
      return exists ? current.map((team) => team.id === saved.id ? saved : team) : [saved, ...(current || [])];
    });
  }

  async function saveTeam(values) {
    try {
      const saved = form.team ? await api.updateTeam(form.team.id, values) : await api.createTeam(space.id, values);
      replaceTeam(saved);
      onRefreshData(); // so work item forms see the new/renamed team
      setToast({ type: 'success', message: form.team ? tr('Team $0 updated.', saved.code) : tr('Team $0 created.', saved.code) });
      return '';
    } catch (error) {
      return error.message;
    }
  }

  async function setStatus(team, status) {
    try {
      replaceTeam(await api.updateTeam(team.id, { status }));
      onRefreshData();
      setToast({ type: 'success', message: tr('Team $0 is now $1.', team.code, STATUS_LABELS[status].toLowerCase()) });
    } catch (error) {
      setToast({ type: 'error', message: error.message });
    }
  }

  function confirmDelete(targets) {
    const label = targets.length === 1 ? `team ${targets[0].code || targets[0].name}` : `${targets.length} teams`;
    const issues = targets.reduce((sum, team) => sum + team.issueCount, 0);
    setConfirm({
      title: `Delete ${label}?`,
      message: tr('$0$1 will be deleted.$2', label[0].toUpperCase(), label.slice(1), issues ? ` ${issues} work item${issues === 1 ? '' : 's'} will no longer have a team; the work items are kept.` : ''),
      onConfirm: async () => {
        const failures = [];
        for (const team of targets) {
          try { await api.deleteTeam(team.id); } catch (error) { failures.push(error.message); }
        }
        setSelectedIds(new Set());
        setReloadKey((value) => value + 1);
        onRefreshData();
        setToast(failures.length
          ? { type: 'error', message: failures[0] }
          : { type: 'success', message: tr('$0$1 deleted.', label[0].toUpperCase(), label.slice(1)) });
      }
    });
  }

  function toggleSelected(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="app-shell spaces-list-shell">
      <Header spaces={spaces} tasks={tasks} onGlobalCreate={onGlobalCreate} onOpenTask={onOpenTask} />
      <Sidebar activeSection="Spaces" activeSpaceId={space.id} spaces={spaces} onCreateSpace={onCreateSpace} onNavigate={onNavigate} onOpenSpaceSettings={onOpenSpaceSettings} onDeleteSpace={onDeleteSpace} />

      <main className="spaces-list-main tt-main">
        <ProjectHeader space={space} title={tr('$0 teams', space.code || space.name || 'Space')} activeTab="Teams" onNavigate={onNavigate} />

        <section className="slv-toolbar tt-toolbar" aria-label={tr('Team filters')}>
          <div className="slv-search">
            <Icon name="search" size={15} />
            <input placeholder={tr('Search team')} value={search} onChange={(event) => filterSetter(setSearch)(event.target.value)} aria-label={tr('Search teams by code, name or description')} />
          </div>
          <MultiFilter label={tr('Status')} options={Object.values(STATUS_LABELS)} selected={statuses} onChange={filterSetter(setStatuses)} />
          <MultiFilter label={tr('Team lead')} options={options.leads} selected={leads} onChange={filterSetter(setLeads)} width={220} />
          <MultiFilter label={tr('Creator')} options={options.creators} selected={creators} onChange={filterSetter(setCreators)} width={220} />
          <MultiFilter label={tr('Member')} options={options.members} selected={memberFilter} onChange={filterSetter(setMemberFilter)} width={220} />
          <MultiFilter label={tr('Unit')} options={options.units} selected={units} onChange={filterSetter(setUnits)} width={220} />
          {hasFilters && (
            <button type="button" className="it-clear-filters" onClick={clearFilters}><Icon name="close" size={13} />{' '}{tr('Clear filters')}</button>
          )}
          {mayManageTeams && (
            <button type="button" className="tt-create" onClick={() => setForm({ team: null })}>
              <Icon name="plus" size={15} />{' '}{tr('Create Team')}</button>
          )}
        </section>

        {selectedTeams.length > 0 && (
          <div className="tt-bulk" role="region" aria-label={tr('Selected teams')}>
            <strong>{tr('$0 selected', selectedTeams.length)}</strong>
            {mayManageTeams && <button type="button" className="danger" onClick={() => confirmDelete(selectedTeams)}><Icon name="trash" size={14} />{' '}{tr('Delete')}</button>}
            <button type="button" onClick={() => setSelectedIds(new Set())}>{tr('Clear selection')}</button>
          </div>
        )}

        <section className="tt-card">
          <div className="tt-scroll">
            <table className="tt-table">
              <thead>
                <tr>
                  <th className="tt-check">
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      disabled={!pageRows.length}
                      onChange={() => setSelectedIds((current) => {
                        const next = new Set(current);
                        pageRows.forEach((team) => (allOnPageSelected ? next.delete(team.id) : next.add(team.id)));
                        return next;
                      })}
                      aria-label={tr('Select all teams on this page')}
                    />
                  </th>
                  <th>{tr('[Code] Name')}</th>
                  <th>{tr('Team lead')}</th>
                  <th className="tt-num">{tr('Members')}</th>
                  <th className="tt-num">{tr('Issues')}</th>
                  <th>{tr('Status')}</th>
                  <th>{tr('Creator')}</th>
                  <th>{tr('Create date')}</th>
                  <th className="tt-actions"><span className="tt-visually-hidden">{tr('Actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((team) => (
                  <tr key={team.id} className={selectedIds.has(team.id) ? 'is-selected' : ''}>
                    <td className="tt-check">
                      <input type="checkbox" checked={selectedIds.has(team.id)} onChange={() => toggleSelected(team.id)} aria-label={tr('Select team $0', team.code || team.name)} />
                    </td>
                    <td>
                      <button type="button" className="tt-name" onClick={() => setForm({ team })} disabled={!mayManageTeams}>
                        <strong>{team.code ? `[${team.code}] ` : ''}{team.name}</strong>
                        {(team.unit || team.description) && <small>{[team.unit, team.description].filter(Boolean).join(' · ')}</small>}
                      </button>
                    </td>
                    <td><Person person={team.lead} /></td>
                    <td className="tt-num" title={team.members.map(personName).join(', ')}>{team.memberCount}</td>
                    <td className="tt-num">
                      <span className="tt-issues" title={tr('$0 work item$1 assigned to this team', team.issueCount, team.issueCount === 1 ? '' : 's')}>
                        <Icon name="tasks" size={14} /> {team.issueCount}
                      </span>
                    </td>
                    <td>
                      <Select
                        className={`tt-status is-${team.status}`}
                        variant="pill"
                        tone={(status) => (status === 'active' ? 'green' : 'grey')}
                        value={team.status}
                        onChange={(event) => setStatus(team, event.target.value)}
                        aria-label={tr('Status of team $0', team.code || team.name)}
                      >
                        <option value="active">{tr('Active')}</option>
                        <option value="inactive">{tr('Inactive')}</option>
                      </Select>
                    </td>
                    <td><Person person={team.creator} /></td>
                    <td className="tt-date">{formatDate(team.createdAt)}</td>
                    <td className="tt-actions">
                      {mayManageTeams && <MenuButton
                        label={tr('Actions for team $0', team.code || team.name)}
                        icon="moreVertical"
                        items={[
                          { label: tr('Edit team'), onSelect: () => setForm({ team }) },
                          team.status === 'active'
                            ? { label: tr('Deactivate'), onSelect: () => setStatus(team, 'inactive') }
                            : { label: tr('Activate'), onSelect: () => setStatus(team, 'active') },
                          { label: tr('Delete'), danger: true, onSelect: () => confirmDelete([team]) }
                        ]}
                      />}
                    </td>
                  </tr>
                ))}
                {teams !== null && !pageRows.length && (
                  <TableEmptyState
                    colSpan={9}
                    className="tt-empty"
                    icon="users"
                    title={list.length ? tr('No teams match your filters') : tr('No teams in this project yet')}
                    description={list.length ? tr('Try changing the search or filters.') : tr('Teams created here are only available in this project.')}
                  />
                )}
                {teams === null && (
                  <TableEmptyState colSpan={9} className="tt-empty" compact>{loadError ? <span>{loadError} <button type="button" className="tt-link" onClick={() => setReloadKey((value) => value + 1)}>{tr('Retry')}</button></span> : tr('Loading teams…')}</TableEmptyState>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filtered.length}
            pageSizes={PAGE_SIZES}
            label={tr('Teams')}
            onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />
        </section>
      </main>

      <Toast toast={toast} onClose={() => setToast(null)} />

      {form && (
        <TeamFormModal
          team={form.team}
          users={users}
          usersError={usersError}
          unitOptions={options.units}
          onClose={() => setForm(null)}
          onSubmit={saveTeam}
        />
      )}

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          message={confirm.message}
          onClose={() => setConfirm(null)}
          onConfirm={() => { confirm.onConfirm(); setConfirm(null); }}
        />
      )}
    </div>
  );
}
