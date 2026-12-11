import { useEditorState, type Editor } from '@tiptap/react';
import { ChevronDown, ChevronUp, Minimize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { PageLayout } from '../api';
import { indian } from '../ui/words';
import { Sheet, Toolbar } from './Editor';
import { findNow } from './word';

/**
 * The writing desk (Batch 36, Sri, 11 Dec 2026: "make the more full layout of the word as well so that
 * if they work on the single they can work more efficiently"). Around the page, as in Word: the ribbon,
 * find and replace (Ctrl+F, Ctrl+H), the navigation pane of headings, the status bar with words and
 * zoom, and full screen, where the page is all there is (Esc leaves).
 */

const small =
  'grid size-11 shrink-0 place-items-center rounded-lg text-ink hover:bg-hover disabled:text-muted';

/** Find and replace: the places found are marked on the page; the chosen one is scrolled to. */
function FindBar(props: { editor: Editor; replace: boolean; onClose: () => void }) {
  const { editor } = props;
  const own = useId();
  const [term, setTerm] = useState('');
  const [words, setWords] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const now = useEditorState({ editor, selector: ({ editor: e }) => findNow(e) });
  useEffect(() => {
    box.current?.focus();
  }, []);
  useEffect(() => {
    editor.commands.setFind(term, matchCase);
  }, [editor, term, matchCase]);
  useEffect(() => () => void editor.commands.setFind('', false), [editor]);
  const go = (step: 1 | -1) => editor.commands.findGo(step);
  return (
    <div
      role="search"
      aria-label="Find and replace"
      className="flex flex-wrap items-end gap-2 border border-b-0 border-line bg-hover px-3 py-2"
      onKeyDown={(event) => {
        if (event.key === 'Escape') props.onClose();
      }}
    >
      <label className="flex flex-col gap-1 text-base font-semibold" htmlFor={`${own}-find`}>
        Find
        <input
          ref={box}
          id={`${own}-find`}
          type="search"
          value={term}
          className="min-h-11 w-48 rounded-lg border border-line bg-card px-2 text-base font-normal"
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              go(event.shiftKey ? -1 : 1);
            }
          }}
        />
      </label>
      {props.replace && (
        <label className="flex flex-col gap-1 text-base font-semibold" htmlFor={`${own}-with`}>
          Replace with
          <input
            id={`${own}-with`}
            value={words}
            className="min-h-11 w-48 rounded-lg border border-line bg-card px-2 text-base font-normal"
            onChange={(event) => setWords(event.target.value)}
          />
        </label>
      )}
      <label className="flex min-h-11 items-center gap-2 text-base">
        <input
          type="checkbox"
          className="size-5"
          checked={matchCase}
          onChange={(event) => setMatchCase(event.target.checked)}
        />
        Match case
      </label>
      <p role="status" className="min-h-11 content-center text-base">
        {term === ''
          ? ''
          : now.count === 0
            ? 'Not found'
            : `${now.current + 1} of ${indian(now.count)}`}
      </p>
      <span className="flex">
        <button
          type="button"
          className={small}
          aria-label="Previous match"
          title="Previous match (Shift+Enter)"
          disabled={now.count === 0}
          onClick={() => go(-1)}
        >
          <ChevronUp className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={small}
          aria-label="Next match"
          title="Next match (Enter)"
          disabled={now.count === 0}
          onClick={() => go(1)}
        >
          <ChevronDown className="size-5" aria-hidden="true" />
        </button>
      </span>
      {props.replace && (
        <span className="flex gap-1">
          <button
            type="button"
            className="min-h-11 rounded-lg border border-line bg-card px-3 text-base font-semibold disabled:text-muted"
            disabled={now.count === 0}
            // Once replaced, the place that was next stands at the same number: choose it, skip none.
            onClick={() => editor.chain().replaceCurrent(words).findGo(0).run()}
          >
            Replace
          </button>
          <button
            type="button"
            className="min-h-11 rounded-lg border border-line bg-card px-3 text-base font-semibold disabled:text-muted"
            disabled={now.count === 0}
            onClick={() => editor.commands.replaceAll(words)}
          >
            Replace all
          </button>
        </span>
      )}
      <button
        type="button"
        className={`${small} ml-auto`}
        aria-label="Close find"
        onClick={props.onClose}
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

/** The navigation pane: the paper's headings, to go straight to one. */
function NavPane({ editor }: { editor: Editor }) {
  const headings = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const out: { level: number; text: string; pos: number }[] = [];
      e.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading') {
          out.push({ level: node.attrs.level as number, text: node.textContent, pos });
          return false;
        }
        return (
          node.type.name === 'doc' ||
          node.type.name === 'bulletList' ||
          node.type.name === 'orderedList' ||
          node.type.name === 'listItem'
        );
      });
      return out;
    },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  return (
    <nav aria-label="Headings in the paper" className="rounded-xl border border-line bg-card p-3">
      <p className="text-base font-semibold">Navigation</p>
      {headings.length === 0 ? (
        <p className="mt-2 text-base text-muted">
          No headings yet. Give a line a heading style on Home, and it shows here.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col">
          {headings.map((each, i) => (
            <li key={`${each.pos}-${i}`} style={{ paddingLeft: `${(each.level - 1) * 0.75}rem` }}>
              <button
                type="button"
                className="min-h-11 w-full rounded-lg px-2 text-left text-base hover:bg-hover"
                onClick={() =>
                  editor
                    .chain()
                    .focus()
                    .setTextSelection(each.pos + 1)
                    .scrollIntoView()
                    .run()
                }
              >
                {each.text === '' ? '(an empty heading)' : each.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

/** The status bar: how long the paper is, and how big the page shows. */
function StatusBar(props: { editor: Editor; zoom: number; setZoom: (zoom: number) => void }) {
  const { editor, zoom, setZoom } = props;
  const counts = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const text = e.state.doc.textBetween(0, e.state.doc.content.size, ' ', ' ');
      const words = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
      return { words, characters: text.replace(/\s+/g, ' ').trim().length };
    },
    equalityFn: (a, b) => a.words === b?.words && a.characters === b.characters,
  });
  return (
    <div
      aria-label="About the paper"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-b-2xl border border-t-0 border-line bg-card px-3 py-1"
    >
      <p className="text-base text-muted">
        {indian(counts.words)} {counts.words === 1 ? 'word' : 'words'} · {indian(counts.characters)}{' '}
        {counts.characters === 1 ? 'character' : 'characters'}
      </p>
      <span className="ml-auto flex items-center">
        <button
          type="button"
          className={small}
          aria-label="Zoom out"
          disabled={zoom <= 50}
          onClick={() => setZoom(Math.max(50, zoom - 10))}
        >
          <ZoomOut className="size-5" aria-hidden="true" />
        </button>
        <input
          type="range"
          aria-label="Zoom"
          min={50}
          max={200}
          step={10}
          value={zoom}
          className="min-h-11 w-28"
          onChange={(event) => setZoom(Number(event.target.value))}
        />
        <button
          type="button"
          className={small}
          aria-label="Zoom in"
          disabled={zoom >= 200}
          onClick={() => setZoom(Math.min(200, zoom + 10))}
        >
          <ZoomIn className="size-5" aria-hidden="true" />
        </button>
        <span className="w-14 text-right text-base">{zoom} %</span>
      </span>
    </div>
  );
}

/** The page with everything Word keeps around it. */
export function WordDesk(props: {
  editor: Editor;
  page: PageLayout;
  onPage?: (page: PageLayout) => void;
  pageLocked?: boolean;
}) {
  const { editor, page } = props;
  const [zoom, setZoom] = useState(100);
  const [nav, setNav] = useState(false);
  const [full, setFull] = useState(false);
  const [find, setFind] = useState<null | 'find' | 'replace'>(null);
  useEffect(() => {
    if (!full) return undefined;
    const leave = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setFull(false);
    };
    document.addEventListener('keydown', leave);
    return () => document.removeEventListener('keydown', leave);
  }, [full]);
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'f' || key === 'h') {
      event.preventDefault();
      setFind(key === 'h' ? 'replace' : find === 'replace' ? 'replace' : 'find');
    }
  };
  return (
    <div
      className={full ? 'fixed inset-0 z-50 overflow-auto bg-paper p-3 sm:p-6' : ''}
      {...(full ? { role: 'region', 'aria-label': 'Full screen' } : {})}
      onKeyDown={keys}
    >
      {full && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <p className="text-lg font-semibold">Full screen. Esc leaves.</p>
          <button
            type="button"
            className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-4 text-lg font-semibold hover:bg-hover"
            onClick={() => setFull(false)}
          >
            <Minimize2 className="size-5" aria-hidden="true" />
            Leave full screen
          </button>
        </div>
      )}
      <Toolbar
        editor={editor}
        page={page}
        {...(props.onPage === undefined ? {} : { onPage: props.onPage })}
        pageLocked={props.pageLocked === true}
        onFind={() => setFind('replace')}
        view={{ zoom, setZoom, nav, setNav, full, setFull }}
      />
      {find !== null && (
        <FindBar
          editor={editor}
          replace={find === 'replace' && editor.isEditable}
          onClose={() => {
            setFind(null);
            editor.commands.focus();
          }}
        />
      )}
      <div
        className={
          nav ? 'grid gap-3 border-x border-line bg-paper p-3 lg:grid-cols-[15rem_1fr]' : ''
        }
      >
        {nav && <NavPane editor={editor} />}
        <div className="min-w-0">
          <Sheet editor={editor} page={page} zoom={zoom} />
        </div>
      </div>
      <StatusBar editor={editor} zoom={zoom} setZoom={setZoom} />
    </div>
  );
}
