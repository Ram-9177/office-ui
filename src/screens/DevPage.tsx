import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { fetchDevPass, fetchDevPeople, noSignal, type DevPerson } from '../api';
import { session } from '../session';
import { Failed, Loading, NoSignal } from '../ui/states';

/**
 * The dev page: the stand-in for sign-in while the app is built.
 * It lists the made-up people, and gets a pass for the one picked. It is no login form: there is
 * nothing to type. It is loaded only in development, and a production build does not contain it.
 */
export default function DevPage() {
  const navigate = useNavigate();
  const people = useQuery({ queryKey: ['dev-people'], queryFn: fetchDevPeople });
  const pick = useMutation({
    mutationFn: fetchDevPass,
    onSuccess: (pass) => {
      session.signIn(pass);
      void navigate('/', { replace: true });
    },
  });

  const groups = new Map<string, DevPerson[]>();
  for (const person of people.data ?? []) {
    const place = `${person.organisation} · ${person.campus}`;
    groups.set(place, [...(groups.get(place) ?? []), person]);
  }

  return (
    <main className="mx-auto min-h-dvh max-w-3xl p-5 md:p-10">
      <p className="inline-block rounded-full bg-amber-tint px-4 py-1 text-base font-semibold text-amber">
        Development only
      </p>
      <h1 className="mt-4 text-4xl font-bold tracking-tight">Pick a made-up person</h1>
      <p className="mt-3 text-lg text-muted">
        This page stands in for signing in. Nobody here is real. Reloading the page brings you back
        here: the pass is kept in memory only. To try the real sign-in, give a person a login as the
        admin, then use{' '}
        <a href="/signin" className="font-semibold underline">
          Sign in with a login
        </a>
        .
      </p>

      {people.isPending && <Loading what="the made-up people" />}
      {people.isError &&
        (noSignal(people.error) ? (
          <NoSignal onRetry={() => void people.refetch()} />
        ) : (
          <Failed
            title="The made-up people could not be loaded."
            hint='Is office-server running in development, with its key pair? Run "npm run auth:keys", then "npm run dev".'
            onRetry={() => void people.refetch()}
            error={people.error}
          />
        ))}
      {pick.isError && (
        <p role="alert" className="mt-6 text-lg font-semibold text-red">
          No pass could be made for that person. Try again.
        </p>
      )}

      {[...groups.entries()].map(([place, inPlace]) => (
        <section key={place} className="mt-8" aria-label={place}>
          <h2 className="text-lg font-bold text-muted">{place}</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {inPlace.map((person) => (
              <li key={person.key}>
                <button
                  type="button"
                  disabled={pick.isPending}
                  onClick={() => pick.mutate(person.key)}
                  className="min-h-11 w-full rounded-xl border border-line bg-card px-4 text-lg font-semibold hover:border-ink hover:bg-white disabled:cursor-not-allowed disabled:ring-1 disabled:ring-line disabled:ring-inset disabled:bg-paper disabled:text-muted disabled:shadow-none"
                >
                  {person.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
