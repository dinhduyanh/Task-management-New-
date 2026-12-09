import { useEffect, useImperativeHandle, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorView, Decoration, ViewPlugin, keymap, placeholder as placeholderExtension } from '@codemirror/view';
import { Compartment, EditorState, Prec, RangeSetBuilder } from '@codemirror/state';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { indentWithTab } from '@codemirror/commands';
import { SQLite, sql } from '@codemirror/lang-sql';
import { tags as t } from '@lezer/highlight';
import './SqlEditor.css';

/**
 * SQL code editor (CodeMirror 6) with Visual Studio Code–like colours in the light and dark
 * themes: keywords, functions, strings, numbers, comments, aliases, tables, columns and @me.
 * Line numbers, Tab / Shift+Tab indentation, bracket matching, undo history, search (Ctrl+F),
 * completion of keywords and, with `schema` ({ table: [column, …] }), of table and column names,
 * and Ctrl+Enter (⌘+Enter) runs `onRun`. `ref.current.insert(text)` types text at the cursor.
 * The colours are CSS variables (--tf-sql-*) defined in SqlEditor.css for each theme.
 */
const highlight = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--tf-sql-keyword)' },
  { tag: [t.typeName, t.bool, t.null], color: 'var(--tf-sql-type)' },
  { tag: t.standard(t.name), color: 'var(--tf-sql-function)' },
  { tag: t.name, color: 'var(--tf-sql-column)' },
  { tag: t.special(t.string), color: 'var(--tf-sql-alias)' },
  { tag: t.special(t.name), color: 'var(--tf-sql-variable)', fontWeight: '600' },
  { tag: t.string, color: 'var(--tf-sql-string)' },
  { tag: t.number, color: 'var(--tf-sql-number)' },
  { tag: [t.lineComment, t.blockComment], color: 'var(--tf-sql-comment)', fontStyle: 'italic' },
  { tag: t.operator, color: 'var(--tf-sql-operator)' },
  { tag: [t.paren, t.punctuation, t.squareBracket, t.brace], color: 'var(--tf-sql-punctuation)' }
]);

// Keywords that may be followed by "(" without being a function call.
const NOT_FUNCTIONS = new Set(['in', 'exists', 'values', 'as', 'on', 'using', 'over', 'from', 'join', 'select', 'where', 'and', 'or', 'not',
  'when', 'then', 'else', 'case', 'by', 'filter', 'with', 'into', 'table', 'recursive', 'all', 'any', 'some', 'union', 'check', 'primary',
  'key', 'unique', 'references', 'default', 'is', 'like', 'between', 'having', 'limit', 'offset', 'set', 'except', 'intersect', 'distinct']);
const TABLE_AFTER = new Set(['from', 'join', 'into', 'update', 'table']);
const NAME_TOKENS = new Set(['Identifier', 'QuotedIdentifier', 'Keyword', 'Builtin']);
const role = (className) => Decoration.mark({ class: className });
const ROLES = { function: role('cm-sql-function'), alias: role('cm-sql-alias'), table: role('cm-sql-table') };

/** Colours names by what they are, which the grammar alone cannot tell: functions, aliases and tables. */
function nameRoles(view) {
  const { state } = view;
  const tokens = [];
  syntaxTree(state).iterate({
    enter(node) {
      if (node.node.firstChild) return;
      if (node.name === 'LineComment' || node.name === 'BlockComment') return;
      tokens.push({ name: node.name, from: node.from, to: node.to, text: state.doc.sliceString(node.from, node.to) });
    }
  });
  const builder = new RangeSetBuilder();
  tokens.forEach((token, index) => {
    if (!NAME_TOKENS.has(token.name)) return;
    const previous = tokens[index - 1];
    const next = tokens[index + 1];
    const lower = token.text.toLowerCase();
    const previousWord = previous?.name === 'Keyword' ? previous.text.toLowerCase() : '';
    let decoration = null;
    if (next?.text === '(' && next.from === token.to && (token.name !== 'Keyword' || !NOT_FUNCTIONS.has(lower))) decoration = ROLES.function;
    // "AS state": a name after AS is an alias, even when it is also an SQL word.
    else if (previousWord === 'as' && token.name !== 'Builtin') decoration = ROLES.alias;
    else if (token.name === 'Keyword' || token.name === 'Builtin') decoration = null;
    else if (next?.text === '.' || TABLE_AFTER.has(previousWord)) decoration = ROLES.table;
    // "FROM work_items w": the short name right after a table is its alias.
    if (!decoration && token.name === 'Identifier' && previous?.name === 'Identifier') {
      const beforeTable = tokens[index - 2];
      if (beforeTable?.name === 'Keyword' && TABLE_AFTER.has(beforeTable.text.toLowerCase())) decoration = ROLES.alias;
    }
    if (decoration) builder.add(token.from, token.to, decoration);
  });
  return builder.finish();
}

const nameRolePlugin = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = nameRoles(view); }
  update(update) {
    if (update.docChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) this.decorations = nameRoles(update.view);
  }
}, { decorations: (plugin) => plugin.decorations });

const editorTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--tf-sql-bg)', color: 'var(--tf-sql-text)' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace', lineHeight: '1.6', overflow: 'auto' },
  '.cm-content': { caretColor: 'var(--tf-sql-caret)', padding: '6px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--tf-sql-caret)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'var(--tf-sql-gutter-bg)', color: 'var(--tf-sql-gutter)', border: 'none', borderRight: '1px solid var(--tf-sql-border)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--tf-sql-active-line)', color: 'var(--tf-sql-gutter-active)' },
  '.cm-activeLine': { backgroundColor: 'var(--tf-sql-active-line)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--tf-sql-selection) !important' },
  '.cm-matchingBracket': { backgroundColor: 'var(--tf-sql-bracket)', outline: '1px solid var(--tf-sql-bracket-border)' },
  '.cm-placeholder': { color: 'var(--tf-sql-comment)', fontStyle: 'italic' },
  '&.cm-focused': { outline: 'none' }
});

const sqlLanguage = (schema) => sql({ dialect: SQLite, upperCaseKeywords: true, ...(schema ? { schema } : {}) });

export default function SqlEditor({ ref, value, onChange, onRun, ariaLabel, placeholder = '', className = '', autoFocus = false, schema = null }) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const languageRef = useRef(new Compartment());

  useImperativeHandle(ref, () => ({
    /** Replaces the selection with `text` (adding spaces around it when needed) and focuses the editor. */
    insert(text) {
      const view = viewRef.current;
      if (!view) return;
      const { from, to } = view.state.selection.main;
      const before = from > 0 ? view.state.sliceDoc(from - 1, from) : '';
      const after = view.state.sliceDoc(to, to + 1);
      const insert = `${before && !/[\s(,.]/.test(before) ? ' ' : ''}${text}${after && !/[\s),.;]/.test(after) ? ' ' : ''}`;
      view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true });
      view.focus();
    },
    focus() { viewRef.current?.focus(); }
  }), []);
  const callbacks = useRef({ onChange, onRun });
  useEffect(() => { callbacks.current = { onChange, onRun }; });

  useEffect(() => {
    const run = () => { callbacks.current.onRun?.(); return true; };
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run, preventDefault: true }, indentWithTab])),
          EditorState.tabSize.of(2),
          languageRef.current.of(sqlLanguage(schema)),
          syntaxHighlighting(highlight),
          nameRolePlugin,
          editorTheme,
          placeholderExtension(placeholder),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel || 'SQL', 'aria-multiline': 'true', spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange?.(update.state.doc.toString());
          })
        ]
      })
    });
    viewRef.current = view;
    if (autoFocus) view.focus();
    return () => { view.destroy(); viewRef.current = null; };
    // The editor is created once; later `value` changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Table and column names for completion (loaded after the editor opens).
  useEffect(() => {
    viewRef.current?.dispatch({ effects: languageRef.current.reconfigure(sqlLanguage(schema)) });
  }, [schema]);

  // Text set from outside replaces the editor content.
  useEffect(() => {
    const view = viewRef.current;
    if (view && value !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
    }
  }, [value]);

  return <div ref={hostRef} className={`tf-sql-editor ${className}`} data-testid="sql-editor" />;
}
