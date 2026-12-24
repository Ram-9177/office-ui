import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  addRegisterLine,
  addToLine,
  fetchBusinesses,
  fetchRegister,
  noSignal,
  strikeLine,
  type Me,
  type RegisterLine,
} from '../api';
import { officeDay, officeToday } from '../time';
import { useCan, useLists } from '../ui/role';
import { Done, Empty, Failed, Loading, NoSignal } from '../ui/states';
import { field, plain, Said, strong } from '../ui/words';

type Direction = 'inward' | 'outward';
const WORDS: Record<Direction, { tab: string; who: string; day: string }> = {
  inward: { tab: 'Inward: what came in', who: 'Who it came from', day: 'The day it came' },
  outward: { tab: 'Outward: what went out', who: 'Who it went to', day: 'The day it went' },
};

/**
 * The registers: what came in and what went out. The app gives each line its number. A line is never
 * removed: a wrong one is struck, with the reason, and keeps its number.
 */
export function RegisterScreen({ me }: { me: Me }) {
  const can = useCan(me);
  const client = useQueryClient();
  const [direction, setDirection] = useState<Direction>('inward');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const found = useQuery({
    queryKey: ['register', direction, q, page],
    queryFn: () => fetchRegister({ page, direction, q }),
  });
  const again = () => void client.invalidateQueries({ queryKey: ['register'] });
  const pages = Math.max(1, Math.ceil((found.data?.total ?? 0) / 25));

  return (
    <>
      <h1 className="text-4xl font-bold">Register</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Every paper that came in or went out, numbered by the app. A wrong line is struck, never
        removed.
      </p>
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Which register">
        {(['inward', 'outward'] as const).map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={direction === each}
            className={direction === each ? strong : plain}
            onClick={() => {
              setDirection(each);
              setPage(1);
            }}
          >
            {WORDS[each].tab}
          </button>
        ))}
      </div>

      {can('office.register.add') && (
        <NewLine key={direction} me={me} direction={direction} onDone={again} />
      )}

      <form
        className="mt-6 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setQ(typed.trim());
          setPage(1);
        }}
      >
        <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-lg font-semibold">
          Look for a name, a subject or a number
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

      {found.isPending && <Loading what="the register" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed
            title="The register could not be loaded."
            onRetry={() => void found.refetch()}
            error={found.error}
          />
        ))}
      {found.data?.rows.length === 0 && (
        <Empty
          title={q === '' ? 'No line has been written in this register yet.' : 'No line matches.'}
          hint={
            q === ''
              ? 'A line is written when a paper comes in or goes out.'
              : 'Try fewer words, or the number alone.'
          }
        />
      )}
      <ul
        className="mt-5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-xs"
        aria-label="Lines of the register"
      >
        {found.data?.rows.map((line) => (
          <Line key={line.id} me={me} line={line} onDone={again} />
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

/** A new line, written by hand: for a paper that is not in the app, or before it is. */
function NewLine(props: { me: Me; direction: Direction; onDone: () => void }) {
  const { direction } = props;
  const lists = useLists();
  const businesses = useQuery({
    queryKey: ['businesses', 'open'],
    queryFn: () => fetchBusinesses('open'),
  });
  const today = officeToday(props.me.time);
  const [businessId, setBusinessId] = useState('');
  const [entryDate, setEntryDate] = useState(today);
  const [party, setParty] = useState('');
  const [subject, setSubject] = useState('');
  const [mode, setMode] = useState('hand');
  const [theirRef, setTheirRef] = useState('');
  const [keptAt, setKeptAt] = useState('');
  const [written, setWritten] = useState<RegisterLine | null>(null);
  const add = useMutation({
    mutationFn: () =>
      addRegisterLine({
        direction,
        businessId,
        entryDate,
        party,
        subject,
        mode,
        theirRef: theirRef.trim() === '' ? null : theirRef,
        dueDate: null,
        keptAt: keptAt.trim() === '' ? null : keptAt,
      }),
    onSuccess: (line) => {
      setWritten(line);
      setParty('');
      setSubject('');
      setTheirRef('');
      setKeptAt('');
      props.onDone();
    },
  });
  const ready = businessId !== '' && party.trim().length >= 2 && subject.trim().length >= 2;

  return (
    <details className="mt-5 rounded-2xl border border-line bg-card px-5">
      <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold">
        Write a new {direction} line
      </summary>
      <form
        className="grid gap-3 pb-5 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate();
        }}
      >
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Business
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
        <label className="flex flex-col gap-1 text-lg font-semibold">
          {WORDS[direction].day}
          <input
            type="date"
            className={field}
            max={today}
            value={entryDate}
            onChange={(event) => setEntryDate(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          {WORDS[direction].who}
          <input
            className={field}
            value={party}
            onChange={(event) => setParty(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Subject
          <input
            className={field}
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          How it travelled
          <select className={field} value={mode} onChange={(event) => setMode(event.target.value)}>
            {(lists.data?.modes ?? []).map((each) => (
              <option key={each.key} value={each.key}>
                {each.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Their reference number, if any
          <input
            className={field}
            value={theirRef}
            onChange={(event) => setTheirRef(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold md:col-span-2">
          Where the paper is kept, if it is on paper
          <input
            className={field}
            value={keptAt}
            onChange={(event) => setKeptAt(event.target.value)}
          />
        </label>
        <div className="flex flex-col gap-3 md:col-span-2">
          <Said error={add.error} />
          {written !== null && <Done>Written as {written.number}.</Done>}
          <button type="submit" className={strong} disabled={!ready || add.isPending}>
            Write the line and give it a number
          </button>
        </div>
      </form>
    </details>
  );
}

/** One line of a register, with what may still be added to it and how it is struck. */
export function Line(props: { me: Me; line: RegisterLine; onDone: () => void; short?: boolean }) {
  const { me, line } = props;
  const can = useCan(me);
  const [theirRef, setTheirRef] = useState(line.theirRef ?? '');
  const [proof, setProof] = useState(line.proof ?? '');
  const [reason, setReason] = useState('');
  const add = useMutation({
    mutationFn: () => addToLine(line.id, { theirRef, proof }),
    onSuccess: props.onDone,
  });
  const strike = useMutation({
    mutationFn: () => strikeLine(line.id, reason),
    onSuccess: props.onDone,
  });
  const struck = line.struck !== null;
  const mayStrike =
    !struck &&
    ((line.enteredBy.id === me.person.id && can('office.register.add')) ||
      can('office.register.strike'));

  return (
    <li className="px-5 py-4 hover:bg-hover/60">
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-lg">
        <span className={`font-mono font-bold ${struck ? 'line-through' : ''}`}>{line.number}</span>
        <span>{officeDay(line.entryDate)}</span>
        {line.business !== null && !props.short && (
          <span className="font-mono font-bold">{line.business.code}</span>
        )}
        {struck && <span className="font-bold text-red">Struck</span>}
      </p>
      <p className={`mt-1 text-lg ${struck ? 'line-through' : ''}`}>
        <span className="font-semibold">{line.party}</span>
        {!props.short && <> · {line.subject}</>}
      </p>
      <p className="text-base text-muted">
        {line.modeLabel}
        {line.takenBy !== null && ` · taken by ${line.takenBy}`}
        {line.theirRef !== null && ` · their number: ${line.theirRef}`}
        {line.revision !== null &&
          !props.short &&
          ` · Rev ${line.revision}, inside the office only`}
        {line.keptAt !== null && ` · kept at ${line.keptAt}`}
        {' · written by '}
        {line.enteredBy.name ?? 'someone'}
      </p>
      {line.proof !== null && <p className="text-base">Proof: {line.proof}</p>}
      {line.struck !== null && (
        <p className="mt-1 text-base font-semibold text-red">Struck: {line.struck.reason}</p>
      )}
      {line.documentId !== null && !props.short && (
        <p className="mt-1">
          <Link to={`/documents/${line.documentId}`} className="text-lg font-semibold underline">
            Open the paper
          </Link>
        </p>
      )}
      {!struck && can('office.register.add') && (
        <details className="mt-1">
          <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold">
            Add their number or the proof
          </summary>
          <div className="flex flex-col gap-3 pb-2">
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Their inward or tracking number
              <input
                className={field}
                value={theirRef}
                onChange={(event) => setTheirRef(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-lg font-semibold">
              The proof
              <input
                className={field}
                value={proof}
                onChange={(event) => setProof(event.target.value)}
              />
            </label>
            <Said error={add.error} />
            <button
              type="button"
              className={plain}
              disabled={add.isPending}
              onClick={() => add.mutate()}
            >
              Save on {line.number}
            </button>
          </div>
        </details>
      )}
      {mayStrike && (
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold">
            Strike this line
          </summary>
          <div className="flex flex-col gap-3 pb-2">
            <p className="text-base text-muted">
              It stays in the register, struck, and keeps its number.
            </p>
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Why is it struck?
              <input
                className={field}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <Said error={strike.error} />
            <button
              type="button"
              className={plain}
              disabled={strike.isPending || reason.trim().length < 3}
              onClick={() => strike.mutate()}
            >
              Strike {line.number}
            </button>
          </div>
        </details>
      )}
    </li>
  );
}
