import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  fetchBusinesses,
  fetchMatters,
  fetchOldFiles,
  fetchTwins,
  lookForOldFiles,
  mergeTwins,
  noSignal,
  refilePaper,
  type OldFile,
  type TwinGroup,
} from '../api';
import { Done, Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

/**
 * Old files, in three passes: copy the old folders into Legacy; the app lists each file there,
 * read only and searchable; then they are filed properly, one by one or many at once. And twins:
 * exactly the same file kept twice, merged by keeping one.
 */
export function OldFiles() {
  const client = useQueryClient();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const again = () => {
    void client.invalidateQueries({ queryKey: ['old-files'] });
    void client.invalidateQueries({ queryKey: ['twins'] });
  };
  return (
    <>
      <h1 className="text-4xl font-bold">Old files</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Copy the old folders into the Legacy library as they are. Here the app lists every file,
        reads its words (scans by OCR), and lets you file it properly. Nothing is renamed or lost.
      </p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-2">
        <Look onDone={again} />
        <FileMany
          chosen={chosen}
          onDone={() => {
            setChosen(new Set());
            again();
          }}
        />
      </div>
      <Listed chosen={chosen} setChosen={setChosen} />
      <Twins onDone={again} />
    </>
  );
}

function Look({ onDone }: { onDone: () => void }) {
  const businesses = useQuery({
    queryKey: ['businesses', 'open'],
    queryFn: () => fetchBusinesses('open'),
  });
  const [businessId, setBusinessId] = useState('');
  const look = useMutation({ mutationFn: () => lookForOldFiles(businessId), onSuccess: onDone });
  return (
    <Card title="Look in the Legacy library">
      <p className="text-lg">
        A folder named by a Business’s short code (like <span className="font-mono">SET</span>) goes
        to that Business. Every other file goes to the Business you pick here.
      </p>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Business for the rest
        <select
          className={field}
          value={businessId}
          onChange={(event) => setBusinessId(event.target.value)}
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
      <Said error={look.error} />
      {look.data !== undefined && (
        <Done>
          Listed {look.data.listed} new file{look.data.listed === 1 ? '' : 's'}; read the words of{' '}
          {look.data.read}
          {look.data.skipped > 0 &&
            `; ${look.data.skipped} left out (already listed, or a program file)`}
          . Scans and PDFs are read a few at a time: look again to read more.
        </Done>
      )}
      <button
        type="button"
        className={strong}
        disabled={businessId === '' || look.isPending}
        onClick={() => look.mutate()}
      >
        Look for old files
      </button>
    </Card>
  );
}

function Listed({
  chosen,
  setChosen,
}: {
  chosen: Set<string>;
  setChosen: (next: Set<string>) => void;
}) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const found = useQuery({
    queryKey: ['old-files', q, page],
    queryFn: () => fetchOldFiles(page, q),
  });
  const pages = Math.max(1, Math.ceil((found.data?.total ?? 0) / 50));
  const flip = (paper: OldFile) => {
    const next = new Set(chosen);
    if (next.has(paper.id)) next.delete(paper.id);
    else next.add(paper.id);
    setChosen(next);
  };

  return (
    <section aria-label="Old files waiting to be filed" className="mt-8">
      <h2 className="text-2xl">
        Waiting to be filed{found.data !== undefined && `: ${found.data.total}`}
      </h2>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setQ(typed.trim());
          setPage(1);
        }}
      >
        <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-lg font-semibold">
          Look for a folder or a name
          <input
            className={field}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <button type="submit" className={plain}>
          Look
        </button>
      </form>
      {found.isPending && <Loading what="the old files" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed
            title="The old files could not be loaded."
            onRetry={() => void found.refetch()}
            error={found.error}
          />
        ))}
      {found.data?.rows.length === 0 && (
        <Empty
          title={
            q === ''
              ? 'No old file is waiting. Copy old folders into Legacy, then look.'
              : 'No old file matches.'
          }
        />
      )}
      <ul className="mt-3 flex flex-col gap-2">
        {found.data?.rows.map((paper) => (
          <li
            key={paper.id}
            className="flex items-center gap-3 rounded-xl border border-line bg-card px-4 py-2"
          >
            <input
              type="checkbox"
              className="size-6 shrink-0"
              aria-label={`Pick ${paper.title}`}
              checked={chosen.has(paper.id)}
              onChange={() => flip(paper)}
            />
            <span className="font-mono font-bold">{paper.businessCode}</span>
            <Link
              to={`/documents/${paper.id}`}
              className="min-w-0 flex-1 text-lg break-words underline"
            >
              {paper.title}.{paper.ext}
            </Link>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <p className="mt-4 flex flex-wrap items-center gap-3 text-lg">
          <button
            type="button"
            className={plain}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Back
          </button>
          Page {page} of {pages}
          <button
            type="button"
            className={plain}
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            More
          </button>
        </p>
      )}
    </section>
  );
}

/** Files every picked old file into one Matter, one at a time, and says which could not go. */
function FileMany({ chosen, onDone }: { chosen: Set<string>; onDone: () => void }) {
  const businesses = useQuery({
    queryKey: ['businesses', 'open'],
    queryFn: () => fetchBusinesses('open'),
  });
  const [businessId, setBusinessId] = useState('');
  const matters = useQuery({
    queryKey: ['matters', businessId],
    queryFn: () => fetchMatters(businessId),
    enabled: businessId !== '',
  });
  const [matterId, setMatterId] = useState('');
  const [room, setRoom] = useState<'records' | 'library'>('records');
  const [report, setReport] = useState<{ filed: number; refused: string[] } | null>(null);
  const file = useMutation({
    mutationFn: async () => {
      let filed = 0;
      const refused: string[] = [];
      for (const id of chosen) {
        try {
          await refilePaper(id, { matterId, room });
          filed += 1;
        } catch (err) {
          const said = (err as { response?: { data?: { error?: string } } }).response?.data?.error;
          refused.push(said ?? 'One file could not be filed.');
        }
      }
      return { filed, refused };
    },
    onSuccess: (done) => {
      setReport(done);
      onDone();
    },
  });

  return (
    <Card title="File the picked files">
      <p className="text-lg">
        {chosen.size === 0 ? 'Pick old files in the list below.' : `${chosen.size} picked.`}
      </p>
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
          onChange={(event) => setMatterId(event.target.value)}
        >
          <option value="">Pick the Matter</option>
          {(matters.data?.rows ?? []).map((each) => (
            <option key={each.id} value={each.id}>
              {each.title}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Room
        <select
          className={field}
          value={room}
          onChange={(event) => setRoom(event.target.value as 'records' | 'library')}
        >
          <option value="records">Records</option>
          <option value="library">Library</option>
        </select>
      </label>
      {report !== null && (
        <div role="status" className="text-lg">
          <p className="font-semibold text-green">Filed {report.filed}.</p>
          {report.refused.map((each, i) => (
            <p key={i} className="font-semibold text-red">
              {each}
            </p>
          ))}
        </div>
      )}
      <Said error={file.error} />
      <button
        type="button"
        className={strong}
        disabled={chosen.size === 0 || matterId === '' || file.isPending}
        onClick={() => file.mutate()}
      >
        File {chosen.size === 0 ? 'them' : chosen.size} into this Matter
      </button>
    </Card>
  );
}

function Twins({ onDone }: { onDone: () => void }) {
  const twins = useQuery({ queryKey: ['twins'], queryFn: fetchTwins });
  return (
    <section aria-label="Duplicate files" className="mt-10">
      <h2 className="text-2xl">Duplicate files: the same file kept twice</h2>
      <p className="mt-1 max-w-2xl text-lg text-muted">
        Keep one, and put the others aside. A record or a paper with stamped copies is never put
        aside: keep that one.
      </p>
      {twins.isPending && <Loading what="the duplicate files" />}
      {twins.isError && (
        <Failed
          title="The duplicate files could not be loaded."
          onRetry={() => void twins.refetch()}
          error={twins.error}
        />
      )}
      {twins.data?.rows.length === 0 && (
        <Empty title="✓ No duplicate files. Every file is kept once." />
      )}
      <ul className="mt-3 flex flex-col gap-4">
        {twins.data?.rows.map((group) => (
          <TwinCard key={group.fingerprint} group={group} onDone={onDone} />
        ))}
      </ul>
    </section>
  );
}

function TwinCard({ group, onDone }: { group: TwinGroup; onDone: () => void }) {
  const best = group.papers.find((each) => !each.mayPutAside) ?? group.papers[0];
  const [keepId, setKeepId] = useState(best?.id ?? '');
  const aside = group.papers.filter((each) => each.id !== keepId && each.mayPutAside);
  const blocked = group.papers.filter((each) => each.id !== keepId && !each.mayPutAside);
  const merge = useMutation({
    mutationFn: () =>
      mergeTwins(
        keepId,
        aside.map((each) => each.id),
      ),
    onSuccess: onDone,
  });
  return (
    <li className="rounded-2xl border border-line bg-card px-5 py-4">
      <fieldset>
        <legend className="text-lg font-bold">Keep which one?</legend>
        {group.papers.map((paper) => (
          <label key={paper.id} className="flex min-h-12 items-center gap-3 text-lg">
            <input
              type="radio"
              className="size-6 shrink-0"
              name={`keep-${group.fingerprint}`}
              checked={keepId === paper.id}
              onChange={() => setKeepId(paper.id)}
            />
            <span className="min-w-0 break-words">
              <span className="font-mono font-bold">{paper.businessCode}</span> ›{' '}
              {paper.matterTitle} › {paper.title}.{paper.ext}
              {!paper.mayPutAside && (
                <span className="font-semibold"> (record or stamped: never put aside)</span>
              )}
            </span>
          </label>
        ))}
      </fieldset>
      {blocked.length > 0 && (
        <p className="mt-2 text-base font-semibold text-red">
          Keep the record or stamped paper: it cannot be put aside.
        </p>
      )}
      <Said error={merge.error} />
      <button
        type="button"
        className={plain}
        disabled={aside.length === 0 || blocked.length > 0 || merge.isPending}
        onClick={() => merge.mutate()}
      >
        Keep this one, put {aside.length} aside
      </button>
    </li>
  );
}
