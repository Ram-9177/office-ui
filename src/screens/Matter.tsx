import { VoiceNotes } from './PaperMore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FileText } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  changeMatter,
  closeMatter,
  fetchMatter,
  fetchMatters,
  fetchPapers,
  mergeMatter,
  noSignal,
  reopenMatter,
  type Me,
  type Paper,
} from '../api';
import { officeTime } from '../time';
import { ResearchCheckMark, roomWords, StateMark } from '../ui/marks';
import { useCan } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

const ROOM_ORDER = ['working', 'records', 'library', 'confidential', 'legacy'];
const ROOM_SAYS: Record<string, string> = {
  working: 'Drafts the office is still writing. Pencil: one living file each.',
  records: 'Papers kept as they came. Ink: never changed.',
  library: 'Reference and research.',
  confidential: 'Only the people named for this room see these.',
  legacy: 'Old files, brought in as they were.',
};

/** One Matter in full: its papers, room by room (the plan, "The six screens": Matter). */
export function MatterScreen({ me }: { me: Me }) {
  const { id = '' } = useParams();
  const can = useCan(me);
  const matter = useQuery({ queryKey: ['matter', id], queryFn: () => fetchMatter(id) });
  const papers = useQuery({ queryKey: ['papers', id], queryFn: () => fetchPapers(id) });

  if (matter.isPending || papers.isPending) return <Loading page what="the Matter" />;
  if (matter.isError || papers.isError) {
    const error = matter.error ?? papers.error;
    return noSignal(error) ? (
      <NoSignal page onRetry={() => void matter.refetch()} />
    ) : (
      <Failed page title="This Matter could not be opened." hint="It may not be open to you." />
    );
  }
  const it = matter.data;
  const byRoom = new Map<string, Paper[]>();
  for (const paper of papers.data.rows) {
    byRoom.set(paper.room, [...(byRoom.get(paper.room) ?? []), paper]);
  }

  return (
    <>
      <p className="text-lg">
        <Link to="/businesses" className="font-semibold underline">
          Businesses
        </Link>{' '}
        ›{' '}
        <Link to={`/businesses/${it.business.id}`} className="font-semibold underline">
          {it.business.name}
        </Link>
      </p>
      <h1 className="mt-2 text-4xl font-bold">{it.title}</h1>
      <p className="mt-1 text-lg text-muted">
        {it.kind === 'standing' ? 'A standing Matter: it never ends.' : 'A project Matter.'}
      </p>
      {it.state === 'closed' && (
        <p className="mt-3 rounded-xl bg-red-tint px-4 py-3 text-lg font-semibold text-red">
          Closed: {it.closedReason}. Its papers stay, read-only.
        </p>
      )}
      {it.state === 'merged' && it.mergedInto !== null && (
        <p className="mt-3 rounded-xl bg-amber-tint px-4 py-3 text-lg font-semibold text-amber">
          This Matter was merged into another one.{' '}
          <Link to={`/matters/${it.mergedInto}`} className="underline">
            Open that Matter
          </Link>
        </p>
      )}

      {papers.data.rows.length === 0 && (
        <Empty
          title="No paper is filed here yet."
          hint="Drop a file in the Inbox and file it under this Matter."
        />
      )}
      {ROOM_ORDER.filter((room) => byRoom.has(room)).map((room) => (
        <section key={room} aria-label={roomWords(room)} className="mt-8">
          <h2 className="text-2xl">{roomWords(room)}</h2>
          <p className="text-base text-muted">{ROOM_SAYS[room]}</p>
          <ul className="mt-3 flex flex-col gap-3">
            {(byRoom.get(room) ?? []).map((paper) => (
              <li key={paper.id}>
                <Link
                  to={`/documents/${paper.id}`}
                  className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-card px-5 py-3 hover:border-ink"
                >
                  <FileText className="size-7 shrink-0 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="block font-display text-xl leading-snug">{paper.title}</span>
                    <span className="text-base text-muted">
                      {paper.docTypeLabel} · .{paper.ext} · changed {officeTime(paper.updatedAt)}
                    </span>
                  </span>
                  <StateMark paper={paper} />
                  <ResearchCheckMark checked={paper.checked} room={paper.room} />
                  <ChevronRight className="size-6 shrink-0 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {can('office.document.view') && <VoiceNotes matterId={it.id} />}

      {it.state === 'open' && can('office.inbox.view') && (
        <p className="mt-8">
          <Link to="/inbox" className={`${strong} inline-flex items-center`}>
            Drop a file in the Inbox
          </Link>
        </p>
      )}
      {can('office.matter.manage') && it.state !== 'merged' && (
        <KeepTheMatter matter={it} businessId={it.business.id} />
      )}
    </>
  );
}

/** The records owner's hands on a Matter: rename, close, reopen, and merge twins. */
function KeepTheMatter(props: {
  matter: { id: string; title: string; state: string };
  businessId: string;
}) {
  const { matter, businessId } = props;
  const client = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState(matter.title);
  const [reason, setReason] = useState('');
  const [into, setInto] = useState('');
  const others = useQuery({
    queryKey: ['matters', businessId, 'open'],
    queryFn: () => fetchMatters(businessId, 'open'),
  });
  const done = () => {
    void client.invalidateQueries({ queryKey: ['matter', matter.id] });
    void client.invalidateQueries({ queryKey: ['matters', businessId] });
  };
  const rename = useMutation({
    mutationFn: () => changeMatter(matter.id, { title }),
    onSuccess: done,
  });
  const close = useMutation({ mutationFn: () => closeMatter(matter.id, reason), onSuccess: done });
  const reopen = useMutation({ mutationFn: () => reopenMatter(matter.id), onSuccess: done });
  const merge = useMutation({
    mutationFn: () => mergeMatter(matter.id, into),
    onSuccess: () => {
      done();
      void navigate(`/matters/${into}`);
    },
  });

  return (
    <div className="mt-10 grid max-w-4xl gap-5 lg:grid-cols-2">
      <Card title="Rename this Matter">
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Title
          <input
            className={field}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <p className="text-base text-muted">Its folder and its papers follow the new title.</p>
        <Said error={rename.error} />
        <button
          type="button"
          className={plain}
          disabled={rename.isPending || title.trim() === '' || title === matter.title}
          onClick={() => rename.mutate()}
        >
          Save the new title
        </button>
      </Card>

      {matter.state === 'open' ? (
        <Card title="Close this Matter">
          <p className="text-base text-muted">
            A closed Matter leaves the pick lists. Its papers stay, read-only and searchable.
          </p>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Why is it being closed?
            <input
              className={field}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <Said error={close.error} />
          <button
            type="button"
            className={plain}
            disabled={close.isPending || reason.trim().length < 3}
            onClick={() => close.mutate()}
          >
            Close the Matter
          </button>
        </Card>
      ) : (
        <Card title="Reopen this Matter">
          <Said error={reopen.error} />
          <button
            type="button"
            className={plain}
            disabled={reopen.isPending}
            onClick={() => reopen.mutate()}
          >
            Reopen the Matter
          </button>
        </Card>
      )}

      <Card title="Merge into its twin">
        <p className="text-base text-muted">
          When two Matters turn out to be the same, merge this one into the other. Its papers and
          their history follow.
        </p>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Merge into
          <select className={field} value={into} onChange={(event) => setInto(event.target.value)}>
            <option value="">Pick the Matter to keep</option>
            {(others.data?.rows ?? [])
              .filter((each) => each.id !== matter.id)
              .map((each) => (
                <option key={each.id} value={each.id}>
                  {each.title}
                </option>
              ))}
          </select>
        </label>
        <Said error={merge.error} />
        <button
          type="button"
          className={plain}
          disabled={merge.isPending || into === ''}
          onClick={() => merge.mutate()}
        >
          Merge this Matter into it
        </button>
      </Card>
    </div>
  );
}
