import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../common/Icon';
import PriorityIcon from '../common/PriorityIcon';
import DatePicker from '../common/DatePicker';
import { useAppShell } from '../../context/appShellContext';
import { api } from '../../services/api';
import { canInSpace } from '../../services/projectPermissions';
import './AIAssistant.css';
import { getLanguage, tr } from '../../i18n';
import Select from '../common/Select';

const PRIORITIES = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];
const ISSUE_TYPES = ['Task', 'Bug', 'Story', 'Feature', 'Improvement', 'Epic'];
const QUICK_PROMPTS = [
  { id: 'review', label: 'Đánh giá & rà soát lại Priority', icon: 'flag' },
  { id: 'plan', label: 'Lập kế hoạch thực hiện công việc', icon: 'workflow' },
  { id: 'suggest', label: 'Tạo đề xuất task từ mô tả', icon: 'plus' }
];
const INTENT_LABELS = {
  review: 'Đánh giá & rà soát lại Priority',
  plan: 'Lập kế hoạch thực hiện công việc',
  risks: 'Cảnh báo rủi ro',
  workload: 'Phân bổ công việc theo người',
  mine: 'Việc của tôi',
  help: 'Bạn làm được gì?'
};
/** Quick-action label in the current language (shown as the user's message). */
const intentLabel = (intent) => (INTENT_LABELS[intent] ? tr(INTENT_LABELS[intent]) : '');
// Example questions, translated with tr(): the assistant understands both languages.
const EXAMPLES = ['Việc nào có nguy cơ trễ hạn?', 'Ai đang quá tải?', 'Việc của tôi nên làm gì trước?', 'Bạn làm được gì?'];
const STORE_LIMIT = 40;
const HISTORY_LIMIT = 8;

// ---- per-project conversation memory (this browser only) ----------------------------------
function storeKey(userId, spaceId) {
  return `taskflow.ai.${userId || 'anon'}.${spaceId}`;
}
function loadConversation(userId, spaceId) {
  try {
    const stored = JSON.parse(localStorage.getItem(storeKey(userId, spaceId)) || '[]');
    return Array.isArray(stored) ? stored.map((message) => ({ ...message, restored: true })) : [];
  } catch {
    return [];
  }
}
function saveConversation(userId, spaceId, messages) {
  try {
    const kept = messages.filter((message) => !message.pending).slice(-STORE_LIMIT).map((message) => {
      const copy = { ...message };
      delete copy.restored;
      return copy;
    });
    if (kept.length) localStorage.setItem(storeKey(userId, spaceId), JSON.stringify(kept));
    else localStorage.removeItem(storeKey(userId, spaceId));
  } catch {
    // Storage full or blocked: the conversation simply is not remembered.
  }
}

function timeLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Safe rendering of the assistant's text: paragraphs, "- " and "1. " lists, "### " headings,
 * **bold**, _italic_, `code`, and work item keys of the project as links.
 */
function RichText({ text, keyIndex, onOpenKey }) {
  const blocks = [];
  let list = null;
  String(text || '').split('\n').forEach((line, index) => {
    const bullet = line.match(/^\s*[-•*]\s+(.*)$/);
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered && !bullet);
      if (!list || list.ordered !== ordered) { list = { type: 'list', ordered, items: [], key: `l${index}` }; blocks.push(list); }
      list.items.push(bullet ? bullet[1] : numbered[2]);
      return;
    }
    list = null;
    const heading = line.match(/^\s*#{1,4}\s+(.*)$/);
    if (heading) blocks.push({ type: 'h', text: heading[1], key: `h${index}` });
    else if (line.trim()) blocks.push({ type: 'p', text: line, key: `p${index}` });
  });

  const withKeys = (value, prefix) => value.split(/\b([A-Z][A-Z0-9]{0,9}-\d{1,6})\b/g).map((part, index) => {
    const task = keyIndex.get(part);
    return task
      ? <button type="button" key={`${prefix}-${index}`} className="ai-key" onClick={() => onOpenKey(task)} title={tr('Mở $0: $1', part, task.title || task.summary || '')}>{part}</button>
      : <span key={`${prefix}-${index}`}>{part}</span>;
  });
  const inline = (value) => value.split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\w])_[^_]+_(?![\w]))/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{withKeys(part.slice(2, -2), index)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (/^_[^_]+_$/.test(part)) return <em key={index}>{withKeys(part.slice(1, -1), index)}</em>;
    return <span key={index}>{withKeys(part, index)}</span>;
  });

  return (
    <div className="ai-rich">
      {blocks.map((block) => {
        if (block.type === 'list') {
          const Tag = block.ordered ? 'ol' : 'ul';
          return <Tag key={block.key}>{block.items.map((item, index) => <li key={index}>{inline(item)}</li>)}</Tag>;
        }
        if (block.type === 'h') return <h4 key={block.key}>{inline(block.text)}</h4>;
        return <p key={block.key}>{inline(block.text)}</p>;
      })}
    </div>
  );
}

function PriorityBadge({ value }) {
  return <span className={`ai-priority is-${String(value).toLowerCase()}`}><PriorityIcon priority={value} size={13} />{value}</span>;
}

function KeyButton({ itemKey, keyIndex, onOpenKey }) {
  const task = keyIndex.get(itemKey);
  if (!task) return <strong>{itemKey}</strong>;
  return <button type="button" className="ai-key" onClick={() => onOpenKey(task)} title={tr('Mở $0', itemKey)}>{itemKey}</button>;
}

/** Priority proposals with selection and "Cập nhật Priority ngay". */
function ProposalCard({ proposals, onApply, keyIndex, onOpenKey }) {
  const [selected, setSelected] = useState(() => new Set(proposals.filter((item) => item.canApply && !item.applied).map((item) => item.taskId)));
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const applicable = proposals.filter((item) => item.canApply && !item.applied);
  const toggle = (id) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  async function apply() {
    setBusy(true);
    await onApply(proposals.filter((item) => selected.has(item.taskId)));
    setSelected(new Set());
    setBusy(false);
  }

  return (
    <div className="ai-card" aria-label={tr('Priority proposals')}>
      <div className="ai-card-head">
        <strong><Icon name="flag" size={14} />{' '}{tr('Đề xuất điều chỉnh Priority')}</strong>
        <span>{tr('$0 công việc', proposals.length)}</span>
      </div>
      <div className="ai-proposals">
        {proposals.map((item) => (
          <div key={item.taskId} className={`ai-proposal ${item.applied ? 'is-applied' : ''}`}>
            <div className="ai-proposal-main">
              <input
                type="checkbox"
                checked={selected.has(item.taskId)}
                disabled={!item.canApply || item.applied}
                onChange={() => toggle(item.taskId)}
                aria-label={tr('Apply $0', item.key)}
              />
              <span className="ai-proposal-text">
                <span><KeyButton itemKey={item.key} keyIndex={keyIndex} onOpenKey={onOpenKey} /> <span className="ai-proposal-title">{item.title}</span></span>
                <span className="ai-change">
                  <PriorityBadge value={item.currentPriority} />
                  <span className={`ai-arrow ${item.direction}`} aria-hidden="true">➔</span>
                  <PriorityBadge value={item.newPriority} />
                  {item.applied && <span className="ai-applied"><Icon name="check" size={12} />{' '}{tr('Đã cập nhật')}</span>}
                  {!item.canApply && !item.applied && <span className="ai-locked" title={tr('Bạn không có quyền "Update task"')}><Icon name="lock" size={11} />{' '}{tr('Không có quyền')}</span>}
                </span>
              </span>
            </div>
            <button type="button" className="ai-why" onClick={() => setOpen(open === item.taskId ? null : item.taskId)} aria-expanded={open === item.taskId}>{tr('Lý do')}{' '}<Icon name="chevron" size={11} />
            </button>
            {open === item.taskId && (
              <ul className="ai-reasons">
                {item.reasons.map((reason, index) => <li key={index}><span className={`ai-pillar is-${reason.pillar}`}>{tr(reason.label)}</span>{reason.text}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>
      {applicable.length > 0 && (
        <div className="ai-card-foot">
          <button type="button" className="ai-link" onClick={() => setSelected(selected.size === applicable.length ? new Set() : new Set(applicable.map((item) => item.taskId)))}>
            {selected.size === applicable.length ? tr('Bỏ chọn tất cả') : tr('Chọn tất cả')}
          </button>
          <button type="button" className="ai-button is-primary" disabled={!selected.size || busy} onClick={apply}>
            <Icon name="check" size={14} /> {busy ? tr('Đang cập nhật…') : tr('Cập nhật Priority ngay ($0)', selected.size)}
          </button>
        </div>
      )}
    </div>
  );
}

/** Execution plan as a timeline grouped by phase. */
function PlanCard({ plan, keyIndex, onOpenKey }) {
  const total = plan.reduce((sum, phase) => sum + phase.steps.length, 0);
  return (
    <div className="ai-card" aria-label={tr('Execution plan')}>
      <div className="ai-card-head">
        <strong><Icon name="workflow" size={14} />{' '}{tr('Kế hoạch thực hiện')}</strong>
        <span>{tr('$0 công việc', total)}</span>
      </div>
      <div className="ai-plan">
        {plan.map((phase) => (
          <section key={phase.id} className={`ai-phase is-${phase.id}`}>
            <h5><span className="ai-phase-dot" aria-hidden="true" />{phase.title} <small>{phase.steps.length}</small></h5>
            <ol>
              {phase.steps.map((step) => (
                <li key={step.taskId}>
                  <span className="ai-step-order">{step.order}</span>
                  <span className="ai-step-body">
                    <span className="ai-step-title"><KeyButton itemKey={step.key} keyIndex={keyIndex} onOpenKey={onOpenKey} /> {step.title}</span>
                    <span className="ai-step-meta">
                      <PriorityBadge value={step.priority} />
                      {step.dueDate && <span className="ai-chip"><Icon name="calendar" size={11} /> {step.dueDate}</span>}
                      {step.assignee && <span className="ai-chip"><Icon name="user" size={11} /> {step.assignee}</span>}
                      {step.notes.map((note) => <span key={note} className="ai-chip is-note">{tr(note)}</span>)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}

function RiskCard({ risks, keyIndex, onOpenKey }) {
  const labels = { high: tr('Cao'), medium: tr('Trung bình'), low: tr('Thấp') };
  return (
    <div className="ai-card" aria-label={tr('Risks')}>
      <div className="ai-card-head">
        <strong><Icon name="info" size={14} />{' '}{tr('Rủi ro')}</strong>
        <span>{tr('$0 cảnh báo', risks.length)}</span>
      </div>
      <ul className="ai-risks">
        {risks.slice(0, 20).map((risk, index) => (
          <li key={`${risk.taskId}-${index}`} className={`is-${risk.level}`}>
            <span className="ai-risk-level">{labels[risk.level]}</span>
            <span className="ai-risk-text">
              <KeyButton itemKey={risk.key} keyIndex={keyIndex} onOpenKey={onOpenKey} /> {risk.text.replace(`${risk.key} `, '')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WorkloadCard({ workload }) {
  const max = Math.max(1, ...workload.map((person) => person.open));
  return (
    <div className="ai-card" aria-label={tr('Workload')}>
      <div className="ai-card-head">
        <strong><Icon name="users" size={14} />{' '}{tr('Phân bổ công việc')}</strong>
        <span>{workload.filter((person) => person.assigneeId).length}{' '}{tr('người')}</span>
      </div>
      <ul className="ai-workload">
        {workload.map((person) => (
          <li key={person.assigneeId || 'unassigned'} className={`${person.overloaded ? 'is-overloaded' : ''} ${person.assigneeId ? '' : 'is-unassigned'}`}>
            <span className="ai-person">{person.name}{person.overloaded && <span className="ai-overload">{tr('Quá tải')}</span>}</span>
            <span className="ai-bar" aria-hidden="true">
              <span className="ai-bar-fill" style={{ width: `${(person.open / max) * 100}%` }} />
              <span className="ai-bar-urgent" style={{ width: `${(person.urgent / max) * 100}%` }} />
            </span>
            <span className="ai-person-stats">{tr('$0 việc$1$2', person.open, person.urgent ? tr(' · $0 gấp', person.urgent) : '', person.overdue ? tr(' · $0 quá hạn', person.overdue) : '')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Suggested work item: editable, then "Tạo task vào Project". */
function SuggestionCard({ suggestion, space, onCreate }) {
  const [values, setValues] = useState({
    title: suggestion.title,
    description: suggestion.description,
    issueType: ISSUE_TYPES.includes(suggestion.issueType) ? suggestion.issueType : 'Task',
    priority: suggestion.priority,
    dueDate: suggestion.dueDate || ''
  });
  const [state, setState] = useState({ busy: false, created: suggestion.createdKey ? { key: suggestion.createdKey } : null, error: '' });
  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }));

  async function create() {
    if (!values.title.trim()) { setState({ busy: false, created: null, error: tr('Tiêu đề không được để trống.') }); return; }
    setState({ busy: true, created: null, error: '' });
    const created = await onCreate(values);
    setState(created ? { busy: false, created, error: '' } : { busy: false, created: null, error: tr('Không tạo được công việc (xem thông báo lỗi).') });
  }

  return (
    <div className="ai-card" aria-label={tr('Task suggestion')}>
      <div className="ai-card-head">
        <strong><Icon name="sparkles" size={14} />{' '}{tr('Đề xuất task mới')}</strong>
        <span>{space?.name}</span>
      </div>
      <div className="ai-suggest">
        <label className="ai-field ai-span-2"><span>{tr('Tiêu đề')}</span><input value={values.title} onChange={set('title')} maxLength={200} disabled={Boolean(state.created)} /></label>
        <label className="ai-field"><span>{tr('Loại công việc')}</span>
          <Select block value={values.issueType} onChange={set('issueType')} disabled={Boolean(state.created)}>{ISSUE_TYPES.map((type) => <option key={type}>{type}</option>)}</Select>
        </label>
        <label className="ai-field"><span>{tr('Priority')}</span>
          <Select block value={values.priority} onChange={set('priority')} disabled={Boolean(state.created)}>{PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}</Select>
        </label>
        <div className="ai-field"><span>{tr('Due date')}</span><DatePicker className="ai-date" value={values.dueDate} onChange={(dueDate) => setValues((current) => ({ ...current, dueDate }))} disabled={Boolean(state.created)} ariaLabel={tr('Due date')} /></div>
        <label className="ai-field ai-span-2"><span>{tr('Mô tả')}</span><textarea rows={3} value={values.description} onChange={set('description')} disabled={Boolean(state.created)} /></label>
      </div>
      {suggestion.reasons?.length > 0 && (
        <ul className="ai-reasons is-inline">
          {suggestion.reasons.map((reason, index) => <li key={index}><span className={`ai-pillar is-${reason.pillar}`}>{tr(reason.label)}</span>{reason.text}</li>)}
        </ul>
      )}
      <div className="ai-card-foot">
        {state.error && <span className="ai-error" role="alert">{state.error}</span>}
        {state.created ? (
          <span className="ai-applied"><Icon name="check" size={12} />{' '}{tr('Đã tạo $0', state.created.key)}</span>
        ) : suggestion.canCreate === false ? (
          <span className="ai-locked"><Icon name="lock" size={11} />{' '}{tr('Bạn không có quyền "Create task" trong project này')}</span>
        ) : (
          <button type="button" className="ai-button is-primary" disabled={state.busy} onClick={create}>
            <Icon name="plus" size={14} /> {state.busy ? tr('Đang tạo…') : tr('Tạo task vào Project')}
          </button>
        )}
      </div>
    </div>
  );
}

/** First paragraph only: used when a card already shows the details (rules-engine answers). */
function summaryOf(text) {
  return String(text || '').split('\n').filter((line) => line.trim())[0] || '';
}

/**
 * AI Project Assistant: a side drawer that reads the work items of a project (all of
 * them or the chosen ones) and reviews priorities, plans the work, flags risks, shows the
 * workload and suggests new work items. Actions run only when the user presses their buttons.
 * The conversation of each project is remembered in this browser.
 */
export default function AIAssistant({ initialSpaceId = null, initialTaskIds = [], spaces = [], tasks = [], onClose = () => {} }) {
  const { user, replaceWorkItem, createTask, openTask } = useAppShell();
  const firstSpace = spaces.find((space) => String(space.id) === String(initialSpaceId)) || spaces[0] || null;
  const [spaceId, setSpaceId] = useState(firstSpace?.id || '');
  const [scope, setScope] = useState(initialTaskIds.length ? 'selected' : 'all');
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialTaskIds));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [taskQuery, setTaskQuery] = useState('');
  const [messages, setMessages] = useState(() => (firstSpace ? loadConversation(user?.id, firstSpace.id) : []));
  const [input, setInput] = useState('');
  const [mode, setMode] = useState('chat'); // chat | suggest
  const [busy, setBusy] = useState(false);
  const [wide, setWide] = useState(false);
  const [copied, setCopied] = useState(null);
  const [provider, setProvider] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  const space = spaces.find((item) => String(item.id) === String(spaceId)) || null;
  const projectTasks = useMemo(() => tasks.filter((task) => String(task.spaceId ?? task.projectId) === String(spaceId)), [tasks, spaceId]);
  const keyIndex = useMemo(() => new Map(projectTasks.map((task) => [String(task.key || '').toUpperCase(), task])), [projectTasks]);
  const visibleTasks = projectTasks.filter((task) => !taskQuery.trim() || `${task.key} ${task.title || task.summary}`.toLowerCase().includes(taskQuery.trim().toLowerCase()));
  const selectedInProject = projectTasks.filter((task) => selectedIds.has(String(task.id)));

  useEffect(() => {
    let active = true;
    api.aiStatus().then((status) => { if (active) setProvider(status.provider); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !event.defaultPrevented) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, busy]);

  // Remember the conversation of this project.
  useEffect(() => {
    if (spaceId) saveConversation(user?.id, spaceId, messages);
  }, [messages, spaceId, user]);

  // Stop a running request when the drawer closes.
  useEffect(() => () => abortRef.current?.abort(), []);

  const scopeLabel = scope === 'selected' && selectedInProject.length ? tr('$0 công việc đã chọn', selectedInProject.length) : tr('Toàn bộ Project');

  function push(message) {
    setMessages((current) => [...current, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: new Date().toISOString(), ...message }]);
  }

  function historyFor() {
    return messages.filter((message) => !message.error && message.text).slice(-HISTORY_LIMIT).map((message) => ({ role: message.role, text: message.text }));
  }

  function switchProject(nextId) {
    abortRef.current?.abort();
    setSpaceId(nextId);
    setSelectedIds(new Set());
    setScope('all');
    setMessages(loadConversation(user?.id, nextId));
  }

  function openKey(task) {
    onClose();
    openTask(task);
  }

  async function run(request, label) {
    if (!space || busy) return;
    if (request.kind === 'chat' && scope === 'selected' && !selectedInProject.length) {
      push({ role: 'assistant', text: tr('Hãy chọn ít nhất một công việc, hoặc chuyển sang **Toàn bộ Project**.') });
      return;
    }
    push({ role: 'user', text: label, scopeLabel: request.kind === 'suggest' ? tr('Đề xuất task') : scopeLabel });
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (request.kind === 'suggest') {
        const result = await api.aiSuggestTask({ projectId: space.id, description: request.payload.description, history: historyFor(), language: getLanguage() }, { signal: controller.signal });
        push({ role: 'assistant', text: result.reply, result: { suggestion: result, provider: result.provider, followUps: [{ intent: 'suggest', label: tr('Đề xuất task khác') }, { intent: 'review', label: tr('Đánh giá Priority') }] }, request });
      } else {
        const result = await api.aiChat({
          projectId: space.id,
          selectedTaskIds: scope === 'selected' ? selectedInProject.map((task) => task.id) : [],
          message: request.payload.message || '',
          intent: request.payload.intent || null,
          history: historyFor(),
          language: getLanguage()
        }, { signal: controller.signal });
        if (result.provider) setProvider(result.provider);
        (result.applied?.updated || []).forEach((item) => replaceWorkItem(item));
        push({ role: 'assistant', text: result.reply, result, request });
      }
    } catch (error) {
      if (error.name === 'AbortError') push({ role: 'assistant', text: tr('Đã dừng.'), stopped: true, request });
      else push({ role: 'assistant', text: tr('Không thể xử lý yêu cầu: $0', error.message), error: true, request });
    } finally {
      abortRef.current = null;
      setBusy(false);
      setMode('chat');
    }
  }

  const ask = ({ message = '', intent = null }) => run({ kind: 'chat', payload: { message, intent } }, message || intentLabel(intent));
  const suggest = (description) => run({ kind: 'suggest', payload: { description } }, description);

  function send(event) {
    event?.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput('');
    if (mode === 'suggest') suggest(text);
    else ask({ message: text });
  }

  function quick(intent) {
    if (intent === 'suggest') {
      if (input.trim()) { const text = input.trim(); setInput(''); suggest(text); return; }
      setMode('suggest');
      inputRef.current?.focus();
      return;
    }
    ask({ intent });
  }

  async function copy(message) {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(message.id);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  }

  async function applyProposals(messageId, proposals) {
    try {
      const result = await api.aiApplyPriority(proposals.map((item) => ({ taskId: item.taskId, newPriority: item.newPriority })));
      result.updated.forEach((item) => replaceWorkItem(item));
      const done = new Set(result.updated.map((item) => item.id));
      setMessages((current) => current.map((message) => (message.id === messageId
        ? { ...message, result: { ...message.result, proposals: message.result.proposals.map((item) => (done.has(item.taskId) ? { ...item, applied: true } : item)) } }
        : message)));
      push({
        role: 'assistant',
        text: [
          result.updated.length ? `Đã cập nhật Priority cho **${result.updated.length}** công việc: ${result.updated.map((item) => `${item.key} ➔ ${item.priority}`).join(', ')}.` : tr('Không có Priority nào được cập nhật.'),
          ...result.skipped.map((item) => `- ${item.key || item.taskId}: ${item.reason}`)
        ].join('\n')
      });
    } catch (error) {
      push({ role: 'assistant', text: tr('Không cập nhật được Priority: $0', error.message), error: true });
    }
  }

  async function createFromSuggestion(messageId, values) {
    const created = await createTask({
      spaceId: space.id,
      issueType: values.issueType,
      title: values.title.trim(),
      summary: values.title.trim(),
      description: values.description,
      priority: values.priority,
      dueDate: values.dueDate || null,
      attachments: [],
      links: []
    });
    if (created) {
      setMessages((current) => current.map((message) => (message.id === messageId
        ? { ...message, result: { ...message.result, suggestion: { ...message.result.suggestion, createdKey: created.key } } }
        : message)));
      push({ role: 'assistant', text: tr('Đã tạo $0 $1 trong $2.', created.key, created.title, space.name) });
    }
    return created;
  }

  const canCreateHere = space ? canInSpace(space, 'task.create', null, user) : false;
  const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');

  return (
    <div className="ai-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className={`ai-drawer ${wide ? 'is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={tr('AI Project Assistant')}>
        <header className="ai-head">
          <span className="ai-logo"><Icon name="sparkles" size={18} /></span>
          <div className="ai-head-text">
            <h2>{tr('AI Project Assistant')}</h2>
            <small title={provider?.note || ''}>
              <span className={`ai-engine-dot ${provider?.name === 'rules' ? 'is-rules' : provider ? 'is-llm' : ''}`} aria-hidden="true" />
              {provider ? tr('Engine: $0', provider.label) : tr('Đang kết nối…')}
            </small>
          </div>
          <button type="button" className="ai-icon-button" onClick={() => setWide((value) => !value)} aria-label={wide ? tr('Thu nhỏ') : tr('Mở rộng')} title={wide ? tr('Thu nhỏ') : tr('Mở rộng')}><Icon name={wide ? 'minimize' : 'maximize'} size={15} /></button>
          <button type="button" className="ai-icon-button" onClick={() => { abortRef.current?.abort(); setMessages([]); }} disabled={!messages.length} aria-label={tr('New conversation')} title={tr('Cuộc trò chuyện mới')}><Icon name="refresh" size={15} /></button>
          <button type="button" className="ai-icon-button" onClick={onClose} aria-label={tr('Close AI assistant')} title={tr('Đóng')}><Icon name="close" size={16} /></button>
        </header>

        {!spaces.length ? (
          <div className="ai-empty-state"><Icon name="spaces" size={26} /><strong>{tr('Chưa có project nào')}</strong><span>{tr('Tạo hoặc tham gia một project để dùng trợ lý AI.')}</span></div>
        ) : (
          <>
            <section className="ai-context" aria-label={tr('Phạm vi phân tích')}>
              <label className="ai-field">
                <span>{tr('Project')}</span>
                <Select block value={spaceId} onChange={(event) => switchProject(event.target.value)} aria-label={tr('Project')}>
                  {spaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select>
              </label>
              <div className="ai-scope" role="radiogroup" aria-label={tr('Phạm vi công việc')}>
                <button type="button" role="radio" aria-checked={scope === 'all'} className={scope === 'all' ? 'is-on' : ''} onClick={() => { setScope('all'); setPickerOpen(false); }}>{tr('Toàn bộ Project')}{' '}<span>{projectTasks.length}</span>
                </button>
                <button type="button" role="radio" aria-checked={scope === 'selected'} className={scope === 'selected' ? 'is-on' : ''} onClick={() => { setScope('selected'); setPickerOpen(true); }}>{tr('Chọn công việc')}{' '}<span>{selectedInProject.length}</span>
                </button>
                {scope === 'selected' && (
                  <button type="button" className="ai-link" onClick={() => setPickerOpen((value) => !value)} aria-expanded={pickerOpen}>{pickerOpen ? tr('Thu gọn') : tr('Sửa danh sách')}</button>
                )}
              </div>
              {scope === 'selected' && pickerOpen && (
                <div className="ai-picker">
                  <label className="ai-search"><Icon name="search" size={13} /><input value={taskQuery} onChange={(event) => setTaskQuery(event.target.value)} placeholder={tr('Tìm theo mã hoặc tiêu đề')} aria-label={tr('Tìm công việc')} /></label>
                  <div className="ai-picker-list" role="group" aria-label={tr('Công việc')}>
                    {visibleTasks.length ? visibleTasks.map((task) => (
                      <label key={task.id} className={`ai-picker-item ${selectedIds.has(String(task.id)) ? 'is-on' : ''}`}>
                        <input type="checkbox" checked={selectedIds.has(String(task.id))} onChange={() => setSelectedIds((current) => { const next = new Set(current); const id = String(task.id); if (next.has(id)) next.delete(id); else next.add(id); return next; })} />
                        <strong>{task.key}</strong>
                        <span>{task.title || task.summary}</span>
                        <PriorityIcon priority={task.priority} size={13} />
                      </label>
                    )) : <div className="ai-picker-empty">{projectTasks.length ? tr('Không có công việc phù hợp.') : tr('Project chưa có công việc.')}</div>}
                  </div>
                  <div className="ai-picker-foot">
                    <button type="button" className="ai-link" onClick={() => setSelectedIds((current) => new Set([...current, ...visibleTasks.map((task) => String(task.id))]))}>{tr('Chọn tất cả')}</button>
                    <button type="button" className="ai-link" onClick={() => setSelectedIds(new Set())}>{tr('Bỏ chọn')}</button>
                  </div>
                </div>
              )}
            </section>

            <div className="ai-quick" aria-label={tr('Lệnh nhanh')}>
              {QUICK_PROMPTS.map((prompt) => (
                <button key={prompt.id} type="button" onClick={() => quick(prompt.id)} disabled={busy || (prompt.id === 'suggest' && !canCreateHere)} title={prompt.id === 'suggest' && !canCreateHere ? tr('Bạn không có quyền "Create task" trong project này') : undefined}>
                  <Icon name={prompt.icon} size={14} /> {tr(prompt.label)}
                </button>
              ))}
            </div>

            <div className="ai-messages" ref={listRef} aria-live="polite">
              {!messages.length && (
                <div className="ai-welcome">
                  <strong>{tr('Xin chào$0!', user?.fullName ? ` ${user.fullName}` : '')}</strong>
                  <p>{tr('Tôi đọc công việc của')}{' '}<b>{space?.name}</b>{' '}{tr('($0) để đánh giá Priority theo 3 trụ cột (ảnh hưởng, tính chất, thời gian), lập kế hoạch, cảnh báo rủi ro, xem phân bổ công việc và đề xuất task mới.', scopeLabel.toLowerCase())}</p>
                  <p>{tr('Bạn có thể hỏi bằng tiếng Việt có dấu hoặc không dấu, hoặc nhắc mã công việc (ví dụ')}{' '}<code>{projectTasks[0]?.key || 'ABC-1'}</code>{tr('). Thử:')}</p>
                  <div className="ai-examples">
                    {EXAMPLES.map((example) => <button key={example} type="button" onClick={() => ask({ message: tr(example) })} disabled={busy}>{tr(example)}</button>)}
                  </div>
                </div>
              )}
              {messages.length > 0 && messages[0].restored && (
                <div className="ai-divider"><span>{tr('Cuộc trò chuyện trước')}</span></div>
              )}
              {messages.map((message) => {
                const result = message.result || {};
                const hasCard = (result.plan?.length || (result.intent === 'risks' && result.risks?.length) || result.workload?.length || result.proposals?.length) > 0;
                const compact = hasCard && result.provider?.name === 'rules' && !result.applied && result.intent !== 'task';
                return (
                  <div key={message.id} className={`ai-message is-${message.role} ${message.error ? 'is-error' : ''} ${message.stopped ? 'is-stopped' : ''}`}>
                    {message.role === 'user' ? (
                      <>
                        <div className="ai-bubble">{message.text}</div>
                        <small className="ai-meta">{[message.scopeLabel, timeLabel(message.at)].filter(Boolean).join(' · ')}</small>
                      </>
                    ) : (
                      <>
                        <div className="ai-bubble"><RichText text={compact ? summaryOf(message.text) : message.text} keyIndex={keyIndex} onOpenKey={openKey} /></div>
                        {result.provider?.note && <small className="ai-meta">{tr('$0 — đã dùng bộ quy tắc.', tr(result.provider.note))}</small>}
                        {result.proposals?.length > 0 && <ProposalCard proposals={result.proposals} onApply={(selected) => applyProposals(message.id, selected)} keyIndex={keyIndex} onOpenKey={openKey} />}
                        {result.plan?.length > 0 && <PlanCard plan={result.plan} keyIndex={keyIndex} onOpenKey={openKey} />}
                        {result.workload?.length > 0 && <WorkloadCard workload={result.workload} />}
                        {result.risks?.length > 0 && result.intent === 'risks' && <RiskCard risks={result.risks} keyIndex={keyIndex} onOpenKey={openKey} />}
                        {result.suggestion && <SuggestionCard suggestion={result.suggestion} space={space} onCreate={(values) => createFromSuggestion(message.id, values)} />}
                        <div className="ai-actions">
                          <small className="ai-meta">{timeLabel(message.at)}</small>
                          <button type="button" onClick={() => copy(message)} aria-label={tr('Sao chép câu trả lời')} title={tr('Sao chép')}><Icon name={copied === message.id ? 'check' : 'copy'} size={12} /></button>
                          {message.request && <button type="button" onClick={() => run(message.request, message.request.kind === 'suggest' ? message.request.payload.description : (message.request.payload.message || intentLabel(message.request.payload.intent)))} disabled={busy} aria-label={tr('Thử lại')} title={tr('Thử lại')}><Icon name="refresh" size={12} /></button>}
                        </div>
                        {message === lastAssistant && !busy && result.followUps?.length > 0 && (
                          <div className="ai-followups" aria-label={tr('Gợi ý tiếp theo')}>
                            {result.followUps.map((item) => (
                              <button key={item.intent} type="button" onClick={() => quick(item.intent)} disabled={item.intent === 'suggest' && !canCreateHere}>{tr(item.label)}</button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
              {busy && (
                <div className="ai-message is-assistant">
                  <div className="ai-bubble ai-typing" aria-label={tr('Đang phân tích')}><span /><span /><span /></div>
                </div>
              )}
            </div>

            <form className="ai-composer" onSubmit={send}>
              {mode === 'suggest' && (
                <div className="ai-mode">
                  <Icon name="sparkles" size={13} />{' '}{tr('Mô tả công việc cần tạo, tôi sẽ đề xuất tiêu đề, loại và Priority.')}<button type="button" className="ai-link" onClick={() => setMode('chat')}>{tr('Hủy')}</button>
                </div>
              )}
              <div className="ai-input-row">
                <textarea
                  ref={inputRef}
                  rows={Math.min(6, Math.max(2, input.split('\n').length))}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) send(event); }}
                  placeholder={mode === 'suggest' ? tr('VD: Lỗi không đăng nhập được bằng Google trên production, cần xong trước ngày mai') : tr('Hỏi về project, ví dụ: ai đang quá tải? / phân tích $0', projectTasks[0]?.key || 'ABC-1')}
                  aria-label={mode === 'suggest' ? tr('Mô tả công việc') : tr('Tin nhắn cho trợ lý AI')}
                  disabled={!space}
                />
                {busy ? (
                  <button type="button" className="ai-send is-stop" onClick={() => abortRef.current?.abort()} aria-label={tr('Dừng')} title={tr('Dừng')}><span className="ai-stop-icon" /></button>
                ) : (
                  <button type="submit" className="ai-send" disabled={!input.trim()} aria-label={tr('Gửi')}><Icon name="arrowLeft" size={16} /></button>
                )}
              </div>
              <small className="ai-hint">{tr('Enter để gửi · Shift+Enter xuống dòng · Bấm vào mã công việc để mở')}</small>
            </form>
          </>
        )}
      </aside>
    </div>
  );
}
