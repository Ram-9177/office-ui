import { useMutation, useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { askOffice, fetchSearch, noSignal, sentenceOf, type Me } from '../api';
import { officeDay } from '../time';
import { roomWords, StateMark } from '../ui/marks';
import { useCan } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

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
  const [typed, setTyped] = useState(q);
  const [question, setQuestion] = useState('');
  const ask = useMutation({
    mutationFn: () => askOffice(question.trim()),
  });
  const found = useQuery({
    queryKey: ['search', q, page],
    queryFn: () => fetchSearch(q, page),
    enabled: q.length >= 2,
  });
  const pages = Math.max(1, Math.ceil((found.data?.total ?? 0) / 20));
  const goTo = (next: number) => setParams({ q, page: String(next) });

  return (
    <>
      <h1 className="font-display text-4xl">Search</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Looks in the titles, the tags and the words inside Word, Excel, PowerPoint and text files,
        and in the registers. Put a phrase in “quotes” to find it exactly.
      </p>
      <form
        role="search"
        className="mt-5 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setParams(typed.trim() === '' ? {} : { q: typed.trim() });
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
        <button type="submit" className={strong} disabled={typed.trim().length < 2}>
          Search
        </button>
      </form>

      {can('office.search.use') && (
        <div className="mt-6 max-w-4xl">
          <Card title="Ask the office">
            <p className="text-base text-muted">
              Ask a question across readable papers, mail, and registers. Confidential room papers
              are never included.
            </p>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (question.trim().length >= 3) ask.mutate();
              }}
            >
              <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-lg font-semibold">
                Ask a question
                <input
                  className={field}
                  placeholder="e.g. What is the latest hostel moratorium estimate?"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className={`${plain} flex items-center gap-2`}
                disabled={ask.isPending || question.trim().length < 3}
              >
                <Sparkles className="size-5" aria-hidden="true" />
                {ask.isPending ? 'Thinking…' : 'Ask AI'}
              </button>
            </form>
            <Said error={ask.error} />
            {ask.data !== undefined && (
              <div className="rounded-xl border-2 border-line bg-paper p-4">
                <p className="text-lg font-semibold text-ink">{ask.data.answer}</p>
                {ask.data.citations.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-1.5 text-base">
                    {ask.data.citations.map((cite, idx) => (
                      <li key={`${cite.kind}-${cite.id}`}>
                        <span className="font-mono font-bold">[{idx + 1}]</span>{' '}
                        {cite.kind === 'paper' ? (
                          <Link to={`/documents/${cite.id}`} className="font-semibold underline">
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
          </Card>
        </div>
      )}

      {q.length >= 2 && found.isPending && <Loading what="the results" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed
            title="The search could not be done."
            hint={sentenceOf(found.error)}
            onRetry={() => void found.refetch()}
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
          <ul className="mt-3 flex flex-col gap-3" aria-label="Papers found">
            {found.data.rows.map((hit) => (
              <li key={hit.id} className="rounded-2xl border-2 border-line bg-card px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Link to={`/documents/${hit.id}`} className="text-xl font-bold underline">
                    {hit.title}
                  </Link>
                  <StateMark paper={hit} />
                </div>
                <p className="mt-1 text-base text-muted">
                  <span className="font-mono font-bold text-ink">{hit.business.code}</span> ›{' '}
                  {hit.matter.title} · {roomWords(hit.room)} · {hit.docTypeLabel} · .{hit.ext}
                  {hit.party !== null && ` · ${hit.party}`}
                  {hit.refNo !== null && ` · ${hit.refNo}`}
                  {' · changed '}
                  {officeDay(hit.updatedAt.slice(0, 10))}
                </p>
                {hit.snippet !== null && (
                  <p className="mt-2 text-lg break-words">… {marked(hit.snippet)} …</p>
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
                  <li key={line.id} className="rounded-2xl border-2 border-line bg-card px-5 py-3">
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
                        className="text-lg font-semibold underline"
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
                  <li key={mail.id} className="rounded-2xl border-2 border-line bg-card px-5 py-3">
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
            </section>
          )}
        </>
      )}
    </>
  );
}
