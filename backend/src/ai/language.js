// Language of a user's message for the AI assistant: 'vi', 'en', or null when it cannot be
// told (only a key, a number, a name, one short word...). The caller then falls back to the
// language chosen in the interface.
//
// Signals:
//   - Vietnamese: words with Vietnamese letters/tone marks (ă â đ ê ô ơ ư, à á ả ã ạ...), and
//     common Vietnamese words typed without accents ("viec nao qua han").
//   - English: common English function words and request verbs.
// Ignored: work item keys (SHOP-12), numbers, URLs, e-mails, code in `backticks`, quoted text
// and system terms that both languages use (Priority, Due Date, Highest, Bug, Story, Sprint...).
// A capitalised word with Vietnamese marks in the middle of a sentence is probably a name
// ("Assign SHOP-1 to Nguyễn Văn An"), so it counts much less.
import { foldAccents } from './priorityEngine.js';

const VI_LETTERS = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;

// Common Vietnamese words written without accents. Words that are also English or common
// in names ("a", "an", "do", "to", "the", "can", "hay") are not listed; a word in both lists
// counts as English.
const VI_PLAIN = new Set(`toi minh chung ban em anh chi cua cho voi va hoac nhung nhu nao gi khong chua duoc dang
  se da roi la thi neu vi de nen phai muon xem lam giup tao them sua xoa viec cong nhom nguoi thanh vien
  han qua tre rui ro ke hoach uu tien danh gia ra soat phan tich bao cao trang thai hom nay ngay mai tuan thang truoc sau
  bao nhieu tai sao nao o dau khi nao co the duoc khong vay nhe oi day kia nay ay hien tai tiep theo moi tat ca
  mot hai ba nhiem vu loi dang nhap thanh toan giao dien tinh nang chuc nang cap nhat thay doi giao bi chan tai cham`.split(/\s+/));

const EN_WORDS = new Set(`the is are was were be been am do does did what which who whom whose why how when where
  i me my mine we our you your it its this that these those there here and or but not no yes please can could would should
  will shall may might must to of in on at for from with about into over by as if than then so just also all any some
  each every first next last today tomorrow week month show list give tell find make create add write open review check
  plan help analyze analyse explain suggest update apply change assign move set get need want let tasks work items
  overdue late risk risks overloaded workload team project projects issue issues ticket tickets mine done doing
  thanks thank hello hi hey ok okay sure`.split(/\s+/));

// Terms both languages use inside the product; they say nothing about the language.
const SHARED_TERMS = new Set(`task priority highest high medium low lowest due date start status assignee reporter
  bug story epic feature improvement sprint backlog board timeline dashboard widget filter label labels key keys
  production prod staging dev test api ui ux login logout email sla vip deadline blocker review todo to-do in-progress
  progress inactive active admin user users role roles`.split(/\s+/));

function words(text) {
  return String(text || '')
    .replace(/`[^`]*`/g, ' ')
    .replace(/"[^"]*"|“[^”]*”|'[^'\n]{3,}'/g, ' ')
    .replace(/https?:\/\/\S+|\S+@\S+\.\S+/g, ' ')
    .replace(/\b[A-Za-z][A-Za-z0-9]{0,9}-\d{1,6}\b/g, ' ')
    .split(/[^\p{L}'’]+/u)
    .map((word) => word.replace(/^['’]+|['’]+$/g, ''))
    .filter((word) => word && !/^\d+$/.test(word));
}

/** { vi, en, words } scores of a text. */
export function languageScores(text) {
  const list = words(text);
  let vi = 0;
  let en = 0;
  list.forEach((word, index) => {
    const lower = word.toLowerCase();
    if (VI_LETTERS.test(word)) {
      // A capitalised word is probably part of a name, except the first word of a sentence
      // that goes on in lower case ("Việc nào quá hạn?").
      const capital = /^\p{Lu}/u.test(word);
      const nameLike = capital && (index > 0 || list.length === 1 || /^\p{Lu}/u.test(list[1] || ''));
      vi += nameLike ? 0.3 : 1;
      return;
    }
    const plain = foldAccents(lower).replace(/['’]/g, '');
    if (SHARED_TERMS.has(plain)) return;
    if (EN_WORDS.has(plain) || /n['’]t$/.test(lower) || /['’](s|re|ll|ve|d|m)$/.test(lower)) en += 1;
    else if (VI_PLAIN.has(plain)) vi += 1;
  });
  return { vi, en, words: list.length };
}

/**
 * 'vi' | 'en' | null. Too short or unclear (keys, numbers, names, one plain word) → null.
 * "Create a task: <Vietnamese description>": the request part before the colon decides.
 */
export function detectLanguage(text) {
  const message = String(text || '').trim();
  if (!message) return null;
  const head = message.match(/^([^:\n]{3,60}):\s*\S/);
  if (head) {
    const fromHead = decide(languageScores(head[1]));
    if (fromHead) return fromHead;
  }
  return decide(languageScores(message));
}

function decide({ vi, en, words: count }) {
  if (vi === 0 && en === 0) return null;
  // One plain word ("help", "ok", "hi") is not enough; one word with Vietnamese marks is.
  if (count < 2 && vi < 1) return null;
  if (vi >= 1 && vi > en) return 'vi';
  if (en > vi && en >= 1) return 'en';
  return null;
}
