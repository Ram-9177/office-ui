import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchHistory, noSignal, type HistoryRow } from '../api';
import { officeDay, officeTime } from '../time';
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
  'office.print.make': 'Printed with a code',
};

/**
 * History in the words a person reads (UAT, 20 Dec 2026: it showed userId, UTC times, fingerprints and
 * role codes). Ids and fingerprints are left out, times are India time, roles and rooms have their names.
 */
const LABELS: Record<string, string> = {
  role: 'Role',
  room: 'Room',
  title: 'Title',
  status: 'Status',
  docType: 'Kind of paper',
  startsAt: 'Starts',
  endsAt: 'Ends',
  pageCount: 'Pages',
  fileName: 'File name',
  name: 'File',
  reason: 'Why it went out',
  changeNote: 'What changed',
  onWhoseWord: 'On whose word',
  refNo: 'Reference number',
  number: 'Number',
  currentRevision: 'Current revision',
  mode: 'How it went',
  went: 'Register number',
  label: 'Revision',
  sentOn: 'Sent on',
  receiver: 'Received by',
};
const STATUSES: Record<string, string> = {
  draft: 'Draft',
  final: 'Final',
  record: 'Kept as it came',
  reference: 'Reference',
  legacy: 'Old file',
};
const MODES: Record<string, string> = {
  hand: 'By hand',
  post: 'By post',
  courier: 'By courier',
  email: 'By email',
  portal: 'On a portal',
};
const ROLES: Record<string, string> = {
  staff: 'Office staff',
  records_owner: 'Records owner',
  admin: 'Admin',
  chairman: 'Chairman',
  confidential_reader: 'Confidential room',
  chairman_mail_reader: "Chairman's mailbox",
};
const ROOMS: Record<string, string> = {
  working: 'Working',
  records: 'Records',
  library: 'Library',
  confidential: 'Confidential',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hidden = (key: string, value: unknown) =>
  key === 'id' ||
  key.endsWith('Id') ||
  key === 'fingerprint' ||
  (typeof value === 'string' && UUID.test(value));
const labelOf = (key: string) =>
  LABELS[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** One value of a change, short enough to read on a line. */
const said = (key: string, value: unknown): string => {
  if (value === null || value === undefined) return 'none';
  if (key === 'role' && typeof value === 'string') return ROLES[value] ?? value;
  if (key === 'room' && typeof value === 'string') return ROOMS[value] ?? value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return officeTime(value);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return officeDay(value);
  if (key === 'status' && typeof value === 'string') return STATUSES[value] ?? value;
  if (key === 'mode' && typeof value === 'string') return MODES[value] ?? value;
  if (key === 'docType' && typeof value === 'string')
    return value.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  if (key === 'reason' && typeof value === 'object') {
    const why = value as { pick?: string; note?: string };
    return why.note ? `${why.pick ?? ''} (${why.note})` : (why.pick ?? '');
  }
  if (key === 'size' && typeof value === 'number')
    return `${Math.max(1, Math.round(value / 1024))} KB`;
  if (typeof value === 'string') return value.length > 80 ? `${value.slice(0, 77)}…` : value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return JSON.stringify(value).slice(0, 60);
};

/**
 * Each line of a change as its heading and its words apart (22 Dec, Sri: the heading in bold, the words
 * plain). A value that did not change is not said.
 */
export function changeParts(change: HistoryRow['change']): [string, string][] {
  const before = (change.before ?? {}) as Record<string, unknown>;
  const after = (change.after ?? {}) as Record<string, unknown>;
  const lines: [string, string][] = [];
  for (const [key, value] of Object.entries(after)) {
    if (hidden(key, value)) continue;
    const was = before[key];
    if ((value === null || value === undefined) && (was === null || was === undefined)) continue;
    if (was !== null && was !== undefined && said(key, was) === said(key, value)) continue;
    lines.push([
      labelOf(key),
      was === null || was === undefined
        ? said(key, value)
        : `${said(key, was)} → ${said(key, value)}`,
    ]);
  }
  const rest = (from: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(from)) {
      if (key === 'before' || key === 'after' || hidden(key, value)) continue;
      if (value === null || value === undefined) continue;
      if (typeof value === 'object' && !Array.isArray(value) && key !== 'reason') {
        rest(value as Record<string, unknown>);
        continue;
      }
      lines.push([labelOf(key), said(key, value)]);
    }
  };
  rest(change);
  return lines;
}

export function changeWords(change: HistoryRow['change']): string[] {
  return changeParts(change).map(([label, words]) => `${label}: ${words}`);
}

/** What was done, in words; a role given and a role ended read apart. */
export function actWords(act: string, change: HistoryRow['change']): string {
  if (act === 'office.role.give') {
    const after = (change.after ?? {}) as Record<string, unknown>;
    return 'role' in after ? 'Gave a role' : 'Ended a role';
  }
  return ACTS[act] ?? act;
}

/** The record of every act (law 9): who, the role used, when, and what changed. It only grows. */
export function HistoryScreen() {
  const [page, setPage] = useState(1);
  const found = useQuery({ queryKey: ['history', page], queryFn: () => fetchHistory(page) });
  const pages = Math.max(1, Math.ceil((found.data?.total ?? 0) / 25));

  return (
    <>
      <h1 className="text-4xl font-bold">History</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Every act, newest first: who did it, in which role, and what changed. Nothing here can be
        edited or removed.
      </p>
      {found.isPending && <Loading what="the history" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed
            title="The history could not be loaded."
            onRetry={() => void found.refetch()}
            error={found.error}
          />
        ))}
      {found.data?.rows.length === 0 && (
        <Empty
          title="Nothing has been done yet."
          hint="Each act in the app is written here the moment it is done."
        />
      )}
      <ul className="mt-5 flex flex-col gap-3">
        {found.data?.rows.map((row) => (
          <li key={row.id} className="rounded-2xl border border-line bg-card px-5 py-3">
            <p className="text-lg">
              <span className="font-bold">{row.actor.name ?? 'Someone'}</span>{' '}
              <span className="text-muted">as {row.role}</span> · {actWords(row.act, row.change)}
              {row.business !== null && (
                <span className="font-mono font-bold"> · {row.business.code}</span>
              )}
            </p>
            <p className="text-base text-muted">{officeTime(row.at)}</p>
            <ul className="mt-1 text-base">
              {changeParts(row.change).map(([label, words]) => (
                <li key={`${label}:${words}`} className="break-words">
                  <span className="font-semibold">{label}:</span> {words}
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
