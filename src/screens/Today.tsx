import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  FilePen,
  Inbox,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { fetchToday, noSignal, type Me, type Today } from '../api';
import { officeDay, officeTime } from '../time';
import { useCan } from '../ui/role';
import { Failed, Loading, NoSignal } from '../ui/states';
import { indian, strong } from '../ui/words';

/**
 * The morning page (Batch 17), as a dashboard since 6 December: what the Chairman, and anyone who reads the office's papers, needs at
 * the start of the day, without opening a Business or a Matter. One box to ask; then what falls due,
 * what came in, what went out in the office's name, and what changed, each a line that opens its paper.
 */
export function TodayScreen({ me }: { me: Me }) {
  const can = useCan(me);
  const today = useQuery({ queryKey: ['today'], queryFn: fetchToday, refetchInterval: 60_000 });
  const navigate = useNavigate();
  const [asked, setAsked] = useState('');
  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (asked.trim().length >= 2) void navigate(`/search?ai=${encodeURIComponent(asked.trim())}`);
  };
  // The same words at any hour (16 Dec, Sri): the office works at all hours, so nothing here follows the clock.
  const greeting = 'Welcome';

  // How a person is called: the first name, or the title with the name after it ("Dr Iyer").
  const words = (me.person.name ?? '').trim().split(/\s+/);
  const titled = /^(dr|mr|mrs|ms|prof|sri|smt|shri)\.?$/i.test(words[0] ?? '') && words.length > 1;
  const firstName = (titled ? words.slice(0, 2).join(' ') : words[0]) ?? '';
  const data = today.data;
  const tiles: {
    id: string;
    label: string;
    count: number;
    note: string;
    icon: LucideIcon;
    tone: string;
  }[] =
    data === undefined
      ? []
      : [
          {
            id: 'falls-due',
            label: 'Falls due this week',
            count:
              data.totals?.fallsDueThisWeek ??
              data.fallsDue.filter((each) => each.daysLeft <= 7).length,
            note: `${data.totals?.fallsDue ?? data.fallsDue.length} in the next 30 days`,
            icon: CalendarClock,
            tone: 'text-amber bg-amber-tint',
          },
          {
            id: 'came-in',
            label: 'Came in',
            count: data.totals?.cameIn ?? data.cameIn.length,
            note: 'in the last two days',
            icon: ArrowDownLeft,
            tone: 'text-blue bg-blue-tint',
          },
          {
            id: 'went-out',
            label: 'Went out',
            count: data.totals?.wentOut ?? data.wentOut.length,
            note: 'in the office’s name this week',
            icon: ArrowUpRight,
            tone: 'text-green bg-green-tint',
          },
          {
            id: 'changed',
            label: 'Changed',
            count: data.totals?.changed ?? data.changed.length,
            note: 'papers in the last two days',
            icon: FilePen,
            tone: 'text-stamp bg-stamp-tint',
          },
        ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-base text-muted">
            {officeDay(
              new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
                new Date(me.time.now),
              ),
            )}
          </p>
          <h1 className="text-3xl font-bold">
            {greeting}
            {firstName.length > 0 && `, ${firstName}`}
          </h1>
          {data !== undefined && <p className="mt-1 text-lg text-muted">{waitsToday(data)}</p>}
        </div>
        {can('office.inbox.view') && (
          <Link to="/inbox" className={`${strong} inline-flex items-center gap-2`}>
            <Inbox className="size-4" aria-hidden="true" />
            Open the Inbox
          </Link>
        )}
      </div>

      {can('office.search.use') && (
        <form
          onSubmit={ask}
          className="mt-5 flex items-center gap-2 rounded-2xl border border-line bg-card p-2 pl-4 shadow-xs focus-within:border-blue"
        >
          <Sparkles className="size-5 shrink-0 text-blue" aria-hidden="true" />
          <label className="min-w-0 flex-1">
            <span className="sr-only">Ask for any paper, mail or promise</span>
            <input
              value={asked}
              onChange={(e) => setAsked(e.target.value)}
              placeholder="Ask for any paper, mail or promise — “the lease we sent the Collector”"
              className="min-h-11 w-full bg-transparent text-lg outline-none"
            />
          </label>
          <button type="submit" className={`${strong} flex items-center gap-2`}>
            <Sparkles className="size-4" aria-hidden="true" />
            Find
          </button>
        </form>
      )}

      {today.isPending ? (
        <div className="mt-8">
          <Loading what="today's page" />
        </div>
      ) : today.isError ? (
        <div className="mt-8">
          {noSignal(today.error) ? (
            <NoSignal onRetry={() => void today.refetch()} />
          ) : (
            <Failed
              title="Today's page could not be loaded."
              onRetry={() => void today.refetch()}
              error={today.error}
            />
          )}
        </div>
      ) : (
        <>
          {(today.data.leftOpen?.length ?? 0) > 0 && (
            <section
              aria-label="Left open by you"
              className="mt-6 rounded-2xl border border-amber/40 bg-amber-tint p-4"
            >
              <h2 className="text-xl font-semibold text-amber">Left open by you</h2>
              <p className="text-base">
                You opened these to work on and left no closing note. Say what you did, so the next
                person knows.
              </p>
              <ol className="mt-2">
                {today.data.leftOpen?.map((each) => (
                  <Line key={each.id} mark={officeTime(each.openedAt)} sub="opened" urgent>
                    <Link
                      to={`/documents/${each.id}`}
                      className="inline-flex min-h-11 items-center font-semibold text-blue hover:underline"
                    >
                      {each.title}
                    </Link>
                    <span className="text-base text-muted"> · write the closing note there</span>
                  </Line>
                ))}
              </ol>
            </section>
          )}

          <ul aria-label="At a glance" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map((tile) => (
              <li key={tile.id}>
                <a
                  href={`#${tile.id}`}
                  className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-card p-4 shadow-xs hover:border-blue"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-base font-medium text-muted">{tile.label}</span>
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-lg ${tile.tone}`}
                    >
                      <tile.icon className="size-4" aria-hidden="true" />
                    </span>
                  </span>
                  <span className="text-3xl font-bold">{indian(tile.count)}</span>
                  <span className="text-sm text-muted">{tile.note}</span>
                </a>
              </li>
            ))}
          </ul>

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <Ledger
              id="falls-due"
              title="Falls due"
              empty="Nothing in the registers falls due in the next 30 days."
            >
              {today.data.fallsDue.map((each) => (
                <Line
                  key={each.id}
                  mark={`${officeDay(each.due)}`}
                  sub={
                    each.daysLeft === 0
                      ? 'today'
                      : `in ${each.daysLeft} day${each.daysLeft === 1 ? '' : 's'}`
                  }
                  urgent={each.daysLeft <= 7}
                >
                  <Link
                    to="/register"
                    className="inline-flex min-h-11 items-center font-semibold text-blue hover:underline"
                  >
                    {each.subject}
                  </Link>
                  <br />
                  <span className="text-base text-muted">
                    {each.party} · {each.number}
                  </span>
                </Line>
              ))}
            </Ledger>
            <Ledger id="came-in" title="Came in" empty="Nothing came in during the last two days.">
              {today.data.cameIn.map((each) => (
                <Line key={each.id} mark={officeTime(each.at)}>
                  <Link
                    to={`/documents/${each.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue hover:underline"
                  >
                    {each.title}
                  </Link>
                  <br />
                  <span className="text-base text-muted">
                    {[each.party, each.business, each.by === null ? null : `filed by ${each.by}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Line>
              ))}
            </Ledger>
            <Ledger
              id="went-out"
              title="Went out in the office's name"
              empty="Nothing went out in the last week."
            >
              {today.data.wentOut.map((each) => (
                <Line key={each.id} mark={officeTime(each.at)}>
                  <b>{each.subject}</b>
                  <br />
                  <span className="text-base text-muted">
                    To {each.party} · {each.number}
                    {each.by !== null && ` · sent by ${each.by}`}
                  </span>
                </Line>
              ))}
            </Ledger>
            <Ledger id="changed" title="Changed" empty="No paper changed in the last two days.">
              {today.data.changed.map((each) => (
                <Line key={each.id} mark={officeTime(each.at)}>
                  <Link
                    to={`/documents/${each.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue hover:underline"
                  >
                    {each.title}
                  </Link>
                  {each.final !== null && (
                    <span className="ml-2 inline-block -rotate-3 rounded-sm border-2 border-stamp px-1.5 font-stamp text-sm font-bold text-stamp uppercase">
                      Final
                    </span>
                  )}
                  <br />
                  <span className="text-base text-muted">
                    {[
                      each.by ?? 'Not known',
                      each.role ?? 'role not chosen',
                      each.how === 'word' ? 'in Word' : each.how === 'ai' ? 'with the AI' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Line>
              ))}
            </Ledger>
          </div>
        </>
      )}
    </div>
  );
}

function Ledger({
  id,
  title,
  empty,
  children,
}: {
  id: string;
  title: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <section
      id={id}
      aria-label={title}
      className="scroll-mt-24 rounded-2xl border border-line bg-card p-5 shadow-xs"
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {children.length === 0 ? (
        <p className="mt-3 text-base text-muted">{empty}</p>
      ) : (
        <ol className="mt-2">{children}</ol>
      )}
    </section>
  );
}

function Line({
  mark,
  sub,
  urgent = false,
  children,
}: {
  mark: string;
  sub?: string;
  urgent?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-t sm:grid-cols-[8.5rem_minmax(0,1fr)] border-line py-2.5 text-lg first:border-t-0">
      <span className={`text-sm font-semibold ${urgent ? 'text-red' : 'text-muted'}`}>
        {mark}
        {sub !== undefined && <span className="block">{sub}</span>}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/**
 * One line under the greeting: what waits for this person today (21 Dec, Sri: friendly, the Kitchen's
 * way), from the numbers the server sent.
 */
function waitsToday(data: Today): string {
  const due =
    data.totals?.fallsDueThisWeek ?? data.fallsDue.filter((each) => each.daysLeft <= 7).length;
  const open = data.leftOpen?.length ?? 0;
  if (due === 0 && open === 0) return '✓ Nothing falls due this week, and no paper is left open.';
  const parts: string[] = [];
  if (due > 0) parts.push(`${due} ${due === 1 ? 'falls' : 'fall'} due this week`);
  if (open > 0)
    parts.push(
      open === 1
        ? '1 paper you opened waits for a closing note'
        : `${open} papers you opened wait for a closing note`,
    );
  return parts.join(' · ');
}
