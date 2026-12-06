import { ChevronDown, CloudOff, Ellipsis, Monitor, Moon, Search, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import type { Me } from '../api';
import { menuFor, scopeOf, type MenuItem } from '../menu';
import { session, useSession } from '../session';
import { useTheme, type ThemeMode } from '../theme';
import { officeTime, useOfficeTime } from '../time';
import { useOnline } from '../ui/states';

/**
 * The frame around every screen, as ONE Desk draws it (desk.smru.edu.in, 5 December 2026).
 *
 * From a tablet up: a slim white rail of icons on the left, a top bar with the screen's name on the
 * left and the person on the right. On a phone: a top bar with the person, and a tab bar at the bottom
 * with the first four lines and "More". The person's box holds who is working and as which role, the
 * theme (Auto, Light, Dark), their sign-in and the way out. Menus come from permissions only.
 */
const PHONE_LINES = 4;

const initials = (name: string | null) =>
  (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

const THEMES: [ThemeMode, string, typeof Sun][] = [
  ['auto', 'Auto', Monitor],
  ['light', 'Light', Sun],
  ['dark', 'Dark', Moon],
];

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
  const [theme, setTheme] = useTheme();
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

  const items = menuFor(props.menu, role?.permissions ?? []);
  const here =
    items.find((item) => item.to !== '/' && pathname.startsWith(item.to)) ??
    items.find((item) => item.to === pathname);

  const navLink = ({ isActive }: { isActive: boolean }) =>
    `group flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-center text-xs leading-tight font-medium md:min-h-0 md:w-14 md:flex-none md:justify-start md:gap-1 md:rounded-xl md:px-0.5 md:pt-1.5 md:pb-1 md:text-[11px] ${
      isActive ? 'font-semibold text-blue' : 'text-muted hover:text-ink'
    }`;
  const navIcon = (active: boolean) =>
    `box-content size-5 shrink-0 md:size-[18px] md:rounded-full md:px-3 md:py-1.5 ${active ? 'md:bg-blue-tint' : 'md:group-hover:bg-hover'}`;

  return (
    <div className="min-h-dvh bg-paper text-ink md:grid md:grid-cols-[68px_minmax(0,1fr)]">
      {/* One menu: from a tablet up a slim white rail of icons; on a phone a tab bar at the bottom. */}
      <aside className="md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:items-center md:gap-0.5 md:overflow-y-auto md:border-r md:border-line md:bg-card md:px-1.5 md:py-3">
        <Link to="/" aria-label="Chairman’s Office home" className="mb-2 hidden md:block">
          <img src="/one.svg" alt="ONE" className="size-9 rounded-[10px]" />
        </Link>
        <span className="mb-1.5 hidden h-px w-7 bg-line md:block" aria-hidden="true" />
        <nav
          aria-label="Menu"
          className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap border-t border-line bg-card px-1 pb-[env(safe-area-inset-bottom)] md:static md:flex-col md:flex-nowrap md:items-center md:gap-0.5 md:border-0 md:bg-transparent md:p-0"
        >
          {items.map((item, at) => (
            <NavLink
              key={item.to}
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
          ))}
          {items.length > PHONE_LINES + 1 && (
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((was) => !was)}
              className="order-1 flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted md:hidden"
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
        {/* The top bar: the screen's name on the left, the person on the right. */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-card px-4 md:h-[58px] md:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2.5 md:hidden">
            <img src="/one.svg" alt="ONE" className="size-8 shrink-0 rounded-[10px]" />
            <span className="truncate text-lg font-bold">Chairman’s Office</span>
          </Link>
          <p className="min-w-0 flex-1 truncate text-right text-sm text-muted md:text-left md:text-base">
            <span className="hidden font-semibold text-ink md:inline">
              {here?.label ?? 'Chairman’s Office'}
              {' · '}
            </span>
            <time dateTime={now.toISOString()}>{officeTime(now)}</time>
            {me.time.stands && ' · the clock stands (test bench)'}
          </p>

          {(role?.permissions ?? []).includes('office.search.use') && <TopSearch />}

          <div className="relative" ref={box}>
            <button
              type="button"
              aria-expanded={open}
              aria-label="Who is working"
              onClick={() => setOpen((was) => !was)}
              className="flex min-h-11 items-center gap-2.5 rounded-xl px-1.5 hover:bg-hover"
            >
              <span
                aria-hidden="true"
                className="grid size-9 place-items-center rounded-full bg-night text-sm font-semibold text-white"
              >
                {initials(me.person.name)}
              </span>
              <span className="hidden text-left leading-tight md:block">
                <span className="block text-base font-semibold">
                  {me.person.name ?? 'Name not received yet'}
                </span>
                <span className="block text-sm text-muted">{role?.label}</span>
              </span>
              <ChevronDown className="hidden size-4 text-muted md:block" aria-hidden="true" />
            </button>

            <section
              aria-label="Who is working"
              className={`${open ? '' : 'hidden'} absolute right-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-card p-4 shadow-lg`}
            >
              <p className="text-lg font-semibold">{me.person.name ?? 'Name not received yet'}</p>
              {me.roles.length > 1 ? (
                <label className="mt-3 flex flex-col gap-1 text-base font-medium text-muted">
                  Working as
                  <select
                    value={role?.assignmentId}
                    onChange={(event) => session.pickRole(event.target.value)}
                    className="min-h-11 rounded-xl border border-line bg-card px-3 text-lg text-ink"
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

              <div
                role="group"
                aria-label="Theme"
                className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-hover p-1"
              >
                {THEMES.map(([mode, name, Icon]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={theme === mode}
                    onClick={() => setTheme(mode)}
                    className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-base font-medium ${
                      theme === mode ? 'bg-card text-ink shadow-xs' : 'text-muted'
                    }`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {name}
                  </button>
                ))}
              </div>

              <Link
                to="/me/signin"
                className="mt-3 flex min-h-11 items-center rounded-xl px-2 text-lg font-medium hover:bg-hover"
              >
                Your sign-in
              </Link>
              {props.onChangePerson !== undefined && (
                <button
                  type="button"
                  onClick={props.onChangePerson}
                  className="mt-1 min-h-11 w-full rounded-xl border border-line px-4 text-lg font-semibold hover:bg-hover"
                >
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
        <main className="mx-auto w-full max-w-[1280px] px-4 py-5 md:px-14 md:py-8">
          {props.children}
        </main>
      </div>
    </div>
  );
}

/**
 * One box on every screen (Batch 17): a paper by its name, its words, its summary or its matter, every
 * version, and the mails. On a phone it is a button that opens the search screen.
 */
function TopSearch() {
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  return (
    <>
      <Link
        to="/search"
        aria-label="Find a paper or a mail"
        className="grid size-11 place-items-center rounded-xl text-muted hover:bg-hover md:hidden"
      >
        <Search className="size-5" aria-hidden="true" />
      </Link>
      <form
        role="search"
        className="hidden w-full max-w-sm items-center gap-2 rounded-xl border border-line bg-paper px-3 md:flex"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim().length >= 2)
            void navigate(`/search?q=${encodeURIComponent(typed.trim())}`);
        }}
      >
        <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Find a paper or a mail</span>
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Find a paper or a mail"
            className="min-h-11 w-full bg-transparent text-base outline-none"
          />
        </label>
      </form>
    </>
  );
}
