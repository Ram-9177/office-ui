import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FolderOpen } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { createMatter, fetchBusinesses, fetchMatters, noSignal, type Me } from '../api';
import { Limited } from '../ui/marks';
import { useCan, useLists } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, Said, strong } from '../ui/words';

/**
 * The first screen: every Business the person may see (the plan, "Businesses and Matters").
 * A Business is one institution, company or trust the Chairman runs. Its short code is on every folder.
 */
export function BusinessesScreen() {
  const [state, setState] = useState<'open' | 'closed'>('open');
  const found = useQuery({
    queryKey: ['businesses', state],
    queryFn: () => fetchBusinesses(state),
  });
  const lists = useLists();
  const kind = (key: string) =>
    lists.data?.businessKinds.find((each) => each.key === key)?.label ?? key;

  return (
    <>
      <h1 className="text-4xl font-bold">Businesses</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Every paper belongs to one Business and one Matter. Open a Business to see its Matters.
      </p>
      <label className="mt-5 flex min-h-11 items-center gap-3 text-lg font-semibold">
        <input
          type="checkbox"
          className="size-6"
          checked={state === 'closed'}
          onChange={(event) => setState(event.target.checked ? 'closed' : 'open')}
        />
        Show the closed ones instead
      </label>

      {found.isPending && <Loading what="the Businesses" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed
            title="The Businesses could not be loaded."
            onRetry={() => void found.refetch()}
            error={found.error}
          />
        ))}
      {found.data?.rows.length === 0 && (
        <Empty
          title={state === 'open' ? 'No Business is open to you yet.' : 'No Business is closed.'}
          hint={
            state === 'open'
              ? 'The records owner creates a Business. The admin names you for one that is limited.'
              : undefined
          }
        />
      )}
      <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {found.data?.rows.map((business) => {
          const inside = (
            <>
              <p className="font-mono text-2xl font-bold tracking-wider">{business.code}</p>
              <p className="mt-1 font-display text-2xl leading-snug">{business.name}</p>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-base text-muted">
                {kind(business.kind)}
                {business.limited && <Limited />}
                {business.state === 'closed' && (
                  <span className="font-semibold text-red">Closed: read-only</span>
                )}
              </p>
            </>
          );
          return (
            <li key={business.id}>
              {business.mayEnter ? (
                <Link
                  to={`/businesses/${business.id}`}
                  className="block min-h-11 rounded-2xl border border-line bg-card p-5 hover:border-ink"
                >
                  {inside}
                </Link>
              ) : (
                <div className="rounded-2xl border-2 border-dashed border-line bg-card p-5">
                  {inside}
                  <p className="mt-2 text-base text-muted">
                    You keep its name on the list. What is filed under it is not open to you.
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** One Business: its Matters, each like one physical office file. Any staff member adds one while filing. */
export function BusinessScreen({ me }: { me: Me }) {
  const { id = '' } = useParams();
  const can = useCan(me);
  const client = useQueryClient();
  const lists = useLists();
  const [state, setState] = useState<'open' | 'closed'>('open');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('project');
  const found = useQuery({
    queryKey: ['matters', id, state],
    queryFn: () => fetchMatters(id, state),
  });
  const add = useMutation({
    mutationFn: () => createMatter(id, { title, kind }),
    onSuccess: () => {
      setTitle('');
      void client.invalidateQueries({ queryKey: ['matters', id] });
    },
  });

  if (found.isPending) return <Loading page what="the Matters" />;
  if (found.isError) {
    return noSignal(found.error) ? (
      <NoSignal page onRetry={() => void found.refetch()} />
    ) : (
      <Failed page title="This Business could not be opened." hint="It may not be open to you." />
    );
  }
  const { business, rows } = found.data;

  return (
    <>
      <p className="text-lg">
        <Link to="/businesses" className="font-semibold underline">
          Businesses
        </Link>
      </p>
      <h1 className="mt-2 text-4xl font-bold">
        <span className="font-mono text-2xl font-bold tracking-wider text-muted">
          {business.code}
        </span>{' '}
        {business.name}
      </h1>
      {business.state === 'closed' && (
        <p className="mt-3 rounded-xl bg-red-tint px-4 py-3 text-lg font-semibold text-red">
          This Business is closed. Its papers stay, read-only. Nothing new is filed under it.
        </p>
      )}
      <label className="mt-5 flex min-h-11 items-center gap-3 text-lg font-semibold">
        <input
          type="checkbox"
          className="size-6"
          checked={state === 'closed'}
          onChange={(event) => setState(event.target.checked ? 'closed' : 'open')}
        />
        Show the closed Matters instead
      </label>

      {rows.length === 0 && (
        <Empty
          title={state === 'open' ? 'No Matter is open here.' : 'No Matter is closed here.'}
          hint={
            state === 'open'
              ? 'The records owner opens a Matter for each piece of work.'
              : undefined
          }
        />
      )}
      <ul className="mt-3 flex flex-col gap-3">
        {rows.map((matter) => (
          <li key={matter.id}>
            <Link
              to={`/matters/${matter.id}`}
              className="flex min-h-11 items-center gap-4 rounded-2xl border border-line bg-card px-5 py-3 hover:border-ink"
            >
              <FolderOpen className="size-7 shrink-0 text-muted" aria-hidden="true" />
              <span className="flex-1">
                <span className="block font-display text-2xl leading-snug">{matter.title}</span>
                <span className="text-base text-muted">
                  {matter.kind === 'standing' ? 'Standing: it never ends' : 'Project'}
                  {matter.state === 'closed' && ` · Closed: ${matter.closedReason ?? ''}`}
                </span>
              </span>
              <ChevronRight className="size-6 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>

      {can('office.matter.create') && business.state === 'open' && (
        <div className="mt-8 max-w-2xl">
          <Card title="A new Matter">
            <p className="text-base text-muted">
              One task, project or deal, like one physical office file. Look first: it may be there
              already under another name.
            </p>
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                add.mutate();
              }}
            >
              <label className="flex flex-col gap-1 text-lg font-semibold">
                Title of the Matter
                <input
                  className={field}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={120}
                />
              </label>
              <label className="flex flex-col gap-1 text-lg font-semibold">
                Kind
                <select
                  className={field}
                  value={kind}
                  onChange={(event) => setKind(event.target.value)}
                >
                  {(lists.data?.matterKinds ?? []).map((each) => (
                    <option key={each.key} value={each.key}>
                      {each.label}
                    </option>
                  ))}
                </select>
              </label>
              <Said error={add.error} />
              <button
                type="submit"
                className={strong}
                disabled={add.isPending || title.trim() === ''}
              >
                Create the Matter
              </button>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
