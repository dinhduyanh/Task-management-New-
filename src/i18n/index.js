import { Fragment, createElement, isValidElement, useSyncExternalStore } from 'react';
// Strings the UI ships with (also loaded into the database by the backend). Used until the
// live list arrives from /api/i18n/translations, and to map source text to its name.
import seed from '../../backend/src/i18n/seed.json';

/** The system supports English and Vietnamese only. */
export const LANGUAGES = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'vi', label: 'Tiếng Việt', short: 'VI' }
];
export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'taskflow.language';
const CACHE_KEY = 'taskflow.i18n';

export function normalizeLanguage(value) {
  return LANGUAGES.some((language) => language.id === value) ? value : null;
}

function readStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable: keep it for this visit */ }
}

// Source text in the code -> translation name. Built from the shipped seed, so it keeps
// working when an administrator edits a row's Default value.
const sourceIndex = new Map();
for (const entry of seed) {
  if (entry.defaultValue && !sourceIndex.has(entry.defaultValue)) sourceIndex.set(entry.defaultValue, entry.name);
}

let rows = new Map();
let liveDefaults = new Map();
let language = normalizeLanguage(readStorage(LANGUAGE_STORAGE_KEY)) || DEFAULT_LANGUAGE;
let snapshot = { language, version: 0 };
const listeners = new Set();

function index(items) {
  rows = new Map();
  liveDefaults = new Map();
  for (const item of items) {
    if (!item?.name) continue;
    rows.set(item.name, item);
    if (item.defaultValue && !liveDefaults.has(item.defaultValue)) liveDefaults.set(item.defaultValue, item.name);
  }
}

(() => {
  let cached;
  try { cached = JSON.parse(readStorage(CACHE_KEY) || 'null'); } catch { cached = null; }
  index(Array.isArray(cached) ? cached : seed);
})();

function emit() {
  snapshot = { language, version: snapshot.version + 1 };
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  listeners.forEach((listener) => listener());
}

function resolve(key) {
  return rows.get(key) || rows.get(sourceIndex.get(key)) || rows.get(liveDefaults.get(key)) || null;
}

/** Replaces $0, $1, … with the given parameters (missing parameters are left as is). */
export function formatText(text, params = []) {
  if (!params.length) return text;
  return text.replace(/\$(\d+)/g, (match, position) => (Number(position) < params.length ? String(params[Number(position)] ?? '') : match));
}

/**
 * Translates a string into the current language.
 *   tr('Save')                          -> "Lưu" in Vietnamese
 *   tr('Exported $0/$1 files.', 3, 5)   -> "Đã xuất 3/5 tệp."
 * The key may be a translation name or the source text. Unknown text is returned as is;
 * an inactive translation shows its Default value.
 */
export function tr(key, ...params) {
  if (key === null || key === undefined) return '';
  // Anything that is not text (an element, a list, an object) is not translatable: leave it alone.
  if (typeof key === 'object') return key;
  const text = String(key);
  const row = resolve(text);
  let value = text;
  if (row) value = row.status === 'inactive' ? row.defaultValue || text : row[language] || row.defaultValue || text;
  // A React element as a parameter (e.g. a status pill) is kept as a node, not turned into text.
  if (params.some((param) => isValidElement(param) || Array.isArray(param))) return formatNodes(value, params);
  return formatText(value, params);
}

function formatNodes(text, params) {
  return text.split(/(\$\d+)/).filter(Boolean).map((part, position) => {
    const match = /^\$(\d+)$/.exec(part);
    const node = match && Number(match[1]) < params.length ? params[Number(match[1])] ?? '' : part;
    return createElement(Fragment, { key: position }, node);
  });
}

export function getLanguage() {
  return language;
}

/** Switches the interface language immediately and remembers it on this device. */
export function setLanguage(next) {
  const normalized = normalizeLanguage(next);
  if (!normalized) return language;
  writeStorage(LANGUAGE_STORAGE_KEY, normalized);
  if (normalized !== language) {
    language = normalized;
    emit();
  }
  return language;
}

/** Uses the strings managed in System settings > Multilingual (cached for the next visit). */
export function setTranslations(items) {
  if (!Array.isArray(items)) return;
  index(items);
  writeStorage(CACHE_KEY, JSON.stringify(items));
  emit();
}

/** Loads the live strings; `fetcher` resolves to { items } (api.getI18n). */
export async function loadTranslations(fetcher) {
  try {
    const payload = await fetcher();
    setTranslations(payload?.items);
  } catch {
    // Offline or API unavailable: keep the cached/shipped strings.
  }
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders the component when the language or the strings change. */
export function useI18n() {
  const current = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  return { language: current.language, version: current.version, tr, setLanguage };
}

if (typeof document !== 'undefined') document.documentElement.lang = language;

/** Locale for dates and numbers in the current language. */
export function dateLocale() {
  return language === 'vi' ? 'vi-VN' : 'en-GB';
}
