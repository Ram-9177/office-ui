import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileUp, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  attachScan,
  createMatter,
  dropFile,
  fetchBusinesses,
  fetchInbox,
  fetchMatters,
  fetchSyncStatus,
  fileArrival,
  lookInVault,
  lookupPrint,
  noSignal,
  removeArrival,
  runSyncTick,
  saveArrival,
  sentenceOf,
  suggestAiTags,
  type Arrival,
  type Looked,
  type Me,
  type Paper,
} from '../api';
import { officeTime } from '../time';
import { OnlyYou } from '../ui/marks';
import { holds, useCan, useLists, useRole } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, sizeWords, strong } from '../ui/words';

/** What a look in the shared account found, in words. Nothing found says so. */
function lookedWords(seen: Looked): string {
  const parts = [
    seen.arrived > 0 && `${seen.arrived} new in the Inbox`,
    seen.changed > 0 && `${seen.changed} saved again before filing`,
    seen.left > 0 && `${seen.left} taken out of the Inbox folder`,
    seen.versions > 0 &&
      `${seen.versions} new version${seen.versions === 1 ? '' : 's'} of working papers`,
    seen.strays > 0 &&
      `${seen.strays} file${seen.strays === 1 ? '' : 's'} saved by hand in Working, not known to the app`,
    seen.read > 0 &&
      `the words of ${seen.read} paper${seen.read === 1 ? '' : 's'} read again for search`,
    seen.missing > 0 &&
      `${seen.missing} working file${seen.missing === 1 ? '' : 's'} missing from the vault`,
  ].filter((each): each is string => typeof each === 'string');
  return parts.length === 0 ? 'Nothing new in the shared account.' : `Found: ${parts.join('; ')}.`;
}

/**
 * The Inbox (the plan, "The six screens"): everything new lands here first. Drop a file, check what the
 * app suggests, and file it under its Business and Matter.
 */
export function InboxScreen({ me }: { me: Me }) {
  const can = useCan(me);
  const client = useQueryClient();
  const [keepPrivate, setKeepPrivate] = useState(false);
  const [said, setSaid] = useState<{ name: string; ok: boolean; words: string }[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState<string | null>(null);
  // What was filed in this sitting stays in view, with the way to its paper, after it leaves the list.
  const [filed, setFiled] = useState<Paper[]>([]);
  const waiting = useQuery({ queryKey: ['inbox'], queryFn: () => fetchInbox('waiting') });
  // The look into the Microsoft account covers the whole office: a role for one Business is not offered it.
  const wholeOffice = useRole(me)?.businessId == null;
  const syncStatus = useQuery({
    queryKey: ['sync-status'],
    queryFn: fetchSyncStatus,
    enabled: can('office.inbox.view') && wholeOffice,
  });
  const again = () => {
    void client.invalidateQueries({ queryKey: ['inbox'] });
    void client.invalidateQueries({ queryKey: ['sync-status'] });
  };

  const drop = useMutation({
    mutationFn: async (files: File[]) => {
      const results: { name: string; ok: boolean; words: string }[] = [];
      // One at a time, so that each file gets its own answer.
      for (const file of files) {
        try {
          await dropFile(file, keepPrivate);
          results.push({ name: file.name, ok: true, words: 'It is in the Inbox.' });
        } catch (error) {
          results.push({
            name: file.name,
            ok: false,
            words: noSignal(error)
              ? 'No signal. It was not taken.'
              : (sentenceOf(error) ?? 'It could not be taken. Try again.'),
          });
        }
      }
      return results;
    },
    onSuccess: (results) => {
      setSaid(results);
      again();
    },
  });
  const look = useMutation({ mutationFn: lookInVault, onSuccess: again });
  const sync = useMutation({ mutationFn: runSyncTick, onSuccess: again });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-bold">Inbox</h1>
        {can('office.inbox.add') && (
          <Link to="/write" className={`${strong} grid place-items-center`}>
            Write a new paper
          </Link>
        )}
      </div>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Everything new lands here first. Check the title and the tags, then file it. The same file
        is never taken twice.
      </p>

      {can('office.inbox.add') && (
        <div className="mt-6 grid max-w-4xl gap-5 lg:grid-cols-2">
          <Card title="Drop a file">
            <label
              className={`${strong} flex cursor-pointer items-center justify-center gap-3 ${drop.isPending ? 'opacity-60' : ''}`}
            >
              <FileUp className="size-6" aria-hidden="true" />
              {drop.isPending ? 'Taking the file…' : 'Choose files from this computer'}
              <input
                type="file"
                multiple
                className="sr-only"
                disabled={drop.isPending}
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])];
                  event.target.value = '';
                  if (files.length > 0) drop.mutate(files);
                }}
              />
            </label>
            <label className="flex min-h-11 items-center gap-3 text-lg">
              <input
                type="checkbox"
                className="size-6 shrink-0"
                checked={keepPrivate}
                onChange={(event) => setKeepPrivate(event.target.checked)}
              />
              Keep it to myself until it is filed
            </label>
            <ul className="flex flex-col gap-2" aria-live="polite">
              {said.map((each, n) => (
                <li
                  key={`${each.name}-${n}`}
                  className={`rounded-xl px-4 py-3 text-lg ${each.ok ? 'bg-green-tint text-green' : 'bg-red-tint text-red'}`}
                >
                  <span className="font-semibold">{each.name}:</span> {each.words}
                </li>
              ))}
            </ul>
          </Card>
          {wholeOffice && (
            <Card title="Saved from Word or Excel?">
              <p className="text-base text-muted">
                A file saved straight into the office's Microsoft account shows here within a
                minute. The app looks by itself; press below to look now.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className={`${plain} flex items-center justify-center gap-3`}
                  disabled={look.isPending || sync.isPending}
                  onClick={() => look.mutate()}
                >
                  <RefreshCw className="size-6" aria-hidden="true" />
                  Look in the Microsoft account
                </button>
                <button
                  type="button"
                  className={`${plain} flex items-center justify-center gap-2`}
                  disabled={sync.isPending || look.isPending}
                  onClick={() => sync.mutate()}
                >
                  Bring in Word saves now
                </button>
              </div>
              {syncStatus.data !== undefined && syncStatus.data.rooms.length > 0 && (
                <p className="text-sm font-semibold text-muted">
                  Synced:{' '}
                  {syncStatus.data.rooms
                    .map((r) => `${r.room} (${officeTime(r.checkedAt)})`)
                    .join(' · ')}
                </p>
              )}
              {(sync.data ?? look.data) !== undefined && (
                <p role="status" className="text-lg font-semibold">
                  {lookedWords((sync.data ?? look.data)!)}
                </p>
              )}
              <Said error={look.error ?? sync.error} />
            </Card>
          )}
        </div>
      )}

      {filed.length > 0 && (
        <ul className="mt-8 flex max-w-4xl flex-col gap-2" aria-live="polite">
          {filed.map((paper) => (
            <li
              key={paper.id}
              className="rounded-xl bg-green-tint px-4 py-3 text-lg font-semibold text-green"
            >
              <span aria-hidden="true">✓ </span>
              Filed as “{paper.title}”.{' '}
              <Link to={`/documents/${paper.id}`} className="underline">
                Open the paper
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-2xl">Waiting to be filed</h2>
      {waiting.isPending && <Loading what="the Inbox" />}
      {waiting.isError &&
        (noSignal(waiting.error) ? (
          <NoSignal onRetry={() => void waiting.refetch()} />
        ) : (
          <Failed
            title="The Inbox could not be loaded."
            onRetry={() => void waiting.refetch()}
            error={waiting.error}
          />
        ))}
      {waiting.data?.rows.length === 0 && (
        <Empty
          title="✓ Nothing is waiting. The Inbox is clear."
          hint="New files, scans and Word saves land here first."
        />
      )}
      <ul className="mt-3 flex flex-col gap-4">
        {waiting.data?.rows.map((arrival) => (
          <li key={arrival.id} className="rounded-2xl border border-line bg-card p-5">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-xl font-bold break-words">{arrival.name}</p>
                <p className="text-base text-muted">
                  {sizeWords(arrival.size)} ·{' '}
                  {arrival.arrivedBy === null
                    ? 'saved on the shared account'
                    : `dropped by ${arrival.arrivedBy.name ?? 'someone'}`}{' '}
                  · {officeTime(arrival.arrivedAt)}
                </p>
                {arrival.private && (
                  <p className="mt-1">
                    <OnlyYou />
                  </p>
                )}
                {arrival.suggested.sameAs !== undefined && (
                  <p className="mt-2 rounded-xl bg-amber-tint px-4 py-2 text-base font-semibold text-amber">
                    This same file is already filed. Remove it from the Inbox.
                  </p>
                )}
                {arrival.suggested.printCode !== undefined && (
                  <p className="mt-2 rounded-xl bg-green-tint px-4 py-2 text-base font-semibold text-green">
                    This scan carries print code{' '}
                    <span className="font-mono">{arrival.suggested.printCode}</span>. Attach it onto
                    the stamped copy it belongs to.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={plain}
                  onClick={() => void saveArrival(arrival.id, arrival.name)}
                >
                  Open it
                </button>
                {can('office.scan.attach') && (
                  <button
                    type="button"
                    className={arrival.suggested.printCode !== undefined ? strong : plain}
                    aria-expanded={scanOpen === arrival.id}
                    onClick={() => {
                      setScanOpen(scanOpen === arrival.id ? null : arrival.id);
                      setOpen(null);
                    }}
                  >
                    {scanOpen === arrival.id ? 'Not now' : 'Attach as signed scan'}
                  </button>
                )}
                {can('office.inbox.file') && (
                  <button
                    type="button"
                    className={arrival.suggested.printCode !== undefined ? plain : strong}
                    aria-expanded={open === arrival.id}
                    onClick={() => {
                      setOpen(open === arrival.id ? null : arrival.id);
                      setScanOpen(null);
                    }}
                  >
                    {open === arrival.id ? 'Not now' : 'File it'}
                  </button>
                )}
              </div>
            </div>
            {scanOpen === arrival.id && (
              <AttachScanForm
                arrival={arrival}
                onAttached={(paper) => {
                  setFiled((before) => [paper, ...before]);
                  setScanOpen(null);
                  again();
                }}
              />
            )}
            {open === arrival.id && (
              <FilingForm
                me={me}
                arrival={arrival}
                onRemoved={again}
                onFiled={(paper) => {
                  setFiled((before) => [paper, ...before]);
                  setOpen(null);
                  again();
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Attaches a scanned signed paper from the Inbox back onto the stamped copy it belongs to. */
function AttachScanForm({
  arrival,
  onAttached,
}: {
  arrival: Arrival;
  onAttached: (paper: Paper) => void;
}) {
  const detected = arrival.suggested.printCode ?? '';
  const [code, setCode] = useState(detected);
  const [handChanges, setHandChanges] = useState(false);
  const [note, setNote] = useState('');
  const match = useQuery({
    queryKey: ['print-lookup', code.trim()],
    queryFn: () => lookupPrint(code.trim()),
    enabled: code.trim().length >= 12,
    retry: false,
  });
  const attach = useMutation({
    mutationFn: () =>
      attachScan(arrival.id, {
        ...(code.trim() === '' ? {} : { code: code.trim() }),
        handChanges,
        note: note.trim() === '' ? null : note.trim(),
      }),
    onSuccess: (done) => onAttached(done.document),
  });

  return (
    <form
      className="mt-5 flex flex-col gap-4 border-t-2 border-line pt-5"
      onSubmit={(event) => {
        event.preventDefault();
        attach.mutate();
      }}
    >
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Print code on the scanned page
        <input
          className={`${field} font-mono`}
          value={code}
          placeholder="Detected from QR, or type the code"
          onChange={(event) => setCode(event.target.value)}
        />
      </label>
      {match.data !== undefined && (
        <div className="rounded-xl border border-line bg-paper p-4 text-base">
          <p className="font-semibold">
            Matches “{match.data.document.title}” · Rev {match.data.revision.label} (
            {match.data.business.code} · {match.data.matter.title ?? 'Matter'})
          </p>
          {match.data.newerFinalExists && match.data.currentRevision !== null && (
            <p className="mt-1 font-semibold text-amber">
              A newer final exists: Rev {match.data.currentRevision.label}. This scan still attaches
              to Rev {match.data.revision.label}.
            </p>
          )}
        </div>
      )}
      <label className="flex min-h-11 items-center gap-3 text-lg">
        <input
          type="checkbox"
          className="size-6 shrink-0"
          checked={handChanges}
          onChange={(event) => setHandChanges(event.target.checked)}
        />
        Was anything changed by hand on the paper?
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Note on the signed scan (if any)
        <input
          className={field}
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <Said error={attach.error} />
      <button
        type="submit"
        className={strong}
        disabled={attach.isPending || (detected === '' && code.trim() === '')}
      >
        {attach.isPending ? 'Attaching scan…' : 'Attach to this stamped copy'}
      </button>
    </form>
  );
}

/** The one act of filing: where it goes, what it is called, and what it is. */
function FilingForm(props: {
  me: Me;
  arrival: Arrival;
  onFiled: (paper: Paper) => void;
  onRemoved: () => void;
}) {
  const { me, arrival } = props;
  const lists = useLists();
  const businesses = useQuery({
    queryKey: ['businesses', 'open'],
    queryFn: () => fetchBusinesses('open'),
  });
  const [businessId, setBusinessId] = useState(arrival.suggested.businessId ?? '');
  const matters = useQuery({
    queryKey: ['matters', businessId, 'open'],
    queryFn: () => fetchMatters(businessId, 'open'),
    enabled: businessId !== '',
  });
  const [matterId, setMatterId] = useState('');
  const [newMatter, setNewMatter] = useState('');
  const [room, setRoom] = useState('working');
  const [title, setTitle] = useState(arrival.suggested.title ?? '');
  const [docType, setDocType] = useState('letter');
  const [party, setParty] = useState('');
  const [docDate, setDocDate] = useState(arrival.suggested.docDate ?? '');
  const [refNo, setRefNo] = useState('');
  const [reason, setReason] = useState('');
  const NEW = 'new';

  const suggest = useMutation({
    mutationFn: () => suggestAiTags(arrival.id),
    onSuccess: (tag) => {
      if (tag.title !== '') setTitle(tag.title);
      if (tag.docType !== '') setDocType(tag.docType);
      if (tag.businessId !== null) setBusinessId(tag.businessId);
      if (tag.matterId !== null) setMatterId(tag.matterId);
      if (tag.party !== null) setParty(tag.party);
      if (tag.docDate !== null) setDocDate(tag.docDate);
      if (tag.refNo !== null) setRefNo(tag.refNo);
    },
  });

  const file = useMutation({
    mutationFn: async () => {
      // A Matter that is not there yet is created first, by the same person, in the same press.
      const into =
        matterId === NEW
          ? (await createMatter(businessId, { title: newMatter, kind: 'project' })).id
          : matterId;
      return fileArrival(arrival.id, {
        matterId: into,
        room,
        title,
        docType,
        party: party === '' ? null : party,
        docDate: docDate === '' ? null : docDate,
        refNo: refNo === '' ? null : refNo,
      });
    },
    onSuccess: props.onFiled,
  });
  const remove = useMutation({
    mutationFn: () => removeArrival(arrival.id, reason),
    onSuccess: props.onRemoved,
  });

  const rooms = (lists.data?.rooms ?? []).filter(
    (each) => each.key !== 'confidential' || holds(me, 'office.confidential.open'),
  );
  const ready =
    businessId !== '' &&
    title.trim() !== '' &&
    (matterId === NEW ? newMatter.trim() !== '' : matterId !== '');

  return (
    <form
      className="mt-5 grid gap-4 border-t-2 border-line pt-5 lg:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        file.mutate();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-2">
        <button
          type="button"
          className={plain}
          disabled={suggest.isPending}
          onClick={() => suggest.mutate()}
        >
          {suggest.isPending ? 'Reading file…' : 'Suggest tags'}
        </button>
        {suggest.data !== undefined && (
          <span className="text-base font-semibold text-muted">
            Suggested ({suggest.data.source}) — review below before saving.
          </span>
        )}
      </div>
      <Said error={suggest.error} />
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Business
        <select
          className={field}
          value={businessId}
          onChange={(event) => {
            setBusinessId(event.target.value);
            setMatterId('');
          }}
        >
          <option value="">Pick the Business</option>
          {(businesses.data?.rows ?? [])
            .filter((each) => each.mayEnter)
            .map((each) => (
              <option key={each.id} value={each.id}>
                {each.code} · {each.name}
              </option>
            ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Matter
        <select
          className={field}
          value={matterId}
          disabled={businessId === ''}
          onChange={(event) => setMatterId(event.target.value)}
        >
          <option value="">Pick the Matter</option>
          {(matters.data?.rows ?? []).map((each) => (
            <option key={each.id} value={each.id}>
              {each.title}
            </option>
          ))}
          <option value={NEW}>A new Matter…</option>
        </select>
      </label>
      {matterId === NEW && (
        <label className="flex flex-col gap-1 text-lg font-semibold lg:col-span-2">
          Title of the new Matter
          <input
            className={field}
            value={newMatter}
            onChange={(event) => setNewMatter(event.target.value)}
          />
        </label>
      )}

      <fieldset className="lg:col-span-2">
        <legend className="text-lg font-semibold">Room</legend>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          {rooms.map((each) => (
            <label
              key={each.key}
              className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border-2 px-4 py-3 ${room === each.key ? 'border-ink bg-paper' : 'border-line'}`}
            >
              <input
                type="radio"
                name={`room-${arrival.id}`}
                className="mt-1 size-5 shrink-0"
                checked={room === each.key}
                onChange={() => setRoom(each.key)}
              />
              <span>
                <span className="block text-lg font-semibold">{each.label}</span>
                <span className="text-base text-muted">{each.says}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1 text-lg font-semibold lg:col-span-2">
        Title of the paper
        <input
          className={field}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={120}
          aria-describedby={`title-says-${arrival.id}`}
        />
        <span id={`title-says-${arrival.id}`} className="text-base font-normal text-muted">
          Say what the paper is. No “final”, no “v3”: Final is a stamp, and the app keeps every
          version.
        </span>
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Kind of paper
        <select
          className={field}
          value={docType}
          onChange={(event) => setDocType(event.target.value)}
        >
          {(lists.data?.docTypes ?? []).map((each) => (
            <option key={each.key} value={each.key}>
              {each.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Date of the paper
        <input
          type="date"
          className={field}
          value={docDate}
          onChange={(event) => setDocDate(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        From or to (the party)
        <input className={field} value={party} onChange={(event) => setParty(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Reference number
        <input className={field} value={refNo} onChange={(event) => setRefNo(event.target.value)} />
      </label>

      <div className="flex flex-col gap-3 lg:col-span-2">
        <Said error={file.error} />
        <button type="submit" className={strong} disabled={file.isPending || !ready}>
          {file.isPending ? 'Filing…' : 'File this paper'}
        </button>
      </div>

      <details className="lg:col-span-2">
        <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold">
          It is not an office paper: remove it
        </summary>
        <div className="mt-2 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Why is it not being filed?
            <input
              className={field}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <Said error={remove.error} />
          <button
            type="button"
            className={plain}
            disabled={remove.isPending || reason.trim().length < 3}
            onClick={() => remove.mutate()}
          >
            Remove it from the Inbox
          </button>
        </div>
      </details>
    </form>
  );
}
