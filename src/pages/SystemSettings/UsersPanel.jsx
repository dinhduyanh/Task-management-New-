import { useEffect, useMemo, useState } from 'react';
import Icon from '../../components/common/Icon';
import UserAvatar from '../../components/common/UserAvatar';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import { PASSWORD_RULES, isStrongPassword } from '../../services/userProfileService';
import MenuButton from '../SpaceBacklog/MenuButton';
import SettingsModal from './SettingsModal';
import { tr } from '../../i18n';
import Select from '../../components/common/Select';
import TableEmptyState from '../../components/common/TableEmptyState';

const PASSWORD_NOTE = 'At least 6 characters and include uppercase letters, lowercase letters, numbers, and at least one special character.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,40}$/;

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (number) => String(number).padStart(2, '0');
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

function PasswordInput({ id, value, onChange, label }) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="ss-password">
      <input id={id} type={visible ? 'text' : 'password'} autoComplete="new-password" value={value} onChange={(event) => onChange(event.target.value)} />
      <button type="button" onClick={() => setVisible((current) => !current)} aria-label={visible ? tr('Hide $0', label) : tr('Show $0', label)} aria-pressed={visible}>
        <Icon name={visible ? 'eyeOff' : 'eye'} size={16} />
      </button>
    </span>
  );
}

function RoleChoice({ value, onChange, disabled = false, disabledReason = '' }) {
  return (
    <div className="ss-role-choice" role="radiogroup" aria-label={tr('System role')} title={disabled ? disabledReason : undefined}>
      {[['user', 'User', tr('Sees only the projects they create or are added to.')], ['admin', 'Admin', 'Sees and edits every project; manages system settings.']].map(([role, label, hint]) => (
        <label key={role} className={`${value === role ? 'active' : ''} ${disabled ? 'is-disabled' : ''}`}>
          <input type="radio" name="system-role" value={role} checked={value === role} disabled={disabled} onChange={() => onChange(role)} />
          <span><strong>{tr(label)}</strong><small>{tr(hint)}</small></span>
        </label>
      ))}
    </div>
  );
}

function UserFormModal({ user = null, isSelf = false, onClose, onSaved }) {
  const editing = Boolean(user);
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState(user?.role || 'user');
  const [isActive, setIsActive] = useState(user ? user.isActive : true);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const errors = {
    fullName: !fullName.trim() ? tr('Full name is required.') : '',
    username: !editing && !USERNAME_RE.test(username.trim()) ? tr('Use 3-40 letters, numbers, ".", "_" or "-".') : '',
    email: !EMAIL_RE.test(email.trim()) ? tr('Enter a valid email address.') : '',
    password: !editing && !isStrongPassword(password) ? tr('The password does not meet the requirements.') : '',
    confirm: !editing && confirm !== password ? tr('Passwords do not match.') : ''
  };
  const invalid = Object.values(errors).some(Boolean);

  async function save() {
    setTouched(true);
    if (invalid) return;
    setSaving(true);
    setError('');
    try {
      const saved = editing
        ? await api.admin.updateUser(user.id, { fullName: fullName.trim(), email: email.trim(), ...(isSelf ? {} : { role, isActive }) })
        : await api.admin.createUser({ fullName: fullName.trim(), username: username.trim(), email: email.trim(), password, role });
      onSaved(saved, editing);
      onClose();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  const field = (key) => touched && errors[key] ? <small className="ss-field-error">{errors[key]}</small> : null;
  return (
    <SettingsModal
      title={editing ? tr('Edit $0', user.fullName || user.username) : tr('Add user')}
      onClose={onClose}
      onSubmit={save}
      footer={<>
        {error && <span className="ss-form-error" role="alert">{error}</span>}
        <button type="button" className="ss-button" onClick={onClose}>{tr('Cancel')}</button>
        <button type="submit" className="ss-button is-primary" disabled={saving}>{saving ? tr('Saving…') : editing ? tr('Save changes') : tr('Create user')}</button>
      </>}
    >
      <div className="ss-form-grid">
        <label className="ss-field ss-span-2">
          <span>{tr('Full name')}{' '}<b>*</b></span>
          <input value={fullName} maxLength={120} autoFocus onChange={(event) => setFullName(event.target.value)} aria-invalid={touched && Boolean(errors.fullName)} />
          {field('fullName')}
        </label>
        <label className="ss-field">
          <span>{tr('Username')}{' '}{!editing && <b>*</b>}</span>
          <input value={username} maxLength={40} readOnly={editing} onChange={(event) => setUsername(event.target.value)} aria-invalid={touched && Boolean(errors.username)} autoComplete="off" />
          {editing ? <small className="ss-hint">{tr('Usernames cannot be changed.')}</small> : field('username')}
        </label>
        <label className="ss-field">
          <span>{tr('Email')}{' '}<b>*</b></span>
          <input type="email" value={email} maxLength={160} onChange={(event) => setEmail(event.target.value)} aria-invalid={touched && Boolean(errors.email)} autoComplete="off" />
          {field('email')}
        </label>
        {!editing && (
          <>
            <label className="ss-field">
              <span>{tr('Password')}{' '}<b>*</b></span>
              <PasswordInput id="ss-new-password" value={password} onChange={setPassword} label="password" />
              {field('password')}
            </label>
            <label className="ss-field">
              <span>{tr('Confirm password')}{' '}<b>*</b></span>
              <PasswordInput id="ss-confirm-password" value={confirm} onChange={setConfirm} label={tr('password confirmation')} />
              {field('confirm')}
            </label>
            <div className="ss-span-2 ss-password-rules">
              <small>{tr(PASSWORD_NOTE)}</small>
              {password && (
                <ul>
                  {PASSWORD_RULES.map((rule) => <li key={rule.id} className={rule.test(password) ? 'met' : ''}><Icon name={rule.test(password) ? 'check' : 'close'} size={12} />{tr(rule.label)}</li>)}
                </ul>
              )}
            </div>
          </>
        )}
        <div className="ss-field ss-span-2">
          <span>{tr('System role')}</span>
          <RoleChoice value={role} onChange={setRole} disabled={isSelf} disabledReason={tr('You cannot change your own role.')} />
          {isSelf && <small className="ss-hint">{tr('You cannot change your own role or deactivate your own account.')}</small>}
        </div>
        {editing && !isSelf && (
          <label className="ss-check ss-span-2">
            <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
            <span><strong>{tr('Account is active')}</strong><small>{tr('Inactive accounts cannot sign in and are signed out immediately.')}</small></span>
          </label>
        )}
      </div>
    </SettingsModal>
  );
}

function ResetPasswordModal({ user, onClose, onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!isStrongPassword(password)) return setError(tr('The password does not meet the requirements.'));
    if (password !== confirm) return setError(tr('Passwords do not match.'));
    setSaving(true);
    try {
      await api.admin.resetPassword(user.id, password);
      onDone();
      onClose();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsModal
      title={tr('Reset password for $0', user.fullName || user.username)}
      onClose={onClose}
      onSubmit={save}
      footer={<>
        {error && <span className="ss-form-error" role="alert">{error}</span>}
        <button type="button" className="ss-button" onClick={onClose}>{tr('Cancel')}</button>
        <button type="submit" className="ss-button is-primary" disabled={saving}>{saving ? tr('Saving…') : tr('Set password')}</button>
      </>}
    >
      <div className="ss-form-grid">
        <label className="ss-field"><span>{tr('New password')}</span><PasswordInput id="ss-reset-password" value={password} onChange={setPassword} label={tr('new password')} /></label>
        <label className="ss-field"><span>{tr('Confirm password')}</span><PasswordInput id="ss-reset-confirm" value={confirm} onChange={setConfirm} label={tr('password confirmation')} /></label>
        <small className="ss-hint ss-span-2">{tr('$0 The user is signed out of all sessions.', PASSWORD_NOTE)}</small>
      </div>
    </SettingsModal>
  );
}

export default function UsersPanel({ onToast }) {
  const { user: currentUser } = useAppShell();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [form, setForm] = useState(null); // { user } (null user = add)
  const [resetFor, setResetFor] = useState(null);

  useEffect(() => {
    let active = true;
    api.admin.getUsers()
      .then((rows) => { if (active) { setUsers(rows); setError(''); } })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [reloadKey]);

  const list = useMemo(() => users || [], [users]);
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return list.filter((user) => {
      if (text && ![user.fullName, user.username, user.email].some((value) => String(value || '').toLowerCase().includes(text))) return false;
      if (roleFilter !== 'all' && user.role !== roleFilter) return false;
      if (statusFilter === 'active' && !user.isActive) return false;
      if (statusFilter === 'inactive' && user.isActive) return false;
      return true;
    });
  }, [list, search, roleFilter, statusFilter]);
  const adminCount = list.filter((user) => user.role === 'admin' && user.isActive).length;

  function replace(saved) {
    setUsers((current) => {
      const exists = (current || []).some((user) => user.id === saved.id);
      return exists ? current.map((user) => (user.id === saved.id ? saved : user)) : [...(current || []), saved];
    });
  }

  async function quickUpdate(user, changes, message) {
    try {
      replace(await api.admin.updateUser(user.id, changes));
      onToast({ type: 'success', message });
    } catch (updateError) {
      onToast({ type: 'error', message: updateError.message });
    }
  }

  return (
    <>
      <div className="ss-panel-head">
        <div>
          <h2>{tr('User Management')}</h2>
          <p>{tr('$0 account$1 · $2 active admin$3. Admins see every project; users only see projects they create or are added to.', list.length, list.length === 1 ? '' : 's', adminCount, adminCount === 1 ? '' : 's')}</p>
        </div>
        <button type="button" className="ss-button is-primary" onClick={() => setForm({ user: null })}><Icon name="plus" size={15} />{' '}{tr('Add user')}</button>
      </div>

      <div className="ss-toolbar">
        <div className="slv-search">
          <Icon name="search" size={15} />
          <input placeholder={tr('Search name, username or email')} value={search} onChange={(event) => setSearch(event.target.value)} aria-label={tr('Search users')} />
        </div>
        <label className="ss-select"><span>{tr('Role')}</span>
          <Select variant="inline" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
            <option value="all">{tr('All')}</option><option value="admin">{tr('Admin')}</option><option value="user">{tr('User')}</option>
          </Select>
        </label>
        <label className="ss-select"><span>{tr('Status')}</span>
          <Select variant="inline" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">{tr('All')}</option><option value="active">{tr('Active')}</option><option value="inactive">{tr('Inactive')}</option>
          </Select>
        </label>
      </div>

      <div className="ss-card">
        <div className="ss-scroll">
          <table className="ss-table">
            <thead>
              <tr><th>{tr('User')}</th><th>{tr('Email')}</th><th>{tr('System role')}</th><th>{tr('Status')}</th><th className="ss-num">{tr('Projects')}</th><th>{tr('Created')}</th><th className="ss-actions"><span className="ss-visually-hidden">{tr('Actions')}</span></th></tr>
            </thead>
            <tbody>
              {shown.map((user) => {
                const isSelf = user.id === currentUser?.id;
                return (
                  <tr key={user.id} className={user.isActive ? '' : 'is-inactive'}>
                    <td>
                      <span className="ss-user">
                        <UserAvatar user={user} size={30} />
                        <span><strong>{user.fullName}{isSelf && <em>{' '}{tr('(you)')}</em>}</strong><small>@{user.username}</small></span>
                      </span>
                    </td>
                    <td className="ss-email">{user.email}</td>
                    <td>
                      <Select
                        className={`ss-role-select is-${user.role}`}
                        variant="pill"
                        tone={(role) => (role === 'admin' ? 'purple' : 'blue')}
                        value={user.role}
                        disabled={isSelf}
                        title={isSelf ? tr('You cannot change your own role.') : undefined}
                        aria-label={tr('System role of $0', user.fullName)}
                        onChange={(event) => quickUpdate(user, { role: event.target.value }, `${user.fullName} is now ${event.target.value === 'admin' ? 'an admin' : 'a user'}.`)}
                      >
                        <option value="user">{tr('User')}</option>
                        <option value="admin">{tr('Admin')}</option>
                      </Select>
                    </td>
                    <td><span className={`ss-status ${user.isActive ? 'is-active' : 'is-inactive'}`}>{user.isActive ? tr('Active') : tr('Inactive')}</span></td>
                    <td className="ss-num">{user.projectCount}</td>
                    <td className="ss-date">{formatDate(user.createdAt)}</td>
                    <td className="ss-actions">
                      <MenuButton
                        label={tr('Actions for $0', user.fullName)}
                        icon="moreVertical"
                        items={[
                          { label: tr('Edit user'), onSelect: () => setForm({ user }) },
                          { label: tr('Reset password'), onSelect: () => setResetFor(user) },
                          isSelf ? null : user.isActive
                            ? { label: tr('Deactivate'), danger: true, onSelect: () => quickUpdate(user, { isActive: false }, `${user.fullName} was deactivated and signed out.`) }
                            : { label: tr('Activate'), onSelect: () => quickUpdate(user, { isActive: true }, `${user.fullName} can sign in again.`) }
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
              {users !== null && !shown.length && <TableEmptyState colSpan={7} className="ss-empty" icon="users" title={tr('No users match your filters.')} description={tr('Try changing the search or filters.')} />}
              {users === null && (
                <TableEmptyState colSpan={7} className="ss-empty" compact>{error ? <span>{error} <button type="button" className="ss-link" onClick={() => setReloadKey((value) => value + 1)}>{tr('Retry')}</button></span> : tr('Loading users…')}</TableEmptyState>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <UserFormModal
          user={form.user}
          isSelf={form.user?.id === currentUser?.id}
          onClose={() => setForm(null)}
          onSaved={(saved, editing) => { replace(saved); onToast({ type: 'success', message: editing ? tr('$0 updated.', saved.fullName) : tr('$0 created.', saved.fullName) }); }}
        />
      )}
      {resetFor && (
        <ResetPasswordModal
          user={resetFor}
          onClose={() => setResetFor(null)}
          onDone={() => onToast({ type: 'success', message: tr('Password reset for $0.', resetFor.fullName) })}
        />
      )}
    </>
  );
}
