// The AI assistant answers in the language chosen under Language ('vi' or 'en').
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTask, normalizeLang } from '../src/ai/priorityEngine.js';
import { detectIntent, followUpsFor, mentionsMine, planFrom, risksFrom, suggestTask, wantsApply, workloadFrom, evaluateItems } from '../src/ai/assistant.js';
import { systemPrompt } from '../src/ai/llm.js';

const now = new Date('2026-06-10T09:00:00').getTime();
const VI_ONLY = /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđĐ]/;
const items = [
  { id: 'a', key: 'P-1', title: 'Website crashes at checkout on production', issueType: 'Bug', status: 'To Do', priority: 'Medium', dueDate: '2026-06-09', assigneeId: null, assignee: '' },
  { id: 'b', key: 'P-2', title: 'Dark mode idea', issueType: 'Improvement', status: 'To Do', priority: 'Medium', dueDate: null, assigneeId: 'u1', assignee: 'Bob' },
  { id: 'c', key: 'P-3', title: 'Write docs', issueType: 'Task', status: 'In Progress', priority: 'Low', startDate: '2026-06-01', dueDate: '2026-06-11', assigneeId: 'u1', assignee: 'Bob' }
];
const links = [{ source: 'a', target: 'c', type: 'blocks' }];

test('normalizeLang: en or vi (default)', () => {
  assert.equal(normalizeLang('en'), 'en');
  assert.equal(normalizeLang('vi'), 'vi');
  assert.equal(normalizeLang(undefined), 'vi');
  assert.equal(normalizeLang('fr'), 'vi');
});

test('engine reasons follow the language, the priority does not change', () => {
  const task = items[0];
  const vi = evaluateTask(task, { now, lang: 'vi' });
  const en = evaluateTask(task, { now, lang: 'en' });
  assert.equal(vi.priority, en.priority);
  assert.equal(vi.reasons.length, en.reasons.length);
  assert.ok(vi.reasons.some((reason) => VI_ONLY.test(reason.text)));
  en.reasons.forEach((reason) => assert.doesNotMatch(reason.text, VI_ONLY, reason.text));
  assert.ok(en.reasons.some((reason) => /Overdue by/.test(reason.text)));
  assert.ok(evaluateTask(task, { now }).reasons.some((reason) => VI_ONLY.test(reason.text)), 'Vietnamese by default');
});

test('plan, risks, workload and follow-ups in English', () => {
  const evaluations = evaluateItems(items, links, items, now, 'en');
  const plan = planFrom(evaluations, now, 'en');
  assert.deepEqual(plan.map((phase) => phase.title), ['Do now', 'This week', 'Next'].slice(0, plan.length));
  const notes = plan.flatMap((phase) => phase.steps.flatMap((step) => step.notes));
  assert.ok(notes.includes('needs an assignee') && notes.some((note) => note.startsWith('unblocks')));
  const risks = risksFrom(evaluations, 'en');
  assert.ok(risks.length && risks.every((risk) => !VI_ONLY.test(risk.text)));
  assert.ok(risks.some((risk) => /P-1 is overdue/.test(risk.text)));
  const workload = workloadFrom(evaluations, now, 'en');
  assert.ok(workload.some((person) => person.name === 'Unassigned'));
  assert.deepEqual(followUpsFor('review', 'en').map((item) => item.label), ['Make a plan', 'Risk alerts', 'Workload']);
  assert.deepEqual(followUpsFor('review').map((item) => item.label), ['Lập kế hoạch', 'Cảnh báo rủi ro', 'Phân bổ công việc']);
  assert.equal(planFrom(evaluateItems(items, links, items, now), now)[0].title, 'Làm ngay');
});

test('English requests: intents, my work, apply', () => {
  const cases = {
    'What should I do first?': 'plan',
    'Make a plan for this sprint': 'plan',
    'Which tasks are overdue?': 'risks',
    'Are we going to miss the deadline?': 'risks',
    'Who is overloaded?': 'workload',
    'Show the workload per person': 'workload',
    'Review priorities': 'review',
    'Re-evaluate the priority of these tasks': 'review',
    'What can you do?': 'help',
    'Create a task: payment fails on production': 'suggest',
    'Log a bug: the export button does not work': 'suggest',
    'Show my tasks': 'mine',
    'hello there': 'overview',
    // Vietnamese keeps working
    'nên làm việc nào trước?': 'plan',
    'ai dang qua tai': 'workload',
    'rà soát priority': 'review'
  };
  for (const [message, intent] of Object.entries(cases)) assert.equal(detectIntent(message), intent, message);
  assert.ok(mentionsMine('what should I work on today'));
  assert.ok(wantsApply('Apply the suggested priorities'));
  assert.ok(!wantsApply("Don't update the priority"));
});

test('task suggestion from an English description', () => {
  const suggestion = suggestTask('Please create a task to fix login: users cannot log in on production, by tomorrow', now, 'en');
  assert.equal(suggestion.issueType, 'Bug');
  assert.equal(suggestion.title, 'Fix login: users cannot log in on production, by tomorrow');
  assert.equal(suggestion.dueDate, '2026-06-11');
  assert.ok(['High', 'Highest'].includes(suggestion.priority));
  assert.deepEqual([...new Set(suggestion.reasons.map((reason) => reason.label))].sort(), ['Impact', 'Nature', 'Time']);
  suggestion.reasons.forEach((reason) => assert.doesNotMatch(reason.text, VI_ONLY));
  assert.equal(suggestTask('Add a new export button to the reports page', now, 'en').issueType, 'Feature');
  assert.equal(suggestTask('Improve the search speed', now, 'en').issueType, 'Improvement');
  assert.equal(suggestTask('Tạo task: lỗi đăng nhập trên production', now).reasons[0].label, 'Tính chất');
});

test('LLM system prompt follows the language', () => {
  assert.match(systemPrompt('en'), /language of the user's LATEST message, not the interface language/);
  assert.match(systemPrompt('vi'), /ngôn ngữ của tin nhắn MỚI NHẤT của người dùng, không theo ngôn ngữ giao diện/);
  for (const lang of ['en', 'vi']) {
    assert.doesNotMatch(systemPrompt(lang), /always answer in English|luôn trả lời bằng tiếng Việt/, 'no prompt forces one language');
    assert.match(systemPrompt(lang), /Reply language/);
  }
  assert.equal(systemPrompt(), systemPrompt('vi'));
});
