import { ChevronDown, CloudOff, Ellipsis, LogOut, Sparkles, UserRound, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import type { Me } from '../api';
import { GROUPS, menuFor, scopeOf, type MenuItem } from '../menu';
import { session, useSession } from '../session';
import { officeTime, useOfficeTime } from '../time';
import { useOnline } from '../ui/states';

/**
 * The frame around every screen (6 December 2026, Sri: the clean look of a tax and accounts portal).
 *
 * On a computer: a white sidebar on the left in three parts (Daily work, Papers and records, Office
 * admin), and a top bar with one search box and the person. On a tablet held upright: a slim rail of
 * icons with their names. On a phone: a top bar, and a tab bar at the bottom with the first four lines
 * and "More". The person's box holds who is working and as which role, their sign-in and the way out.
 * Menus come from permissions only.
 */
const PHONE_LINES = 4;

const initials = (name: string | null) =>
  (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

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
  const { pathname } = useLocation();
  const { me } = props;
  const role = me.roles.find((each) => each.assignmentId === roleId) ?? me.roles[0];

  // The role in use is always one the person holds now: the first, until they pick another.
  useEffect(() => {
    if (role !== undefined && role.assignmentId !== roleId) session.pickRole(role.assignmentId);
  }, [role, roleId]);

  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The person's box closes on a tap outside it, and when the screen changes.
  useEffect(() => {
    if (!open) return undefined;
    const away = (event: MouseEvent) => {
      if (box.current !== null && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  useEffect(() => {
    setOpen(false);
    setMore(false);
  }, [pathname]);

  const items = menuFor(props.menu, role?.permissions ?? [], role?.businessId == null);

  // One link, three shapes: a tab on a phone, an icon over its name on the rail, a row in the sidebar.
  const navLink = ({ isActive }: { isActive: boolean }) =>
    `group relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-center text-xs leading-tight font-medium md:min-h-0 md:w-16 md:flex-none md:justify-start md:gap-1 md:rounded-xl md:px-0.5 md:pt-1.5 md:pb-1 md:text-[12px] lg:min-h-11 lg:w-full lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:py-0 lg:text-left lg:text-base ${
      isActive
        ? 'font-semibold text-white lg:bg-white lg:text-nav lg:before:absolute lg:before:inset-y-2 lg:before:-left-3 lg:before:w-[3px] lg:before:rounded-r lg:before:bg-white'
        : 'text-white/80 hover:text-white lg:hover:bg-white/10'
    }`;
  const navIcon = (active: boolean) =>
    `box-content size-5 shrink-0 md:size-[18px] md:rounded-full md:px-3 md:py-1.5 lg:p-0 ${
      active
        ? 'md:bg-white/20 lg:bg-transparent'
        : 'md:group-hover:bg-white/10 lg:group-hover:bg-transparent'
    }`;

  return (
    <div className="min-h-dvh bg-paper text-ink md:grid md:grid-cols-[80px_minmax(0,1fr)] lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* One menu: a sidebar on a computer, a rail on a tablet, a tab bar on a phone. */}
      <aside className="md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:items-center md:overflow-y-auto md:bg-nav md:px-2 md:text-white md:py-3 lg:items-stretch lg:px-3 lg:py-4">
        <Link
          to="/"
          aria-label="Chairman’s Office home"
          className="mb-3 hidden min-h-11 items-center gap-2.5 md:flex lg:mb-5 lg:px-1"
        >
          <img
            src="/one.svg"
            alt="ONE"
            className="size-9 shrink-0 rounded-[9px] ring-2 ring-white/60"
          />
          <span className="hidden leading-tight lg:block">
            <span className="block text-lg font-bold">Chairman’s Office</span>
            <span className="block text-sm text-white/80">Papers, mail and records</span>
          </span>
        </Link>
        <nav
          aria-label="Menu"
          className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap bg-nav px-1 pb-[env(safe-area-inset-bottom)] md:static md:flex-col md:flex-nowrap md:items-center md:gap-0.5 md:border-0 md:bg-transparent md:p-0 lg:items-stretch"
        >
          {items.map((item, at) => {
            const first = GROUPS.find(
              (group) =>
                group.id === (item.group ?? 'work') &&
                (at === 0 || (items[at - 1]?.group ?? 'work') !== group.id),
            );
            return (
              <Fragment key={item.to}>
                {first !== undefined && (
                  <span
                    aria-hidden="true"
                    className={`hidden px-3 pb-1 text-sm font-semibold text-white/75 lg:block ${at === 0 ? '' : 'mt-4'}`}
                  >
                    {first.label}
                  </span>
                )}
                {first !== undefined && at > 0 && (
                  <span
                    aria-hidden="true"
                    className="my-1.5 hidden h-px w-8 bg-white/25 md:block lg:hidden"
                  />
                )}
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMore(false)}
                  className={(state) =>
                    `${navLink(state)} ${at >= PHONE_LINES ? `max-md:order-2 max-md:basis-1/4 ${more ? '' : 'max-md:hidden'}` : ''}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon className={navIcon(isActive)} aria-hidden="true" />
                      {item.label}
                    </>
                  )}
                </NavLink>
              </Fragment>
            );
          })}
          {items.length > PHONE_LINES + 1 && (
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((was) => !was)}
              className="order-1 flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-white/80 md:hidden"
            >
              {more ? (
                <X className="size-5 shrink-0" aria-hidden="true" />
              ) : (
                <Ellipsis className="size-5 shrink-0" aria-hidden="true" />
              )}
              {more ? 'Less' : 'More'}
            </button>
          )}
        </nav>
      </aside>

      <div className={`${more ? 'pb-52' : 'pb-20'} min-w-0 md:pb-0`}>
        {/* The top bar: one search box, today's date and time, the person. */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-card/95 px-4 backdrop-blur md:h-16 md:px-6 lg:px-8">
          <Link to="/" className="flex min-h-11 min-w-0 items-center gap-2.5 md:hidden">
            <img src="/one.svg" alt="ONE" className="size-8 shrink-0 rounded-[9px]" />
            <span className="truncate text-lg font-bold">Chairman’s Office</span>
          </Link>

          {(role?.permissions ?? []).includes('office.search.use') ? (
            <TopSearch />
          ) : (
            <span className="hidden flex-1 md:block" />
          )}

          <p className="ml-auto shrink-0 text-right text-sm leading-tight text-muted max-md:hidden max-[1100px]:max-w-28">
            <time dateTime={now.toISOString()}>{officeTime(now)}</time>
            {me.time.stands && (
              <span className="block font-semibold text-amber">the clock stands (test bench)</span>
            )}
          </p>

          <div className="relative max-md:ml-0" ref={box}>
            <button
              type="button"
              aria-expanded={open}
              aria-label="Who is working"
              onClick={() => setOpen((was) => !was)}
              className="flex min-h-11 items-center gap-2.5 rounded-xl px-1.5 hover:bg-hover md:border md:border-line md:pr-3"
            >
              <span
                aria-hidden="true"
                className="grid size-8 place-items-center rounded-full bg-blue text-sm font-semibold text-white"
              >
                {initials(me.person.name)}
              </span>
              <span className="hidden max-w-48 text-left leading-tight md:block">
                <span className="block truncate text-base font-semibold">
                  {me.person.name ?? 'Name not received yet'}
                </span>
                <span className="block truncate text-sm text-muted">{role?.label}</span>
              </span>
              <ChevronDown className="hidden size-4 text-muted md:block" aria-hidden="true" />
            </button>

            <section
              aria-label="Who is working"
              className={`${open ? '' : 'hidden'} absolute right-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-card p-4 shadow-sm`}
            >
              <p className="text-lg font-semibold">{me.person.name ?? 'Name not received yet'}</p>
              {me.roles.length > 1 ? (
                <label className="mt-3 flex flex-col gap-1 text-base font-medium text-muted">
                  Working as
                  <select
                    value={role?.assignmentId}
                    onChange={(event) => session.pickRole(event.target.value)}
                    className="min-h-11 rounded-xl border border-edge bg-card px-3 text-lg text-ink"
                  >
                    {me.roles.map((each) => (
                      <option key={each.assignmentId} value={each.assignmentId}>
                        {each.label} — {scopeOf(each)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                role !== undefined && (
                  <p className="mt-2 text-base">
                    {role.label} — {scopeOf(role)}
                  </p>
                )
              )}

              <Link
                to="/me/signin"
                className="mt-3 flex min-h-11 items-center gap-2.5 rounded-xl px-2 text-lg font-medium hover:bg-hover"
              >
                <UserRound className="size-4 text-muted" aria-hidden="true" />
                Your sign-in
              </Link>
              {props.onChangePerson !== undefined && (
                <button
                  type="button"
                  onClick={props.onChangePerson}
                  className="mt-1 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line px-4 text-lg font-semibold hover:bg-hover"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  {props.changeWords ?? 'Sign out'}
                </button>
              )}
            </section>
          </div>
        </header>

        {!online && (
          <p
            role="alert"
            className="flex items-center gap-3 bg-amber-tint px-5 py-3 text-base font-semibold text-amber"
          >
            <CloudOff className="size-5 shrink-0" aria-hidden="true" />
            No signal. What you see may be old.
          </p>
        )}
        <main className="mx-auto w-full max-w-[1280px] px-4 py-5 md:px-8 md:py-7 lg:px-10">
          {props.children}
        </main>
      </div>
    </div>
  );
}

/**
 * One box on every screen (Batch 17), asking the AI since 6 December (Sri): what is typed goes to the
 * AI search, which works out what to look for, finds the papers (every version) and the mails the
 * person may open, and says what each one says. The papers whose words match show at once below it
 * while the AI thinks, so nothing is slower than before; without an AI connected, those are the answer.
 * On a phone it is a button that opens the search screen, where the AI search comes first.
 */
function TopSearch() {
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  // Today and Search have their own box: a second one there is one too many (walk, 10 Dec).
  const own = ['/', '/search'].includes(useLocation().pathname);
  return (
    <>
      <Link
        to="/search"
        aria-label="Ask the AI for a paper or a mail"
        className="ml-auto grid size-11 place-items-center rounded-xl text-muted hover:bg-hover md:hidden"
      >
        <Sparkles className="size-5" aria-hidden="true" />
      </Link>
      <form
        role="search"
        aria-label="Ask the AI"
        className={`hidden w-full max-w-xl items-center gap-2 overflow-hidden rounded-xl border border-edge bg-paper pl-3 focus-within:border-blue focus-within:bg-card md:flex ${own ? 'md:invisible' : ''}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim().length >= 2) {
            void navigate(`/search?ai=${encodeURIComponent(typed.trim())}`);
            setTyped('');
          }
        }}
      >
        <Sparkles className="size-4 shrink-0 text-blue" aria-hidden="true" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Ask the AI for a paper or a mail</span>
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Ask the AI — “the lease we sent the bank”"
            className="min-h-11 w-full bg-transparent text-base outline-none"
          />
        </label>
        <button
          type="submit"
          disabled={typed.trim().length < 2}
          className="flex min-h-11 shrink-0 items-center gap-1.5 bg-blue px-4 text-sm font-semibold text-white hover:bg-[#0f47b0] disabled:cursor-not-allowed disabled:bg-hover disabled:text-muted"
        >
          Find
        </button>
      </form>
    </>
  );
}
