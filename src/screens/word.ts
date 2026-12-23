import { Extension, Mark, mergeAttributes, type CommandProps, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { FontSize } from '@tiptap/extension-text-style';

/**
 * Word's main features in the office's editor (Batch 36, Sri, 11 Dec 2026: "some of word main features
 * missing"). Each one is kept in the Word file by the server (src/editor/ on office-server), which checks
 * every save against the same short lists as here: a colour is #rrggbb, a font is one of seven, a line
 * spacing one of four, an indent 0 to 8 steps. What is pasted in is made to fit these lists, or dropped.
 */

export const FONTS = [
  'Calibri',
  'Arial',
  'Times New Roman',
  'Cambria',
  'Georgia',
  'Verdana',
  'Nirmala UI',
] as const;
export const LINE_HEIGHTS = ['1', '1.15', '1.5', '2'] as const;
/** Font sizes offered, in points, as Word offers them; the server keeps the same list. */
export const FONT_SIZES = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28] as const;
export const MOST_INDENT = 8;

/** Word's standard colours, by the names Word gives them. */
export const TEXT_COLOURS = [
  ['#000000', 'Black'],
  ['#c00000', 'Dark red'],
  ['#ff0000', 'Red'],
  ['#ffc000', 'Orange'],
  ['#00b050', 'Green'],
  ['#0070c0', 'Blue'],
  ['#002060', 'Dark blue'],
  ['#7030a0', 'Purple'],
  ['#7f7f7f', 'Grey'],
] as const;
/** Word's own highlighter colours: these are written as Word's highlight, so Word knows them. */
export const HIGHLIGHTS = [
  ['#ffff00', 'Yellow'],
  ['#00ff00', 'Bright green'],
  ['#00ffff', 'Turquoise'],
  ['#ff00ff', 'Pink'],
  ['#c0c0c0', 'Grey'],
] as const;

/** A colour from a pasted page (rgb(…), #abc, #aabbcc) as #rrggbb, or nothing. */
export function hexOf(value: string | null | undefined): string | null {
  if (value == null) return null;
  const v = value.trim().toLowerCase();
  const long = /^#([0-9a-f]{6})$/.exec(v);
  if (long !== null) return `#${long[1]}`;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short !== null) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(
    v,
  );
  if (rgb === null) return null;
  if (rgb[4] !== undefined && Number(rgb[4]) === 0) return null;
  const parts = [rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)));
  return `#${parts.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

/** The first family of a pasted font list, if it is one the office offers. */
export function fontOf(value: string | null | undefined): string | null {
  if (value == null) return null;
  const first = value
    .split(',')[0]
    ?.trim()
    .replace(/^['"]|['"]$/g, '')
    .toLowerCase();
  return FONTS.find((font) => font.toLowerCase() === first) ?? null;
}

/** A pasted line height (1.5, 150%) as one offered, or nothing. */
export function lineHeightOf(value: string | null | undefined): string | null {
  if (value == null || value === '') return null;
  const n = value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value);
  if (!Number.isFinite(n)) return null;
  let best: string | null = null;
  for (const each of LINE_HEIGHTS) {
    const off = Math.abs(Number(each) - n);
    if (off <= 0.06 && (best === null || off < Math.abs(Number(best) - n))) best = each;
  }
  return best;
}

/**
 * A pasted font size (12pt, 16px) as one offered, or nothing. Found in the walk, 11 Dec: a pasted span
 * with only a colour brought an empty font size, and the server refused the save.
 */
export function fontSizeOf(value: string | null | undefined): string | null {
  const found = /^([\d.]+)(pt|px)$/.exec((value ?? '').trim());
  if (found === null) return null;
  const points = found[2] === 'px' ? Number(found[1]) * 0.75 : Number(found[1]);
  const near = FONT_SIZES.find((size) => Math.abs(size - points) < 0.1);
  return near === undefined ? null : `${near}pt`;
}

/** The font size, with what a paste brings made to fit the sizes offered. */
export const SafeFontSize = FontSize.extend({
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el: HTMLElement) => fontSizeOf(el.style.fontSize),
            renderHTML: (a: { fontSize?: string | null }) =>
              a.fontSize == null ? {} : { style: `font-size: ${a.fontSize}` },
          },
        },
      },
    ];
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textLook: {
      setFont: (font: string | null) => ReturnType;
      setTextColour: (colour: string | null) => ReturnType;
      setHighlighter: (colour: string | null) => ReturnType;
    };
    paragraphLook: {
      setLineHeight: (height: string | null) => ReturnType;
      indentMore: () => ReturnType;
      indentLess: () => ReturnType;
    };
    smallText: {
      toggleSuperscript: () => ReturnType;
      toggleSubscript: () => ReturnType;
    };
    findReplace: {
      setFind: (term: string, matchCase: boolean) => ReturnType;
      /** 1 or -1 moves on or back; 0 chooses the place standing at the current number again. */
      findGo: (step: 1 | 0 | -1) => ReturnType;
      replaceCurrent: (words: string) => ReturnType;
      replaceAll: (words: string) => ReturnType;
    };
  }
}

/** The font, the text colour and the highlighter, kept on the editor's text style. */
export const TextLook = Extension.create({
  name: 'textLook',
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el: HTMLElement) => fontOf(el.style.fontFamily),
            renderHTML: (a: { fontFamily?: string | null }) =>
              a.fontFamily == null ? {} : { style: `font-family: "${a.fontFamily}"` },
          },
          color: {
            default: null,
            parseHTML: (el: HTMLElement) => hexOf(el.style.color),
            renderHTML: (a: { color?: string | null }) =>
              a.color == null ? {} : { style: `color: ${a.color}` },
          },
          backgroundColor: {
            default: null,
            parseHTML: (el: HTMLElement) => hexOf(el.style.backgroundColor),
            renderHTML: (a: { backgroundColor?: string | null }) =>
              a.backgroundColor == null ? {} : { style: `background-color: ${a.backgroundColor}` },
          },
        },
      },
    ];
  },
  addCommands() {
    const set =
      (key: 'fontFamily' | 'color' | 'backgroundColor') =>
      (value: string | null) =>
      ({ chain }: CommandProps) =>
        chain()
          .setMark('textStyle', { [key]: value })
          .removeEmptyTextStyle()
          .run();
    return {
      setFont: (font) => set('fontFamily')(font === null ? null : fontOf(font)),
      setTextColour: (colour) => set('color')(hexOf(colour)),
      setHighlighter: (colour) => set('backgroundColor')(hexOf(colour)),
    };
  },
});

/** Line spacing and indent on a paragraph or a heading, as Word keeps them. */
export const ParagraphLook = Extension.create({
  name: 'paragraphLook',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el: HTMLElement) => lineHeightOf(el.style.lineHeight),
            renderHTML: (a: { lineHeight?: string | null }) =>
              a.lineHeight == null ? {} : { style: `line-height: ${a.lineHeight}` },
          },
          indent: {
            default: null,
            parseHTML: (el: HTMLElement) => {
              const n = Number(el.getAttribute('data-indent'));
              return Number.isInteger(n) && n > 0 && n <= MOST_INDENT ? n : null;
            },
            renderHTML: (a: { indent?: number | null }) =>
              a.indent == null || a.indent === 0
                ? {}
                : { 'data-indent': String(a.indent), style: `margin-left: ${a.indent * 0.5}in` },
          },
        },
      },
    ];
  },
  addCommands() {
    const each =
      (change: (attrs: Record<string, unknown>) => Record<string, unknown>) =>
      ({ tr, state, dispatch }: CommandProps) => {
        const { from, to } = state.selection;
        let changed = false;
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (node.type.name !== 'paragraph' && node.type.name !== 'heading') return;
          const next = change(node.attrs);
          if (JSON.stringify(next) === JSON.stringify(node.attrs)) return;
          changed = true;
          if (dispatch !== undefined) tr.setNodeMarkup(pos, undefined, next);
        });
        return changed;
      };
    const step = (by: number) => (attrs: Record<string, unknown>) => {
      const now = typeof attrs.indent === 'number' ? attrs.indent : 0;
      const next = Math.max(0, Math.min(MOST_INDENT, now + by));
      return { ...attrs, indent: next === 0 ? null : next };
    };
    return {
      setLineHeight: (height) => each((attrs) => ({ ...attrs, lineHeight: lineHeightOf(height) })),
      // In a list, Word's indent moves the item a level in or out.
      indentMore: () => (props) =>
        props.editor.isActive('listItem')
          ? props.commands.sinkListItem('listItem')
          : each(step(1))(props),
      indentLess: () => (props) =>
        props.editor.isActive('listItem')
          ? props.commands.liftListItem('listItem')
          : each(step(-1))(props),
    };
  },
});

const small = (name: 'superscript' | 'subscript', tag: 'sup' | 'sub', key: string) =>
  Mark.create({
    name,
    excludes: name === 'superscript' ? 'subscript' : 'superscript',
    parseHTML: () => [{ tag }],
    renderHTML: ({ HTMLAttributes }) => [tag, mergeAttributes(HTMLAttributes), 0],
    addKeyboardShortcuts() {
      return { [key]: () => this.editor.commands.toggleMark(this.name) };
    },
  });
/** x² and x₂: Ctrl+. and Ctrl+, as in Google Docs (Ctrl+= is the browser's own zoom). */
export const Superscript = small('superscript', 'sup', 'Mod-.');
export const Subscript = small('subscript', 'sub', 'Mod-,');
export const SmallText = Extension.create({
  name: 'smallText',
  addCommands() {
    return {
      toggleSuperscript:
        () =>
        ({ commands }) =>
          commands.toggleMark('superscript'),
      toggleSubscript:
        () =>
        ({ commands }) =>
          commands.toggleMark('subscript'),
    };
  },
});

interface Found {
  from: number;
  to: number;
}
interface FindState {
  term: string;
  matchCase: boolean;
  current: number;
  matches: Found[];
  marks: DecorationSet;
}
export const findKey = new PluginKey<FindState>('findReplace');

/** Every place the words are found: within one paragraph, across bold and plain alike. */
export function findIn(state: EditorState, term: string, matchCase: boolean): Found[] {
  if (term === '') return [];
  const want = matchCase ? term : term.toLowerCase();
  const found: Found[] = [];
  state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = '';
    const at: number[] = [];
    node.forEach((child, offset) => {
      if (child.isText) {
        const words = child.text ?? '';
        for (let i = 0; i < words.length; i += 1) {
          text += words[i];
          at.push(pos + 1 + offset + i);
        }
      } else {
        text += '\n';
        at.push(pos + 1 + offset);
      }
    });
    const hay = matchCase ? text : text.toLowerCase();
    let i = hay.indexOf(want);
    while (i !== -1) {
      const first = at[i];
      const last = at[i + want.length - 1];
      if (first !== undefined && last !== undefined) found.push({ from: first, to: last + 1 });
      i = hay.indexOf(want, i + Math.max(1, want.length));
    }
    return false;
  });
  return found;
}

const marked = (state: EditorState, matches: Found[], current: number) =>
  DecorationSet.create(
    state.doc,
    matches.map((m, i) =>
      Decoration.inline(m.from, m.to, {
        class: i === current ? 'office-find office-find-current' : 'office-find',
      }),
    ),
  );

const replaceAt = (tr: CommandProps['tr'], at: Found, words: string) => {
  if (words === '') tr.delete(at.from, at.to);
  else tr.insertText(words, at.from, at.to);
};

/** Find and replace, as Word's Ctrl+F and Ctrl+H. The places found are marked on the page. */
export const FindReplace = Extension.create({
  name: 'findReplace',
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => ({
            term: '',
            matchCase: false,
            current: 0,
            matches: [],
            marks: DecorationSet.empty,
          }),
          apply(tr, value, _old, state) {
            const ask = tr.getMeta(findKey) as Partial<FindState> | undefined;
            if (ask === undefined && !tr.docChanged) return value;
            const next = { ...value, ...ask };
            const matches = findIn(state, next.term, next.matchCase);
            const current = matches.length === 0 ? 0 : Math.min(next.current, matches.length - 1);
            return { ...next, matches, current, marks: marked(state, matches, current) };
          },
        },
        props: { decorations: (state) => findKey.getState(state)?.marks ?? null },
      }),
    ];
  },
  addCommands() {
    return {
      setFind:
        (term, matchCase) =>
        ({ tr, dispatch }) => {
          if (dispatch !== undefined) tr.setMeta(findKey, { term, matchCase, current: 0 });
          return true;
        },
      findGo:
        (step) =>
        ({ state, tr, dispatch }) => {
          const now = findKey.getState(state);
          if (now === undefined || now.matches.length === 0) return false;
          const current = (now.current + step + now.matches.length) % now.matches.length;
          const to = now.matches[current];
          if (to === undefined) return false;
          if (dispatch !== undefined) {
            tr.setMeta(findKey, { current });
            tr.setSelection(TextSelection.create(tr.doc, to.from, to.to)).scrollIntoView();
          }
          return true;
        },
      replaceCurrent:
        (words) =>
        ({ state, tr, dispatch }) => {
          const now = findKey.getState(state);
          const at = now?.matches[now.current];
          if (at === undefined) return false;
          if (dispatch !== undefined) replaceAt(tr, at, words);
          return true;
        },
      replaceAll:
        (words) =>
        ({ state, tr, dispatch }) => {
          const now = findKey.getState(state);
          if (now === undefined || now.matches.length === 0) return false;
          // From the last to the first, so the places still ahead do not move.
          if (dispatch !== undefined)
            for (const at of [...now.matches].reverse()) replaceAt(tr, at, words);
          return true;
        },
    };
  },
});

/** What find and replace stands at now: how many places, and which one is chosen. */
export function findNow(editor: Editor): { count: number; current: number } {
  const now = findKey.getState(editor.state);
  return { count: now?.matches.length ?? 0, current: now?.current ?? 0 };
}
