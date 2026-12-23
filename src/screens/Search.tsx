import { useMutation, useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { askOffice, fetchSearch, findWithAi, noSignal, sentenceOf, type Me } from '../api';
import { officeDay, officeTime } from '../time';
import { PaperBadges } from '../ui/marks';
import { useCan } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { field, plain, Said, strong } from '../ui/words';

/** A snippet as the server gave it, with the words that matched made strong. Never read as HTML. */
export function marked(snippet: string): ReactNode[] {
  return snippet.split(/⟦|⟧/).map((piece, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="bg-amber-tint font-bold text-ink">
        {piece}
      </mark>
    ) : (
      piece
    ),
  );
}

/**
 * Search: one box over the papers and the registers. A paper is found by its title, its tags and the
 * words inside its file. Only what the person may open is found, and counted.
 */
export function SearchScreen({ me }: { me: Me }) {
  const can = useCan(me);
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const exact = params.get('exact') === 'true';
  const mailPage = Math.max(1, Number(params.get('mailPage') ?? '1') || 1);
  const [typed, setTyped] = useState(q);
  const [exactTyped, setExactTyped] = useState(exact);
  // The box at the top of every screen leads here with what was typed in it.
  useEffect(() => setTyped(q), [q]);
  // From Today or the top bar: a question for the AI search, run as the screen opens.
  const aiAsked = (params.get('ai') ?? '').trim();
  const found = useQuery({
    queryKey: ['search', q, page, exact, mailPage],
    queryFn: () => fetchSearch(q, page, { exact, mailPage }),
    enabled: q.length >= 2,
  });
  const pages = Math.max(1, Math.ceil((found.data?.total ?? 0) / 20));
  const kept = (more: Record<string, string>) => ({
    q,
    ...(exact ? { exact: 'true' } : {}),
    ...more,
  });
  const goTo = (next: number) => setParams(kept({ page: String(next) }));
  const goToMail = (next: number) =>
    setParams(kept({ page: String(page), mailPage: String(next) }));

  return (
    <>
      <h1 className="text-4xl font-bold">Search</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Ask the AI in your own words, or look for exact words below. Both look in every version of
        every paper, in the registers and in the mails you may open.
      </p>

      {can('office.search.use') && <AiSearch initial={aiAsked} />}

      <h2 className="mt-8 text-2xl font-bold">Search the words</h2>
      <p className="mt-1 text-base text-muted">
        Names, tags, summaries and the words inside. Tick “Exact words only” to find them letter for
        letter.
      </p>
      <form
        role="search"
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setParams(
            typed.trim() === ''
              ? {}
              : { q: typed.trim(), ...(exactTyped ? { exact: 'true' } : {}) },
          );
        }}
      >
        <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-lg font-semibold">
          What are you looking for?
          <input
            type="search"
            className={field}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-lg">
          <input
            type="checkbox"
            className="size-6"
            checked={exactTyped}
            onChange={(event) => setExactTyped(event.target.checked)}
          />
          Exact words only
        </label>
        <button type="submit" className={strong} disabled={typed.trim().length < 2}>
          Search
        </button>
      </form>

      {q.length >= 2 && found.isPending && <Loading what="the results" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed
            title="The search could not be done."
            hint={sentenceOf(found.error)}
            onRetry={() => void found.refetch()}
            error={found.error}
          />
        ))}

      {found.data !== undefined && (
        <>
          <h2 className="mt-8 text-2xl">
            {found.data.total === 0
              ? 'No paper matches'
              : `${found.data.total} paper${found.data.total === 1 ? '' : 's'}`}
          </h2>
          {found.data.total === 0 &&
            found.data.register.total === 0 &&
            (found.data.mail?.total ?? 0) === 0 && (
              <Empty
                title={`Nothing found for “${q}”.`}
                hint="Try fewer words, or another spelling. The words inside PDFs and scans are not read yet: look for those by title."
              />
            )}
          <ul
            className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-xs"
            aria-label="Papers found"
          >
            {found.data.rows.map((hit) => (
              <li key={hit.id} className="px-5 py-4 hover:bg-hover/60">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Link
                    to={`/documents/${hit.id}`}
                    className="inline-flex min-h-11 items-center text-xl font-semibold text-blue hover:underline"
                  >
                    {hit.title}
                  </Link>
                </div>
                <div className="mt-2">
                  <PaperBadges
                    business={hit.business.code}
                    matter={hit.matter.title}
                    room={hit.room}
                    status={hit.status}
                    revision={hit.currentRevision}
                    tags={[hit.docTypeLabel, hit.party, hit.refNo]}
                  />
                </div>
                <p className="mt-1 text-sm text-muted">
                  .{hit.ext} · changed {officeDay(hit.updatedAt.slice(0, 10))}
                </p>
                {hit.summary !== undefined && hit.summary !== null && (
                  <p className="mt-2 text-lg">{hit.summary}</p>
                )}
                {hit.wordsRead === false && (
                  <p className="mt-2 text-base text-muted">
                    Its words are not read yet: found by its name, its tags or OneDrive's own
                    search.
                  </p>
                )}
                {hit.snippet !== null && (
                  <p className="mt-2 text-lg break-words">… {marked(hit.snippet)} …</p>
                )}
                {hit.versions !== undefined && hit.versions.length > 0 && (
                  <details className="mt-2">
                    <summary className="min-h-11 cursor-pointer text-lg font-semibold">
                      Found in {hit.versions.length} version{hit.versions.length === 1 ? '' : 's'}
                    </summary>
                    <ul className="mt-1 flex flex-col gap-2">
                      {hit.versions.map((version) => (
                        <li key={version.n} className="rounded-xl bg-paper px-4 py-2 text-base">
                          <b>Version {version.n}</b> · {officeTime(version.savedAt)}
                          {version.by !== null && ` · ${version.by}`}
                          {version.role !== null && ` · ${version.role}`}
                          {version.summary !== null && (
                            <span className="block">{version.summary}</span>
                          )}
                          {version.snippet !== null && (
                            <span className="block break-words">… {marked(version.snippet)} …</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <p className="mt-6 flex flex-wrap items-center gap-3 text-lg">
              <button
                type="button"
                className={plain}
                disabled={page <= 1}
                onClick={() => goTo(page - 1)}
              >
                Back
              </button>
              Page {page} of {pages}
              <button
                type="button"
                className={plain}
                disabled={page >= pages}
                onClick={() => goTo(page + 1)}
              >
                More
              </button>
            </p>
          )}

          {found.data.register.total > 0 && (
            <section aria-label="Lines of the registers found" className="mt-8">
              <h2 className="text-2xl">
                {found.data.register.total} line{found.data.register.total === 1 ? '' : 's'} in the
                registers
              </h2>
              <ul className="mt-3 flex flex-col gap-3">
                {found.data.register.rows.map((line) => (
                  <li key={line.id} className="rounded-2xl border border-line bg-card px-5 py-3">
                    <p className="text-lg">
                      <span
                        className={`font-mono font-bold ${line.struck !== null ? 'line-through' : ''}`}
                      >
                        {line.number}
                      </span>{' '}
                      · {officeDay(line.entryDate)} ·{' '}
                      <span className="font-semibold">{line.party}</span> · {line.subject}
                      {line.struck !== null && (
                        <span className="font-bold text-red"> · Struck</span>
                      )}
                    </p>
                    {line.documentId !== null && (
                      <Link
                        to={`/documents/${line.documentId}`}
                        className="inline-flex min-h-11 items-center text-lg font-semibold underline"
                      >
                        Open the paper
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              {found.data.register.total > found.data.register.rows.length &&
                can('office.register.view') && (
                  <p className="mt-3 text-lg">
                    These are the newest {found.data.register.rows.length}. Look in the{' '}
                    <Link to="/register" className="font-semibold underline">
                      Register
                    </Link>{' '}
                    for the rest.
                  </p>
                )}
            </section>
          )}
          {found.data.mail !== undefined && found.data.mail.total > 0 && (
            <section aria-label="Emails found" className="mt-8">
              <h2 className="text-2xl font-bold">
                {found.data.mail.total} email{found.data.mail.total === 1 ? '' : 's'}
              </h2>
              <ul className="mt-3 flex flex-col gap-3">
                {found.data.mail.rows.map((mail) => (
                  <li key={mail.id} className="rounded-2xl border border-line bg-card px-5 py-3">
                    <p className="text-xl font-bold text-ink">{mail.subject}</p>
                    <p className="mt-1 text-base text-muted">
                      From <span className="font-semibold text-ink">{mail.sender}</span> ·{' '}
                      {officeDay(mail.sentAt.slice(0, 10))} · {mail.folder}
                    </p>
                    <p className="mt-1 text-lg">{mail.bodyPreview}</p>
                    {can('office.mail.view') && (
                      <Link
                        to="/mail"
                        className="mt-1 inline-block text-lg font-semibold underline"
                      >
                        Open in Mail
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              {found.data.mail.total >
                (found.data.mail.pageSize ?? found.data.mail.rows.length) && (
                <p className="mt-4 flex flex-wrap items-center gap-3 text-lg">
                  <button
                    type="button"
                    className={plain}
                    disabled={mailPage <= 1}
                    onClick={() => goToMail(mailPage - 1)}
                  >
                    Earlier mails
                  </button>
                  Mails page {mailPage} of{' '}
                  {Math.ceil(found.data.mail.total / (found.data.mail.pageSize ?? 10))}
                  <button
                    type="button"
                    className={plain}
                    disabled={
                      mailPage >=
                      Math.ceil(found.data.mail.total / (found.data.mail.pageSize ?? 10))
                    }
                    onClick={() => goToMail(mailPage + 1)}
                  >
                    More mails
                  </button>
                </p>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

/**
 * Find it for me (Batch 17): say in your own words what you need. The AI works out what to look for,
 * the app finds the papers (every version) and mails you may open, and the AI answers with a summary
 * of each. A Confidential paper is listed for you but never sent to the AI.
 */
const EXAMPLES = [
  'Everything on the hostel lease',
  'What did we send the Collector this year?',
  'Mails from the bank this month',
];

/**
 * The AI search (Sri, 6 December: "AI search important"): the first thing on the Search screen. Two
 * ways to ask: find the papers and mails, each with what it says; or a question answered from them,
 * with its sources. The plain search shows its papers at once while the AI thinks. A question brought
 * from Today or the top bar runs as the screen opens.
 */
function AiSearch({ initial }: { initial: string }) {
  const [mode, setMode] = useState<'find' | 'ask'>('find');
  const [question, setQuestion] = useState(initial);
  const [asked, setAsked] = useState('');
  const find = useMutation({ mutationFn: (q: string) => findWithAi(q) });
  const ask = useMutation({ mutationFn: (q: string) => askOffice(q) });
  // The plain search answers in a fraction of a second: its papers show at once, while the AI thinks.
  const quick = useQuery({
    queryKey: ['search', asked, 1, false, 1],
    // Any of the question's words: a question in a person's own words rarely holds all of them.
    queryFn: () => fetchSearch(anyOf(asked), 1),
    enabled: asked.length >= 2 && mode === 'find',
  });
  const run = (text: string) => {
    const q = text.trim();
    if (mode === 'ask') {
      if (q.length >= 3) ask.mutate(q);
      return;
    }
    if (q.length >= 2) {
      setAsked(q);
      find.mutate(q);
    }
  };
  // Brought from Today or the top bar: asked once, as the screen opens.
  const started = useRef('');
  useEffect(() => {
    if (initial.length >= 2 && started.current !== initial) {
      started.current = initial;
      setQuestion(initial);
      setAsked(initial);
      find.mutate(initial);
    }
  }, [initial]);
  const data = find.data;
  const busy = find.isPending || ask.isPending;
  return (
    <section
      aria-label="Find it for me"
      className="mt-6 overflow-hidden rounded-2xl border border-blue/25 bg-card shadow-sm"
    >
      <div className="border-b border-line bg-gradient-to-r from-blue-tint to-stamp-tint/60 px-5 py-4">
        <h2 className="flex items-center gap-2 text-xl font-bold">
          <Sparkles className="size-5 text-blue" aria-hidden="true" />
          AI search
        </h2>
        <p className="mt-1 text-base text-muted">
          Say what you need, as you would to your secretary. Confidential papers are never read by
          the AI.
        </p>
      </div>
      <div className="flex flex-col gap-4 p-5">
        <div role="group" aria-label="What the AI does" className="flex flex-wrap gap-2">
          {(
            [
              ['find', 'Find papers and mails'],
              ['ask', 'Ask a question'],
            ] as const
          ).map(([value, words]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`min-h-11 rounded-full border px-4 text-base font-semibold ${
                mode === value
                  ? 'border-press-ink bg-press text-press-ink'
                  : 'border-edge bg-card text-ink hover:bg-hover'
              }`}
            >
              {words}
            </button>
          ))}
        </div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(question);
          }}
        >
          <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-lg font-semibold">
            {mode === 'find' ? 'What do you need?' : 'Ask a question'}
            <input
              className={`${field} min-h-12 text-xl`}
              placeholder={
                mode === 'find'
                  ? 'e.g. Everything on the girls’ hostel at Chebrolu'
                  : 'e.g. What is the latest hostel moratorium estimate?'
              }
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className={`${strong} flex min-h-12 items-center gap-2`}
            disabled={busy || question.trim().length < (mode === 'find' ? 2 : 3)}
          >
            <Sparkles className="size-5" aria-hidden="true" />
            {mode === 'find'
              ? find.isPending
                ? 'Looking…'
                : 'Find it'
              : ask.isPending
                ? 'Thinking…'
                : 'Ask AI'}
          </button>
        </form>
        {mode === 'find' && data === undefined && !find.isPending && (
          <ul aria-label="Try asking" className="flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <li key={example}>
                <button
                  type="button"
                  onClick={() => {
                    setQuestion(example);
                    run(example);
                  }}
                  className="min-h-11 rounded-full bg-paper px-4 text-base text-muted hover:bg-hover hover:text-ink"
                >
                  {example}
                </button>
              </li>
            ))}
          </ul>
        )}
        {mode === 'ask' && (
          <>
            <Said error={ask.error} />
            {ask.data !== undefined && (
              <div className="rounded-xl border border-line bg-paper p-4" aria-live="polite">
                <p className="text-lg font-semibold text-ink">{ask.data.answer}</p>
                {ask.data.citations.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-1.5 text-base">
                    {ask.data.citations.map((cite, idx) => (
                      <li key={`${cite.kind}-${cite.id}`}>
                        <span className="font-mono font-bold">[{idx + 1}]</span>{' '}
                        {cite.kind === 'paper' ? (
                          <Link
                            to={`/documents/${cite.id}`}
                            className="inline-flex min-h-11 items-center font-semibold text-blue hover:underline"
                          >
                            {cite.label}
                          </Link>
                        ) : (
                          <span className="font-semibold">{cite.label}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
        {mode === 'find' && (
          <>
            <Said error={find.error} />
            {find.isPending && (quick.data?.rows.length ?? 0) > 0 && (
              <section
                aria-label="Found at once"
                className="flex flex-col gap-2"
                aria-live="polite"
              >
                <p className="text-base text-muted">
                  Found at once; the AI is reading them and the mails now.
                </p>
                <ul className="flex flex-col gap-1">
                  {quick.data?.rows.slice(0, 5).map((hit) => (
                    <li key={hit.id}>
                      <Link
                        to={`/documents/${hit.id}`}
                        className="inline-flex min-h-11 items-center text-lg font-semibold underline"
                      >
                        {hit.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {data !== undefined && (
              <div className="flex flex-col gap-4" aria-live="polite">
                <p className="text-base text-muted">
                  Looked for: {data.lookedFor.map((each) => `“${each}”`).join(', ')}
                  {data.by === 'search' ? ' (the AI is off: a plain search)' : ''}.
                </p>
                {data.answer !== null && (
                  <p className="rounded-xl border border-line bg-paper p-4 text-lg font-semibold text-ink">
                    {data.answer}
                  </p>
                )}
                {data.papers.length === 0 && data.mails.length === 0 && (
                  <p className="text-lg">Nothing open to you matches. Try other words.</p>
                )}
                {data.papers.length > 0 && (
                  <section aria-label="Papers found">
                    <h3 className="text-xl font-bold">Papers</h3>
                    <ul className="mt-2 flex flex-col gap-2">
                      {data.papers.map((paper) => (
                        <li
                          key={paper.id}
                          className="rounded-xl border border-line bg-card px-4 py-3"
                        >
                          <span className="mr-2 font-mono text-sm font-bold text-muted">{`[${paper.ref}]`}</span>
                          <Link
                            to={`/documents/${paper.id}`}
                            className="inline-flex min-h-11 items-center text-lg font-semibold underline"
                          >
                            {paper.title}
                          </Link>
                          <div className="mt-1">
                            <PaperBadges
                              business={paper.business}
                              matter={paper.matter}
                              room={paper.room}
                              status={paper.status ?? (paper.final !== null ? 'final' : undefined)}
                              revision={paper.final}
                              tags={[paper.docTypeLabel, paper.party, paper.refNo]}
                            />
                          </div>
                          {paper.summary !== null && (
                            <p className="mt-1 text-base">{paper.summary}</p>
                          )}
                          {!paper.readByAi && paper.room === 'confidential' && (
                            <p className="mt-1 text-base text-muted">
                              Confidential: not read by the AI.
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {data.mails.length > 0 && (
                  <section aria-label="Mails found">
                    <h3 className="text-xl font-bold">Mails</h3>
                    <ul className="mt-2 flex flex-col gap-2">
                      {data.mails.map((mail) => (
                        <li
                          key={mail.id}
                          className="rounded-xl border border-line bg-card px-4 py-3"
                        >
                          <p className="text-lg font-semibold">
                            <span className="mr-2 font-mono text-base font-bold">{`[${mail.ref}]`}</span>
                            {mail.subject}
                          </p>
                          <p className="text-base text-muted">
                            From {mail.sender} · {officeDay(mail.sentAt)}
                          </p>
                          {mail.summary !== null && (
                            <p className="mt-1 text-base">{mail.summary}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** The longer words of a question, joined so that any of them finds a paper. */
function anyOf(question: string): string {
  const words = question
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4);
  return words.length === 0 ? question : [...new Set(words)].slice(0, 8).join(' or ');
}
