import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchHistory, noSignal, type HistoryRow } from '../api';
import { officeTime } from '../time';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { plain } from '../ui/words';

/** What was done, in the words a person reads. An act the screen does not know yet shows as it is kept. */
const ACTS: Record<string, string> = {
  'office.business.manage': 'Kept the list of Businesses',
  'office.matter.create': 'Created a Matter',
  'office.matter.manage': 'Changed a Matter',
  'office.role.give': 'Gave or ended a role',
  'office.inbox.add': 'Dropped a file in the Inbox',
  'office.inbox.file': 'Filed or removed a file from the Inbox',
  'office.document.refile': 'Re-filed a paper',
  'office.document.edit': 'Saved a version or changed tags',
  'office.document.stamp': 'Marked a paper Final',
  'office.draft.delete': 'Deleted a draft',
  'office.revision.withdraw': 'Withdrew a stamped copy',
  'office.copy.make': 'Made a clean copy for outside',
  'office.register.add': 'Wrote, added to or struck a line of the register',
  'office.submission.record': 'Recorded where a final went',
};

/** One value of a change, short enough to read on a line. */
const said = (value: unknown): string => {
  if (value === null || value === undefined) return 'nothing';
  if (typeof value === 'string') return value.length > 60 ? `${value.slice(0, 57)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value).slice(0, 60);
};
function changeWords(change: HistoryRow['change']): string[] {
  const before = (change.before ?? {}) as Record<string, unknown>;
  const after = (change.after ?? {}) as Record<string, unknown>;
  const lines = Object.keys(after).map((key) =>
    key in before
      ? `${key}: ${said(before[key])} → ${said(after[key])}`
      : `${key}: ${said(after[key])}`,
  );
  for (const key of ['changeNote', 'onWhoseWord', 'fileName'] as const) {
    if (change[key] !== undefined && change[key] !== null)
      lines.push(`${key}: ${said(change[key])}`);
  }
  return lines;
}

/** The record of every act (law 9): who, the role used, when, and what changed. It only grows. */
export function HistoryScreen() {
  const [page, setPage] = useState(1);
  const found = useQuery({ queryKey: ['history', page], queryFn: () => fetchHistory(page) });
  const pages = Math.max(1, Math.ceil((found.data?.total ?? 0) / 25));

  return (
    <>
      <h1 className="font-display text-4xl">History</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Every act, newest first: who did it, in which role, and what changed. Nothing here can be
        edited or removed.
      </p>
      {found.isPending && <Loading what="the history" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed title="The history could not be loaded." onRetry={() => void found.refetch()} />
        ))}
      {found.data?.rows.length === 0 && <Empty title="Nothing has been done yet." />}
      <ul className="mt-5 flex flex-col gap-3">
        {found.data?.rows.map((row) => (
          <li key={row.id} className="rounded-2xl border-2 border-line bg-card px-5 py-3">
            <p className="text-lg">
              <span className="font-bold">{row.actor.name ?? 'Someone'}</span>{' '}
              <span className="text-muted">as {row.role}</span> · {ACTS[row.act] ?? row.act}
              {row.business !== null && (
                <span className="font-mono font-bold"> · {row.business.code}</span>
              )}
            </p>
            <p className="text-base text-muted">{officeTime(row.at)}</p>
            <ul className="mt-1 text-base">
              {changeWords(row.change).map((line) => (
                <li key={line} className="break-words">
                  {line}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <p className="mt-6 flex flex-wrap items-center gap-3 text-lg">
          <button
            type="button"
            className={plain}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Newer
          </button>
          Page {page} of {pages}
          <button
            type="button"
            className={plain}
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Older
          </button>
        </p>
      )}
    </>
  );
}
