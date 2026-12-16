import type { Editor } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { noSignal, sentenceOf } from '../api';

/** How long after the last key the draft is kept. */
export const AUTOSAVE_AFTER_MS = 2_000;
/** How long to wait before trying again after a draft could not be kept. */
export const AUTOSAVE_RETRY_MS = 15_000;

export type AutoSaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: string }
  | { kind: 'failed'; why: string };

/**
 * Auto-save (Sri, 16 Dec 2026): keeps the person's draft a moment after they stop typing, or change the
 * page or the title. One save at a time; a change made during a save is kept by the next one. A draft
 * that could not be kept is tried again by itself. `settle` stops what is waiting and waits for what is
 * on its way, so a version saved next is never followed by an older draft.
 */
export function useAutoSave(options: {
  editor: Editor;
  enabled: boolean;
  keep: () => Promise<{ savedAt: string }>;
  /** Other things that count as a change: the page, the title. */
  watch: readonly unknown[];
}) {
  const [state, setState] = useState<AutoSaveState>({ kind: 'idle' });
  const keep = useRef(options.keep);
  keep.current = options.keep;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const stopped = useRef(false);

  const run = useCallback((): Promise<void> => {
    if (stopped.current) return Promise.resolve();
    if (flight.current !== null) {
      again.current = true;
      return flight.current;
    }
    setState({ kind: 'saving' });
    flight.current = keep
      .current()
      .then(
        (kept) => setState({ kind: 'saved', at: kept.savedAt }),
        (err: unknown) => {
          setState({
            kind: 'failed',
            why: noSignal(err)
              ? 'there is no signal'
              : (sentenceOf(err) ?? 'the server did not answer'),
          });
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void run(), AUTOSAVE_RETRY_MS);
        },
      )
      .finally(() => {
        flight.current = null;
        if (again.current) {
          again.current = false;
          void run();
        }
      });
    return flight.current;
  }, []);

  const soon = useCallback(() => {
    if (!options.enabled || stopped.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), AUTOSAVE_AFTER_MS);
  }, [options.enabled, run]);

  useEffect(() => {
    options.editor.on('update', soon);
    return () => {
      options.editor.off('update', soon);
    };
  }, [options.editor, soon]);

  // The page or the title changed: the first look is not a change.
  const watched = JSON.stringify(options.watch);
  const seen = useRef(watched);
  useEffect(() => {
    if (seen.current === watched) return;
    seen.current = watched;
    soon();
  }, [watched, soon]);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  /** Stop what waits, and wait for a save on its way. Auto-save stays off until `resume`. */
  const settle = useCallback(async () => {
    stopped.current = true;
    clearTimeout(timer.current);
    again.current = false;
    if (flight.current !== null) await flight.current.catch(() => undefined);
  }, []);
  const resume = useCallback(() => {
    stopped.current = false;
  }, []);
  const forget = useCallback(() => setState({ kind: 'idle' }), []);

  return { state, settle, resume, forget };
}

const timeOf = (at: string) =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(at));

/** One quiet line under the paper: what auto-save has done. */
export function AutoSaveLine({ state }: { state: AutoSaveState }) {
  const words =
    state.kind === 'saving'
      ? 'Keeping your draft…'
      : state.kind === 'saved'
        ? `Draft kept at ${timeOf(state.at)}. Only you see it. It becomes a version when you save one.`
        : state.kind === 'failed'
          ? `Your draft could not be kept: ${state.why}. It tries again by itself; keep this page open.`
          : 'What you type is kept as your draft a few seconds after you stop.';
  return (
    <p
      role="status"
      className={`mt-3 text-base ${state.kind === 'failed' ? 'font-semibold text-red' : 'text-muted'}`}
    >
      {words}
    </p>
  );
}

export { timeOf as draftTime };
