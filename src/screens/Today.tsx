import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { fetchToday, noSignal, type Me } from '../api';
import { officeDay, officeTime } from '../time';
import { useCan } from '../ui/role';
import { Failed, Loading, NoSignal } from '../ui/states';

/**
 * The morning page (Batch 17): what the Chairman, and anyone who reads the office's papers, needs at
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
    if (asked.trim().length >= 2) void navigate(`/search?q=${encodeURIComponent(asked.trim())}`);
  };
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date(me.time.now)),
  );
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="-mx-4 -my-5 min-h-[calc(100dvh-3.5rem)] bg-ledger px-4 pt-6 pb-24 text-pen md:-mx-14 md:-my-8 md:px-14 md:py-10">
      <h1 className="font-ledger text-4xl font-bold">{greeting}</h1>
      {can('office.search.use') && (
        <form
          onSubmit={ask}
          className="mt-5 flex max-w-3xl items-center gap-2 rounded-md border-2 border-pen bg-sheet px-3"
        >
          <Search className="size-5 shrink-0 text-pencil" aria-hidden="true" />
          <label className="min-w-0 flex-1">
            <span className="sr-only">Ask for any paper, mail or promise</span>
            <input
              value={asked}
              onChange={(e) => setAsked(e.target.value)}
              placeholder="Ask for any paper, mail or promise — “the lease we sent the Collector”"
              className="min-h-12 w-full bg-transparent text-lg outline-none"
            />
          </label>
          <button
            type="submit"
            className="flex min-h-11 items-center gap-2 rounded-md bg-stamp px-4 font-bold text-sheet"
          >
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
            />
          )}
        </div>
      ) : (
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          {(today.data.leftOpen?.length ?? 0) > 0 && (
            <section
              aria-label="Left open by you"
              className="rounded-sm border-2 border-amber bg-amber-tint p-4 shadow-sm lg:col-span-2"
            >
              <h2 className="font-ledger text-2xl font-bold">Left open by you</h2>
              <p className="text-base">
                You opened these to work on and left no closing note. Say what you did, so the next
                person knows.
              </p>
              <ol className="mt-2">
                {today.data.leftOpen?.map((each) => (
                  <Line key={each.id} mark={officeTime(each.openedAt)} sub="opened" urgent>
                    <Link to={`/documents/${each.id}`} className="font-semibold underline">
                      {each.title}
                    </Link>
                    <span className="text-base text-pencil"> · write the closing note there</span>
                  </Line>
                ))}
              </ol>
            </section>
          )}
          <Ledger title="Falls due" empty="Nothing in the registers falls due in the next 30 days.">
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
                <Link to="/register" className="font-semibold underline">
                  {each.subject}
                </Link>
                <br />
                <span className="text-base text-pencil">
                  {each.party} · {each.number}
                </span>
              </Line>
            ))}
          </Ledger>
          <Ledger title="Came in" empty="Nothing came in during the last two days.">
            {today.data.cameIn.map((each) => (
              <Line key={each.id} mark={officeTime(each.at)}>
                <Link to={`/documents/${each.id}`} className="font-semibold underline">
                  {each.title}
                </Link>
                <br />
                <span className="text-base text-pencil">
                  {[each.party, each.business, each.by === null ? null : `filed by ${each.by}`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </Line>
            ))}
          </Ledger>
          <Ledger title="Went out in the office's name" empty="Nothing went out in the last week.">
            {today.data.wentOut.map((each) => (
              <Line key={each.id} mark={officeTime(each.at)}>
                <b>{each.subject}</b>
                <br />
                <span className="text-base text-pencil">
                  To {each.party} · {each.number}
                  {each.by !== null && ` · sent by ${each.by}`}
                </span>
              </Line>
            ))}
          </Ledger>
          <Ledger title="Changed" empty="No paper changed in the last two days.">
            {today.data.changed.map((each) => (
              <Line key={each.id} mark={officeTime(each.at)}>
                <Link to={`/documents/${each.id}`} className="font-semibold underline">
                  {each.title}
                </Link>
                {each.final !== null && (
                  <span className="ml-2 inline-block -rotate-3 rounded-sm border-2 border-stamp px-1.5 font-stamp text-sm font-bold text-stamp uppercase">
                    Final
                  </span>
                )}
                <br />
                <span className="text-base text-pencil">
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
      )}
    </div>
  );
}

function Ledger({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <section aria-label={title} className="rounded-sm border border-ruled bg-sheet p-4 shadow-sm">
      <h2 className="font-ledger text-2xl font-bold">{title}</h2>
      {children.length === 0 ? (
        <p className="mt-3 text-base text-pencil">{empty}</p>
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
    <li className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-t border-ruled py-2.5 text-lg">
      <span
        className={`font-stamp text-sm font-bold uppercase ${urgent ? 'text-rule' : 'text-pencil'}`}
      >
        {mark}
        {sub !== undefined && <span className="block">{sub}</span>}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}
