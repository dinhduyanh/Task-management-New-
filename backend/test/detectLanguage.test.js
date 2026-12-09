// The AI replies in the language of the user's message; unclear messages fall back to the interface language.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage } from '../src/ai/language.js';

const cases = {
  vi: [
    'Việc nào quá hạn?', 'viec nao qua han', 'ai dang qua tai', 'việc của tôi', 'nên làm việc nào trước?',
    'Review priority của task SHOP-1', 'Tại sao SHOP-1 bị Highest?', 'Due Date của SHOP-3 là khi nào?',
    'lỗi 500 khi bấm nút Save', 'cập nhật priority theo đề xuất', 'phân tích SHOP-12', 'chào bạn',
    'Tạo task: users cannot log in on production', 'du an nay con bao nhieu viec'
  ],
  en: [
    'Which tasks are overdue?', 'What should I do first?', 'Who is overloaded?', 'Show my tasks', 'hello there',
    'Apply the suggested priorities', 'Why is the Due Date of SHOP-3 so close?', 'Assign SHOP-1 to Nguyễn Văn An',
    'error 500 when clicking the Lưu button', 'Create a task: lỗi đăng nhập trên production', "Don't update the priority",
    'Make a plan'
  ],
  // too short or unclear → null (the interface language is used)
  null: ['', '   ', 'SHOP-12', '12', '???', 'Nguyễn Văn An', 'Lan', 'Bob Trần', 'help', 'ok', 'Chào', 'Highest', 'SHOP-1 SHOP-2', 'https://example.com/a']
};

for (const [expected, messages] of Object.entries(cases)) {
  test(`detectLanguage → ${expected}`, () => {
    for (const message of messages) assert.equal(detectLanguage(message), expected === 'null' ? null : expected, JSON.stringify(message));
  });
}
