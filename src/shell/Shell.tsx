import { CloudOff, Ellipsis, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import type { Me } from '../api';
import { menuFor, scopeOf, type MenuItem } from '../menu';
import { session, useSession } from '../session';
import { officeTime, useOfficeTime } from '../time';
import { useOnline } from '../ui/states';

/**
 * The frame around every screen: who is working and as which role, the menu that role may see, and
 * the screen itself.
 *
 * One build for every device. On a phone the menu is a bar at the bottom, in reach of the thumb, that
 * wraps to a second row when the lines do not fit in one (seven lines since Batch 1); from a tablet up it
 * is a rail on the left. Every target is at least 56 px high and no text is under
 * 15 px, which are the POS sizes: a page cannot tell a POS from a desktop of the same width.
 */
/** How many menu lines a phone shows before "More": the bar stays one row, and the page stays in view. */
const PHONE_LINES = 3;

export function Shell(props: {
  me: Me;
  menu: readonly MenuItem[];
  /** Development only: lets the person go back and pick someone else. */
  onChangePerson?: () => void;
  /** What the button that ends the visit says: "Sign out", or on a laptop "Pick another person". */
  changeWords?: string;
  children: ReactNode;
}) {
  const { roleId } = useSession();
  const online = useOnline();
  const now = useOfficeTime(props.me.time);
  const { me } = props;
  const role = me.roles.find((each) => each.assignmentId === roleId) ?? me.roles[0];

  // The role in use is always one the person holds now: the first, until they pick another.
  useEffect(() => {
    if (role !== undefined && role.assignmentId !== roleId) session.pickRole(role.assignmentId);
  }, [role, roleId]);

  const [more, setMore] = useState(false);
  const items = menuFor(props.menu, role?.permissions ?? []);
  // On a phone the menu is a light bar at the bottom; from a tablet up it sits on the dark rail.
  const link = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-14 flex-1 basis-[22%] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-center text-sm font-semibold leading-tight md:basis-auto md:flex-none md:flex-row md:justify-start md:gap-3 md:px-4 md:py-0 md:text-left md:text-lg ${
      isActive
        ? 'bg-night text-card md:bg-card md:text-ink'
        : 'text-ink hover:bg-paper md:text-card md:hover:bg-white/10'
    }`;

  return (
    <div className="min-h-dvh bg-paper text-ink md:grid md:grid-cols-[19rem_minmax(0,1fr)]">
      {/* From a tablet up the rail stays in place and scrolls inside itself: a long menu never makes the page scroll. */}
      <aside className="flex flex-col gap-5 border-b-4 border-edge bg-night p-4 text-card md:sticky md:top-0 md:h-dvh md:self-start md:overflow-y-auto md:border-r-4 md:border-b-0 md:p-6">
        <div>
          <div className="flex items-center gap-3">
            {/* The seal: a picture only, the words beside it say what it is. */}
            <img src="/seal.svg" alt="" className="h-11 w-11 rounded-xl bg-card p-1" />
            <p className="text-base font-semibold tracking-widest text-dusk uppercase">ONE Desk</p>
          </div>
          <p className="mt-2 font-display text-3xl font-extrabold">Chairman&rsquo;s Office</p>
          <p className="mt-1 text-base text-dusk">
            <time dateTime={now.toISOString()}>{officeTime(now)}</time>
            {me.time.stands && ' · the clock stands (test bench)'}
          </p>
        </div>

        <section aria-label="Who is working" className="rounded-2xl bg-white/10 p-4">
          <p className="text-lg font-bold">{me.person.name ?? 'Name not received yet'}</p>
          {me.roles.length > 1 ? (
            <>
              <label className="mt-2 flex flex-col gap-1 text-base font-semibold text-dusk">
                Working as
                <select
                  value={role?.assignmentId}
                  onChange={(event) => session.pickRole(event.target.value)}
                  className="min-h-14 rounded-xl border-2 border-transparent bg-card px-3 text-lg text-ink"
                >
                  {me.roles.map((each) => (
                    <option key={each.assignmentId} value={each.assignmentId}>
                      {each.label} — {scopeOf(each)}
                    </option>
                  ))}
                </select>
              </label>
              {/* A narrow rail cuts the line inside the box, so where the role holds is said again here. */}
              {role !== undefined && <p className="mt-2 text-base text-dusk">{scopeOf(role)}</p>}
            </>
          ) : (
            role !== undefined && (
              <p className="mt-1 text-base text-dusk">
                {role.label} — {scopeOf(role)}
              </p>
            )
          )}
          {props.onChangePerson !== undefined && (
            <button
              type="button"
              onClick={props.onChangePerson}
              className="mt-3 min-h-14 w-full rounded-xl border-2 border-dusk px-4 text-base font-semibold hover:bg-white/10"
            >
              {props.changeWords ?? 'Sign out'}
            </button>
          )}
          <Link
            to="/me/signin"
            className="mt-2 flex min-h-12 items-center justify-center text-base font-semibold underline"
          >
            Your sign-in
          </Link>
        </section>

        <nav
          aria-label="Menu"
          className="fixed inset-x-0 bottom-0 z-10 flex flex-wrap gap-2 border-t border-line bg-card p-2 md:static md:flex-col md:flex-nowrap md:border-0 md:bg-transparent md:p-0"
        >
          {items.map((item, at) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={() => setMore(false)}
              className={(state) =>
                // On a phone only the first lines show until "More" is pressed; from a tablet up, all of them.
                `${link(state)} ${at >= PHONE_LINES && !more ? 'max-md:hidden' : ''}`
              }
            >
              <item.icon className="size-6 shrink-0" aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
          {items.length > PHONE_LINES + 1 && (
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((open) => !open)}
              className="flex min-h-14 flex-1 basis-[22%] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-sm font-semibold leading-tight text-ink hover:bg-paper md:hidden"
            >
              {more ? (
                <X className="size-6 shrink-0" aria-hidden="true" />
              ) : (
                <Ellipsis className="size-6 shrink-0" aria-hidden="true" />
              )}
              {more ? 'Less' : 'More'}
            </button>
          )}
        </nav>
      </aside>

      {/* On a phone the menu bar is one row, three lines and "More"; the page keeps clear of it, and of the rows "More" opens. */}
      <div className={`${more ? 'pb-72' : 'pb-28'} md:pb-0`}>
        {!online && (
          <p
            role="alert"
            className="flex items-center gap-3 bg-amber-tint px-5 py-3 text-base font-semibold text-amber"
          >
            <CloudOff className="size-6 shrink-0" aria-hidden="true" />
            No signal. What you see may be old.
          </p>
        )}
        <main className="p-5 md:p-10">{props.children}</main>
      </div>
    </div>
  );
}
