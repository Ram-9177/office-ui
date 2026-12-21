import type { ReactNode } from 'react';
import { noSignal, sentenceOf } from '../api';

/** The shared pieces of every screen: a field, two buttons, a card, and what a refused call says. */
export const field =
  'min-h-11 rounded-xl border border-edge bg-card px-3.5 text-lg text-ink shadow-xs focus:border-blue';
export const strong =
  'min-h-11 rounded-xl border border-press-hover bg-press px-5 text-lg font-semibold text-press-ink shadow-xs hover:bg-press-hover disabled:cursor-not-allowed disabled:ring-1 disabled:ring-line disabled:ring-inset disabled:bg-paper disabled:text-muted disabled:shadow-none';
/** The stamp: the one button that marks a paper Final. */
export const stampButton =
  'min-h-11 rounded-xl border border-accent bg-accent px-5 text-lg font-bold text-white hover:bg-card hover:text-accent disabled:cursor-not-allowed disabled:ring-1 disabled:ring-line disabled:ring-inset disabled:bg-paper disabled:text-muted disabled:shadow-none';
export const plain =
  'min-h-11 rounded-xl border border-line bg-card px-4 text-lg font-semibold text-ink hover:bg-hover disabled:cursor-not-allowed disabled:ring-1 disabled:ring-line disabled:ring-inset disabled:bg-paper disabled:text-muted disabled:shadow-none';

export const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="rounded-2xl border border-line bg-card p-5 shadow-xs">
    <h2 className="text-xl font-semibold">{title}</h2>
    <div className="mt-3 flex flex-col gap-3">{children}</div>
  </section>
);

/** What a failed call says: the API's own sentence when it gave one. */
export const Said = ({ error }: { error: unknown }) =>
  error === null || error === undefined ? null : (
    <p role="alert" className="rounded-xl bg-red-tint px-4 py-3 text-lg font-semibold text-red">
      {noSignal(error)
        ? 'No signal. The office server cannot be reached; nothing was changed.'
        : (sentenceOf(error) ??
          'This could not be done. Nothing was changed. Try again in a moment.')}
    </p>
  );

/** A number in Indian format: 2,28,460. */
export const indian = (n: number) => n.toLocaleString('en-IN');

/** A size in words a person reads: 20 KB, 1.4 MB. */
export function sizeWords(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
