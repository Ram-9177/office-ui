import type { Editor } from '@tiptap/react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  Pause,
  Play,
  Printer,
  RefreshCw,
  Files,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  dropDraft,
  fetchDraft,
  fetchEditable,
  fetchLetterheads,
  fetchOutput,
  fetchSearch,
  fetchTrail,
  keepDraft,
  noSignal,
  saveEditable,
  sentenceOf,
  traceEditable,
  type EditorDraft,
  type EditorPaper,
  type PageLayout,
  type PreviewParagraph,
  type Tag,
} from '../api';
import { officeTime } from '../time';
import { Failed, Loading, NoSignal } from '../ui/states';
import { field, plain, Said, strong } from '../ui/words';
import { WordDesk } from './Desk';
import { useOfficeEditor } from './Editor';
import { AutoSaveLine, draftTime, useAutoSave } from './autosave';

/**
 * The editor with two sides (Batch 35, Sri, 11 Dec 2026: "2 preview - edit 2 sides at a time. With the
 * trace have option").
 *
 * - Writing and output: the words on one side; on the other, the page as it will print (made by the
 *   server from what is typed, a moment after typing stops), the trace (what was changed and not saved,
 *   and who wrote each paragraph) and the history trail (every version in order, as a replay).
 * - Two papers: two papers side by side, each with its own bar, its own save and its own views.
 * Nothing on the other side saves anything. The server works out every change and every name: the screen
 * only shows them.
 */

export type Layout = 'one' | 'output' | 'two';

const LAYOUT_KEY = 'office.editor.layout';

/** The layout this person chose last, in this browser. A convenience only: it can come back empty. */
export function useLayout(allowed: readonly Layout[]): [Layout, (to: Layout) => void] {
  const [layout, setLayout] = useState<Layout>(() => {
    try {
      const kept = window.localStorage.getItem(LAYOUT_KEY) as Layout | null;
      return kept !== null && allowed.includes(kept) ? kept : 'one';
    } catch {
      return 'one';
    }
  });
  const choose = (to: Layout) => {
    setLayout(to);
    try {
      window.localStorage.setItem(LAYOUT_KEY, to);
    } catch {
      // Kept for this visit only.
    }
  };
  return [layout, choose];
}

const LAYOUT_WORDS: Record<Layout, { words: string; icon: ReactNode }> = {
  one: { words: 'One page', icon: <FileText className="size-5" aria-hidden="true" /> },
  output: {
    words: 'Writing and output',
    icon: <Columns2 className="size-5" aria-hidden="true" />,
  },
  two: { words: 'Two papers', icon: <Files className="size-5" aria-hidden="true" /> },
};

const pill = (on: boolean) =>
  `inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-pen px-4 text-base font-bold ${
    on ? 'bg-press text-press-ink' : 'bg-card'
  }`;

export function LayoutSwitch(props: {
  layout: Layout;
  onChange: (to: Layout) => void;
  allowed: readonly Layout[];
}) {
  return (
    <div role="group" aria-label="Lay out the editor" className="mt-4 flex flex-wrap gap-2">
      {props.allowed.map((each) => (
        <button
          key={each}
          type="button"
          aria-pressed={props.layout === each}
          className={pill(props.layout === each)}
          onClick={() => props.onChange(each)}
        >
          {LAYOUT_WORDS[each].icon}
          {LAYOUT_WORDS[each].words}
        </button>
      ))}
    </div>
  );
}

/** Is the window wide enough for two sides at once (1024 px)? Narrower, one side shows at a time. */
export function useWide(): boolean {
  const ask = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(min-width: 1024px)').matches;
  const [wide, setWide] = useState(ask);
  useEffect(() => {
    const again = () => setWide(ask());
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  return wide;
}

/**
 * Two sides: side by side on a wide screen; on a narrow one, a switch shows one at a time. Both stay
 * mounted either way, so nothing typed on a hidden side is lost.
 */
export function TwoColumns(props: {
  left: { name: string; body: ReactNode };
  right: { name: string; body: ReactNode };
  /** One page: the left side alone, the right kept mounted and hidden. */
  single?: boolean;
}) {
  const wide = useWide();
  const [showing, setShowing] = useState<'left' | 'right'>('left');
  const single = props.single === true;
  // One shape whatever the layout, so what sits on a side is never thrown away by a switch.
  const leftHidden = !single && !wide && showing !== 'left';
  const rightHidden = single || (!wide && showing !== 'right');
  return (
    <>
      <div
        role="group"
        aria-label="Which side to show"
        hidden={single || wide}
        className="mt-4 flex flex-wrap gap-2"
      >
        {(['left', 'right'] as const).map((side) => (
          <button
            key={side}
            type="button"
            aria-pressed={showing === side}
            className={pill(showing === side)}
            onClick={() => setShowing(side)}
          >
            {props[side].name}
          </button>
        ))}
      </div>
      <div className={`mt-4 grid gap-5 ${single ? '' : 'lg:grid-cols-2'}`}>
        <section aria-label={props.left.name} hidden={leftHidden} className="min-w-0">
          {props.left.body}
        </section>
        <section aria-label={props.right.name} hidden={rightHidden} className="min-w-0">
          {props.right.body}
        </section>
      </div>
    </>
  );
}

/**
 * What the editor holds, a moment after it last changed: the doc and the page as one string, so the
 * other side asks the server again only when something really changed.
 */
function useSettled(editor: Editor, page: PageLayout, extra: unknown, ms: number): string {
  const read = () => JSON.stringify({ doc: editor.getJSON(), page, extra });
  const [settled, setSettled] = useState(read);
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => setSettled(latest.current()), ms);
    };
    editor.on('update', later);
    later();
    return () => {
      editor.off('update', later);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [editor, ms, page, extra]);
  return settled;
}

/** The page as it will print, made by the server from what is typed and not saved. */
export function OutputView(props: {
  editor: Editor;
  page: PageLayout;
  paperId: string | null;
  title: string;
}) {
  const { editor, page, paperId, title } = props;
  const [letterheadId, setLetterheadId] = useState<string | null>(null);
  const heads = useQuery({
    queryKey: ['letterheads'],
    queryFn: fetchLetterheads,
    staleTime: 300_000,
    retry: false,
  });
  // A PDF is made by the server's own programs: asked for after a pause in typing, not at each letter.
  const settled = useSettled(editor, page, letterheadId, 1500);
  const look = useQuery({
    queryKey: ['output', paperId, settled],
    queryFn: () => {
      const sent = JSON.parse(settled) as { doc: object; page: PageLayout; extra: string | null };
      return fetchOutput(paperId, { doc: sent.doc, page: sent.page, letterheadId: sent.extra });
    },
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
  });
  // Each PDF is held in this tab only, and let go when a newer one replaces it or the side closes.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (look.data !== undefined && look.data !== shown.current) {
      if (shown.current !== null) URL.revokeObjectURL(shown.current);
      shown.current = look.data;
    }
  }, [look.data]);
  useEffect(
    () => () => {
      if (shown.current !== null) URL.revokeObjectURL(shown.current);
    },
    [],
  );
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    if (look.isSuccess && !look.isPlaceholderData) setAt(officeTime(new Date()));
  }, [look.isSuccess, look.isPlaceholderData, look.dataUpdatedAt]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-base font-semibold">
          Letterhead
          <select
            className={field}
            value={letterheadId ?? ''}
            disabled={heads.data === undefined || heads.data.length === 0}
            onChange={(event) =>
              setLetterheadId(event.target.value === '' ? null : event.target.value)
            }
          >
            <option value="">None: plain page</option>
            {(heads.data ?? []).map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={`${plain} inline-flex items-center gap-2`}
          disabled={look.isFetching}
          onClick={() => void look.refetch()}
        >
          <RefreshCw className="size-5" aria-hidden="true" />
          Update now
        </button>
        <p role="status" className="min-h-11 content-center text-base text-muted">
          {look.isFetching
            ? 'Updating the print…'
            : look.isError
              ? 'Not up to date'
              : at === null
                ? ''
                : `Up to date, as of ${at}`}
        </p>
      </div>
      <p className="text-base text-muted">
        <Printer className="mr-1 inline size-4" aria-hidden="true" />
        This is how the paper will print, made from what is typed now. Nothing is saved until you
        save.
      </p>
      {look.isError && <Said error={look.error} />}
      {look.data === undefined ? (
        look.isError ? null : (
          <Loading what="the print" />
        )
      ) : (
        <iframe
          title={`${title}, as it will print`}
          src={look.data}
          className="h-[75vh] min-h-[480px] w-full rounded-sm border border-ruled bg-white"
        />
      )}
    </div>
  );
}

const HOW: Record<string, string> = {
  word: 'in Word',
  ai: 'with the AI',
  preview: 'in the app',
  app: 'in the app',
  inbox: 'as it arrived',
  unsaved: 'not saved yet',
};

const STATUS_WORDS = { added: 'Added', changed: 'Changed', removed: 'Removed', same: '' } as const;

function TagMark({ tag, status, showChanges }: { tag: Tag; status: string; showChanges: boolean }) {
  const unsaved = tag.how === 'unsaved';
  return (
    <span
      className={`text-sm font-bold ${unsaved ? 'text-amber' : status === 'same' ? 'text-pencil' : 'text-stamp'}`}
    >
      {unsaved ? 'Not saved yet' : `${tag.roleLabel ?? 'Role not chosen'} · ${officeTime(tag.at)}`}
      {showChanges && status !== 'same' && !unsaved && (
        <span className="block">{STATUS_WORDS[status as keyof typeof STATUS_WORDS]}</span>
      )}
      {showChanges && unsaved && status !== 'same' && (
        <span className="block">{STATUS_WORDS[status as keyof typeof STATUS_WORDS]}</span>
      )}
      <span className="block font-normal text-ink">
        {tag.name ?? tag.wordAccount ?? 'Not known'}
        {tag.how !== null && !unsaved && HOW[tag.how] !== undefined ? `, ${HOW[tag.how]}` : ''}
      </span>
    </span>
  );
}

/** The paragraphs of a trace or a trail: changes word by word, and who wrote each, each on or off. */
export function Traced(props: {
  paragraphs: PreviewParagraph[];
  showChanges: boolean;
  showWho: boolean;
}) {
  const { showChanges, showWho } = props;
  const shown = props.paragraphs.filter((p) => showChanges || p.status !== 'removed');
  if (shown.length === 0) {
    return <p className="text-lg text-muted">The paper has no words yet.</p>;
  }
  return (
    <ol aria-label="The paper, paragraph by paragraph" className="flex flex-col gap-3">
      {shown.map((each, i) => {
        const unsaved = each.by.how === 'unsaved' && each.status !== 'same';
        const marked = showChanges && each.status !== 'same';
        return (
          <li
            key={`${i}-${each.text.slice(0, 20)}`}
            className={`grid gap-2 ${showWho ? 'sm:grid-cols-[10rem_1fr]' : ''}`}
          >
            {showWho && <TagMark tag={each.by} status={each.status} showChanges={showChanges} />}
            <p
              className={`whitespace-pre-wrap text-lg ${
                marked && unsaved
                  ? 'bg-amber-tint px-2 shadow-[inset_3px_0_0_var(--color-amber)]'
                  : marked && each.status === 'added'
                    ? 'bg-stamp-tint px-2 shadow-[inset_3px_0_0_var(--color-stamp)]'
                    : ''
              }`}
            >
              {!showChanges
                ? each.text
                : each.runs.map((run, r) =>
                    run.change === 'removed' ? (
                      <del key={r} className="text-rule decoration-2">
                        {run.text}
                      </del>
                    ) : run.change === 'added' && each.status !== 'added' ? (
                      <ins
                        key={r}
                        className={`no-underline ${
                          unsaved
                            ? 'bg-amber-tint shadow-[inset_0_-2px_0_var(--color-amber)]'
                            : 'bg-stamp-tint shadow-[inset_0_-2px_0_var(--color-stamp)]'
                        }`}
                      >
                        {run.text}
                      </ins>
                    ) : (
                      <span key={r}>{run.text}</span>
                    ),
                  )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function TraceSwitches(props: {
  showChanges: boolean;
  showWho: boolean;
  onChanges: (on: boolean) => void;
  onWho: (on: boolean) => void;
}) {
  return (
    <fieldset className="flex flex-wrap gap-x-6 gap-y-1">
      <legend className="sr-only">What the trace shows</legend>
      <label className="flex min-h-11 items-center gap-2 text-lg">
        <input
          type="checkbox"
          className="size-5"
          checked={props.showChanges}
          onChange={(event) => props.onChanges(event.target.checked)}
        />
        Show changes
      </label>
      <label className="flex min-h-11 items-center gap-2 text-lg">
        <input
          type="checkbox"
          className="size-5"
          checked={props.showWho}
          onChange={(event) => props.onWho(event.target.checked)}
        />
        Who wrote each paragraph
      </label>
    </fieldset>
  );
}

/** What is typed and not saved, word by word, beside who wrote the rest. */
export function TraceView(props: {
  editor: Editor;
  page: PageLayout;
  paperId: string;
  baseVersion: number;
  showChanges: boolean;
  showWho: boolean;
}) {
  const { editor, page, paperId, baseVersion } = props;
  const settled = useSettled(editor, page, baseVersion, 700);
  const trace = useQuery({
    queryKey: ['trace', paperId, baseVersion, settled],
    queryFn: () => {
      const sent = JSON.parse(settled) as { doc: object; page: PageLayout };
      return traceEditable(paperId, { baseVersion, doc: sent.doc, page: sent.page });
    },
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
  });
  if (trace.data === undefined) {
    if (trace.isError) {
      if (noSignal(trace.error)) return <NoSignal onRetry={() => void trace.refetch()} />;
      return <Said error={trace.error} />;
    }
    return <Loading what="the trace" />;
  }
  const t = trace.data;
  if (t.someoneSaved) {
    return (
      <p role="alert" className="rounded-xl border-l-4 border-red bg-red-tint p-4 text-lg">
        {t.newest.by.name ?? 'Someone'} saved version {t.newest.version} at{' '}
        {officeTime(t.newest.by.at)}, after you opened this paper. Your save will be refused: copy
        your changes, open the paper again, and add them.
      </p>
    );
  }
  const { added, changed, removed } = t.unsaved;
  const none = added + changed + removed === 0;
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-lg">
        {none
          ? 'Nothing typed since it opened is waiting to be saved.'
          : `Not saved yet: ${[
              changed > 0 ? `${changed} changed` : '',
              added > 0 ? `${added} added` : '',
              removed > 0 ? `${removed} removed` : '',
            ]
              .filter((each) => each !== '')
              .join(', ')}.`}
        {trace.isFetching && <span className="ml-2 text-muted">Updating…</span>}
      </p>
      {t.sinceVersion !== null && (
        <p className="text-base text-muted">
          Saved changes are marked since version {t.sinceVersion}, the one the current Final was
          made from.
        </p>
      )}
      {t.openChanges > 0 && (
        <p className="rounded-xl bg-amber-tint p-3 text-base">
          The paper holds {t.openChanges} suggestion{t.openChanges === 1 ? '' : 's'} from Word that
          nobody accepted. They do not go out until accepted.
        </p>
      )}
      <Said error={trace.error} />
      <Traced paragraphs={t.paragraphs} showChanges={props.showChanges} showWho={props.showWho} />
    </div>
  );
}

const iconButton =
  'grid size-11 place-items-center rounded-lg border border-line bg-card disabled:opacity-40';

/** Every version of the paper in order, as a replay: what each changed, who saved it, when, the note. */
export function TrailView(props: { paperId: string; showChanges: boolean; showWho: boolean }) {
  const { paperId } = props;
  const [step, setStep] = useState<number | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const trail = useQuery({
    queryKey: ['trail', paperId, step],
    queryFn: () => fetchTrail(paperId, step),
    placeholderData: keepPreviousData,
  });
  const steps = trail.data?.steps ?? 0;
  const here = trail.data?.step.step ?? 0;
  useEffect(() => {
    if (!playing) return undefined;
    if (here >= steps) {
      setPlaying(false);
      return undefined;
    }
    const next = setTimeout(() => setStep(here + 1), 2500);
    return () => clearTimeout(next);
  }, [playing, here, steps]);

  if (trail.data === undefined) {
    if (trail.isError) {
      if (noSignal(trail.error)) return <NoSignal onRetry={() => void trail.refetch()} />;
      return <Said error={trail.error} />;
    }
    return <Loading what="the history trail" />;
  }
  const t = trail.data;
  const go = (to: number) => {
    setPlaying(false);
    setStep(Math.min(Math.max(1, to), steps));
  };
  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="Move through the trail"
        className="flex flex-wrap items-center gap-1"
      >
        <button
          type="button"
          className={iconButton}
          aria-label="First version"
          disabled={here <= 1}
          onClick={() => go(1)}
        >
          <ChevronFirst className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label="Version before"
          disabled={here <= 1}
          onClick={() => go(here - 1)}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${plain} inline-flex items-center gap-2`}
          disabled={steps <= 1}
          onClick={() => {
            if (playing) setPlaying(false);
            else {
              if (here >= steps) setStep(1);
              setPlaying(true);
            }
          }}
        >
          {playing ? (
            <Pause className="size-5" aria-hidden="true" />
          ) : (
            <Play className="size-5" aria-hidden="true" />
          )}
          {playing ? 'Stop' : 'Play from here'}
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label="Version after"
          disabled={here >= steps}
          onClick={() => go(here + 1)}
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label="Newest version"
          disabled={here >= steps}
          onClick={() => go(steps)}
        >
          <ChevronLast className="size-5" aria-hidden="true" />
        </button>
      </div>
      <label className="flex flex-col gap-1 text-base font-semibold">
        Step {here} of {steps}
        <input
          type="range"
          className="min-h-11 w-full accent-[var(--color-stamp)]"
          min={1}
          max={Math.max(1, steps)}
          value={here}
          disabled={steps <= 1}
          onChange={(event) => go(Number(event.target.value))}
        />
      </label>
      <div className="rounded-xl border border-line bg-card p-4">
        <p className="text-xl font-bold">Version {t.step.version}</p>
        <p className="text-lg">
          Saved by {t.step.by.name ?? t.step.by.wordAccount ?? 'someone the app does not know'}
          {t.step.by.roleLabel === null ? '' : ` as ${t.step.by.roleLabel}`}
          {t.step.by.how !== null && HOW[t.step.by.how] !== undefined
            ? `, ${HOW[t.step.by.how]}`
            : ''}
          , {officeTime(t.step.by.at)}
        </p>
        {t.step.note !== null && t.step.note !== '' && (
          <p className="mt-1 text-lg">Their note: &ldquo;{t.step.note}&rdquo;</p>
        )}
        {t.step.summary !== null && t.step.summary !== '' && (
          <p className="mt-1 text-base text-muted">{t.step.summary}</p>
        )}
        {here === 1 && (
          <p className="mt-1 text-base text-muted">The paper as it was first saved.</p>
        )}
      </div>
      <Said error={trail.error} />
      {t.kind === 'none' ? (
        <p className="text-lg text-muted">The words of this kind of file are not read here.</p>
      ) : (
        <Traced paragraphs={t.paragraphs} showChanges={props.showChanges} showWho={props.showWho} />
      )}
    </div>
  );
}

type View = 'write' | 'output' | 'trace' | 'trail';
const VIEW_WORDS: Record<View, string> = {
  write: 'Write',
  output: 'Output',
  trace: 'Trace',
  trail: 'History trail',
};

/** The views of one side: which to show, and the two trace switches, shared by trace and trail. */
export function SideViews(props: {
  views: readonly View[];
  label: string;
  editor: Editor;
  page: PageLayout;
  paperId: string | null;
  title: string;
  baseVersion: number;
  writing?: ReactNode;
}) {
  const [view, setView] = useState<View>(props.views[0] ?? 'output');
  const [showChanges, setShowChanges] = useState(true);
  const [showWho, setShowWho] = useState(true);
  const { editor, page, paperId, title, baseVersion } = props;
  return (
    <div className="flex flex-col gap-3">
      {props.views.length > 1 && (
        <div role="group" aria-label={props.label} className="flex flex-wrap gap-2">
          {props.views.map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={view === each}
              className={pill(view === each)}
              onClick={() => setView(each)}
            >
              {VIEW_WORDS[each]}
            </button>
          ))}
        </div>
      )}
      {(view === 'trace' || view === 'trail') && (
        <TraceSwitches
          showChanges={showChanges}
          showWho={showWho}
          onChanges={setShowChanges}
          onWho={setShowWho}
        />
      )}
      {/* The writing stays mounted while another view shows, so nothing typed is lost. */}
      {props.writing !== undefined && <div hidden={view !== 'write'}>{props.writing}</div>}
      {view === 'output' && (
        <OutputView editor={editor} page={page} paperId={paperId} title={title} />
      )}
      {view === 'trace' && paperId !== null && (
        <TraceView
          editor={editor}
          page={page}
          paperId={paperId}
          baseVersion={baseVersion}
          showChanges={showChanges}
          showWho={showWho}
        />
      )}
      {view === 'trail' && paperId !== null && (
        <TrailView paperId={paperId} showChanges={showChanges} showWho={showWho} />
      )}
    </div>
  );
}

/**
 * One paper open for writing, as a session: its editor, page, note and the version it stands on. A save
 * in a two-sided layout stays on the screen: the version moves on, and the other side follows.
 *
 * Auto-save (Sri, 16 Dec 2026) lives here, so each paper open keeps its own draft: a draft written on
 * the version open now comes back by itself; one written on an older version waits for the person to
 * choose, because someone has saved since.
 */
export function usePaperSession(
  paper: EditorPaper,
  options: { onSaved?: (version: number) => void; draft?: EditorDraft | null } = {},
) {
  const client = useQueryClient();
  const draft = options.draft ?? null;
  const current = draft !== null && paper.canSave && draft.baseVersion === paper.version;
  const [waiting, setWaiting] = useState<EditorDraft | null>(
    draft !== null && paper.canSave && !current ? draft : null,
  );
  const [cameBack, setCameBack] = useState<string | null>(current ? draft.savedAt : null);
  const editor = useOfficeEditor(current ? draft.doc : paper.doc, paper.canSave);
  const [page, setPage] = useState<PageLayout>(current ? draft.page : paper.page);
  const [note, setNote] = useState('');
  const [version, setVersion] = useState(paper.version);
  const [savedAs, setSavedAs] = useState<number | null>(null);
  const auto = useAutoSave({
    editor,
    enabled: paper.canSave,
    keep: () => keepDraft(paper.id, { baseVersion: version, doc: editor.getJSON(), page }),
    watch: [page],
  });
  const throwAway = useMutation({
    mutationFn: async () => {
      await auto.settle();
      await dropDraft(paper.id);
    },
    onSuccess: () => {
      editor.commands.setContent(paper.doc, { emitUpdate: false });
      setPage(paper.page);
      setCameBack(null);
      setWaiting(null);
      auto.forget();
      auto.resume();
    },
    onError: () => auto.resume(),
  });
  const bringBack = (kept: EditorDraft) => {
    editor.commands.setContent(kept.doc, { emitUpdate: false });
    setPage(kept.page);
    setWaiting(null);
    setCameBack(kept.savedAt);
    editor.commands.focus('end');
    // Kept again at once, now on the version open here.
    void keepDraft(paper.id, { baseVersion: version, doc: kept.doc, page: kept.page });
  };
  const save = useMutation({
    mutationFn: async () => {
      // No draft is kept after the version: the version holds the work (the server drops it).
      await auto.settle();
      return saveEditable(paper.id, {
        baseVersion: version,
        doc: editor.getJSON(),
        page,
        ...(note.trim() === '' ? {} : { note: note.trim() }),
      });
    },
    onError: () => auto.resume(),
    onSuccess: async (saved) => {
      setVersion(saved.version);
      setSavedAs(saved.version);
      setNote('');
      setCameBack(null);
      auto.forget();
      auto.resume();
      options.onSaved?.(saved.version);
      for (const key of ['document', 'preview', 'trail', 'card']) {
        await client.invalidateQueries({ queryKey: [key, paper.id] });
      }
    },
  });
  return {
    paper,
    editor,
    page,
    setPage,
    note,
    setNote,
    version,
    savedAs,
    save,
    auto: auto.state,
    cameBack,
    waiting,
    throwAway,
    bringBack,
  };
}
export type PaperSession = ReturnType<typeof usePaperSession>;

/** Unsaved work kept by auto-save: back by itself, or waiting because someone saved since. */
export function DraftNotes({ session }: { session: PaperSession }) {
  const { cameBack, waiting, throwAway, bringBack, version } = session;
  return (
    <>
      {cameBack !== null && (
        <div
          role="status"
          className="mt-4 flex flex-col gap-3 rounded-xl border-l-4 border-blue bg-card p-4 text-lg sm:flex-row sm:items-center"
        >
          <p className="flex-1">
            Your unsaved work from {draftTime(cameBack)} is back, just as you left it.
          </p>
          <button
            type="button"
            className={plain}
            disabled={throwAway.isPending}
            onClick={() => throwAway.mutate()}
          >
            Throw it away
          </button>
        </div>
      )}
      {waiting !== null && (
        <div
          role="status"
          className="mt-4 flex flex-col gap-3 rounded-xl border-l-4 border-amber bg-amber-tint p-4 text-lg"
        >
          <p>
            You have unsaved work from {draftTime(waiting.savedAt)}, written on version{' '}
            {waiting.baseVersion}. Someone has saved version {version} since. Bring your work back
            and look at <b>Writing and output</b>, then <b>The trace</b>, before you save, or throw
            it away.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={strong} onClick={() => bringBack(waiting)}>
              Bring my work back
            </button>
            <button
              type="button"
              className={plain}
              disabled={throwAway.isPending}
              onClick={() => throwAway.mutate()}
            >
              Throw it away
            </button>
          </div>
        </div>
      )}
      <Said error={throwAway.error} />
    </>
  );
}

/** The save row of a paper: its note and its button. */
export function SaveRow({ session, leave }: { session: PaperSession; leave?: boolean }) {
  const { paper, note, setNote, save, savedAs } = session;
  if (!paper.canSave) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1 text-lg font-semibold">
          What changed, in a few words (optional)
          <input
            className={field}
            value={note}
            maxLength={200}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <button
          type="button"
          className={strong}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? 'Saving…' : 'Save as a new version'}
        </button>
        {leave === true && (
          <Link to={`/documents/${paper.id}`} className={`${plain} grid place-items-center`}>
            Leave for now
          </Link>
        )}
      </div>
      <AutoSaveLine state={session.auto} />
      {savedAs !== null && !save.isPending && save.error === null && (
        <p role="status" className="text-lg text-green">
          Saved as version {savedAs}.
        </p>
      )}
      <Said error={save.error} />
    </div>
  );
}

/** One whole paper on a side: its title, its views (write, output, trace, trail) and its save. */
export function PaperSide({ session, heading }: { session: PaperSession; heading: ReactNode }) {
  const { paper, editor, page, setPage, version } = session;
  return (
    <div className="flex flex-col gap-3">
      {heading}
      {paper.warnings.length > 0 && (
        <ul
          role="status"
          className="rounded-xl border-l-4 border-amber bg-amber-tint p-3 text-base"
        >
          {paper.warnings.map((each) => (
            <li key={each}>{each}</li>
          ))}
        </ul>
      )}
      {!paper.canSave && (
        <p role="status" className="rounded-xl bg-hover p-3 text-lg">
          This is a stamped copy. It is read here, never changed.
        </p>
      )}
      <DraftNotes session={session} />
      <SideViews
        views={['write', 'output', 'trace', 'trail']}
        label={`What to show of ${paper.title}`}
        editor={editor}
        page={page}
        paperId={paper.id}
        title={paper.title}
        baseVersion={version}
        writing={
          <WordDesk editor={editor} page={page} onPage={setPage} pageLocked={!paper.canSave} />
        }
      />
      <SaveRow session={session} />
    </div>
  );
}

function SecondSession({
  paper,
  draft,
  onPickAnother,
}: {
  paper: EditorPaper;
  draft: EditorDraft | null;
  onPickAnother: () => void;
}) {
  const session = usePaperSession(paper, { draft });
  return (
    <PaperSide
      session={session}
      heading={
        <div className="flex flex-wrap items-center gap-x-3">
          <h2 className="text-2xl font-bold">
            <Link to={`/documents/${paper.id}`} className="underline">
              {paper.title}
            </Link>
          </h2>
          <span className="text-lg text-muted">version {session.version}</span>
          <button type="button" className="min-h-11 px-2 text-lg underline" onClick={onPickAnother}>
            Pick another paper
          </button>
        </div>
      }
    />
  );
}

/** The other paper of "Two papers": found by its title or its words, then opened for writing. */
export function SecondPaper({ besideId }: { besideId: string }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const found = useQuery({
    queryKey: ['two-papers-find', q],
    queryFn: () => fetchSearch(q, 1),
    enabled: picked === null && q.trim().length >= 2,
  });
  const opened = useQuery({
    queryKey: ['editable', picked],
    queryFn: () => fetchEditable(picked ?? ''),
    enabled: picked !== null,
    // As the editor itself: never an old copy of the paper.
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  // The person's own draft of it; if it cannot be read, the paper still opens as it was saved.
  const draft = useQuery({
    queryKey: ['draft', picked],
    queryFn: () => fetchDraft(picked ?? ''),
    enabled: picked !== null,
    gcTime: 0,
    retry: false,
  });
  if (picked !== null) {
    if (opened.isPending || draft.isPending || (!opened.isFetchedAfterMount && !opened.isError))
      return <Loading what="the other paper" />;
    if (opened.isError) {
      if (noSignal(opened.error)) return <NoSignal onRetry={() => void opened.refetch()} />;
      return (
        <Failed
          title="This paper could not be opened in the editor."
          hint={sentenceOf(opened.error) ?? 'Pick another paper.'}
          onRetry={() => setPicked(null)}
        />
      );
    }
    return (
      <SecondSession
        key={picked}
        paper={opened.data}
        draft={draft.data ?? null}
        onPickAnother={() => {
          setPicked(null);
          setQ('');
        }}
      />
    );
  }
  const hits = (found.data?.rows ?? []).filter(
    (hit) => hit.id !== besideId && hit.ext.toLowerCase() === 'docx',
  );
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-2xl font-bold">The other paper</h2>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Find the paper to write beside this one
        <input
          className={field}
          type="search"
          value={q}
          placeholder="Its title or words in it"
          onChange={(event) => setQ(event.target.value)}
        />
      </label>
      {q.trim().length < 2 ? (
        <p className="text-base text-muted">
          Type two letters or more. Only Word papers open in the editor.
        </p>
      ) : found.isPending ? (
        <Loading what="the papers" />
      ) : hits.length === 0 && !found.isError ? (
        <p className="text-lg">No Word paper you may open matches these words.</p>
      ) : (
        <ul aria-label="Papers found" className="flex flex-col gap-1">
          {hits.slice(0, 8).map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                className={`${plain} w-full text-left`}
                onClick={() => setPicked(hit.id)}
              >
                {hit.title}
                <span className="font-normal text-pencil">
                  {' '}
                  · {hit.business.code} · {hit.matter.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Said error={found.error} />
    </div>
  );
}
