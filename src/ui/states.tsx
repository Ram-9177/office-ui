import { CloudOff, Inbox, LoaderCircle, TriangleAlert } from 'lucide-react';
import { isAxiosError } from 'axios';
import { useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router';

/**
 * The four states every screen has besides its own: loading, empty, failed and no signal.
 * Each says in words what is happening and what the person can do; none relies on colour alone.
 *
 * `page` says the state is the whole screen, not a part under a screen's own heading. Its title is
 * then the screen's heading, so that every screen has exactly one.
 */
interface Whole {
  page?: boolean;
}

function State(
  props: Whole & {
    icon: ReactNode;
    title: string;
    hint?: string;
    children?: ReactNode;
    role?: 'status' | 'alert';
  },
) {
  const Title = props.page === true ? 'h1' : 'p';

  return (
    <div
      role={props.role ?? 'status'}
      className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-14 text-center"
    >
      <span className="text-muted" aria-hidden="true">
        {props.icon}
      </span>
      <Title className={props.page === true ? 'font-display text-3xl' : 'text-xl font-semibold'}>
        {props.title}
      </Title>
      {props.hint !== undefined && <p className="text-base text-muted">{props.hint}</p>}
      {props.children}
    </div>
  );
}

const big = 'min-h-11 rounded-xl px-6 text-lg font-semibold';

export const Loading = ({ what, page }: Whole & { what: string }) => (
  <State
    page={page}
    icon={<LoaderCircle className="size-10 animate-spin" />}
    title={`Loading ${what}…`}
  />
);

export const Empty = ({ title, hint, page }: Whole & { title: string; hint?: string }) => (
  <State page={page} icon={<Inbox className="size-10" />} title={title} hint={hint} />
);

/** The server said this person's role does not open it (403): not a failure, and no retry helps. */
export const notYours = (error: unknown) => isAxiosError(error) && error.response?.status === 403;

export function Failed(
  props: Whole & {
    title?: string;
    hint?: string;
    onRetry?: () => void;
    retryWords?: string;
    /** What went wrong. A refusal for the role (403) is told as such, with the way home (21 Dec). */
    error?: unknown;
  },
) {
  if (notYours(props.error)) {
    return (
      <State
        page={props.page}
        icon={<TriangleAlert className="size-10" />}
        title="This page is not part of your role."
        hint="Nothing is wrong. Go to the start page, or ask the admin if your work needs this page."
      >
        <Link
          to="/"
          className={`${big} inline-flex items-center border border-press-hover bg-press text-press-ink hover:bg-press-hover`}
        >
          Go to the start page
        </Link>
      </State>
    );
  }
  return (
    <State
      page={props.page}
      role="alert"
      icon={<TriangleAlert className="size-10" />}
      title={props.title ?? 'This could not be loaded.'}
      hint={props.hint ?? 'Nothing was changed. Try again in a moment.'}
    >
      {props.onRetry !== undefined && (
        <button
          type="button"
          onClick={props.onRetry}
          className={`${big} border border-press-hover bg-press text-press-ink hover:bg-press-hover`}
        >
          {props.retryWords ?? 'Try again'}
        </button>
      )}
    </State>
  );
}

/**
 * A finished act, told the Kitchen's way (21 Dec): a ✓ and plain words, in green, read out by screen
 * readers. The words carry the meaning; the mark and the colour only help.
 */
export function Done({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      role="status"
      className={`w-fit rounded-lg bg-mint px-3 py-1.5 text-lg font-semibold text-mint-ink ${className ?? ''}`.trim()}
    >
      <span aria-hidden="true">✓ </span>
      {children}
    </p>
  );
}

export function NoSignal({ onRetry, page }: Whole & { onRetry?: () => void }) {
  return (
    <State
      page={page}
      role="alert"
      icon={<CloudOff className="size-10" />}
      title="No signal."
      hint="The office server cannot be reached from here. What you see may be old. Nothing you did was lost."
    >
      {onRetry !== undefined && (
        <button
          type="button"
          onClick={onRetry}
          className={`${big} border border-press-hover bg-press text-press-ink hover:bg-press-hover`}
        >
          Try again
        </button>
      )}
    </State>
  );
}

const subscribe = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
};

/** Is this device connected to any network at all? It changes by itself when the signal comes and goes. */
export const useOnline = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );

/** The wall screen: for display only, read from five metres. No menu, and nothing to press. */
export const WallFrame = ({ title, children }: { title: string; children: ReactNode }) => (
  <main className="flex min-h-dvh flex-col gap-8 bg-night p-12 text-card">
    <h1 className="font-display text-6xl tracking-tight">{title}</h1>
    <div className="text-4xl leading-snug">{children}</div>
  </main>
);
