import { AssistantScreen } from './screens/Assistant';
import { EditorScreen, NewPaperScreen } from './screens/Editor';
import { LetterheadsScreen } from './screens/Letterheads';
import { SettingsScreen } from './screens/Settings';
import { TodayScreen } from './screens/Today';
import { ConnectionsScreen } from './screens/Connections';
import { ForgotScreen, ResetScreen } from './screens/Reset';
import { SetupScreen } from './screens/Setup';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { FlaskConical } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { ScreenGuard } from './ui/ScreenGuard';
import { fetchMe, noSignal, sentenceOf, signOutEverywhere, whenRolesChange, type Me } from './api';
import { MENU, menuFor, type MenuItem } from './menu';
import { KeepBusinesses, PeopleAndRoles } from './screens/Admin';
import { AiConnectionsScreen } from './screens/AiConnections';
import { BusinessesScreen, BusinessScreen } from './screens/Businesses';
import { DocumentScreen } from './screens/Document';
import { HistoryScreen } from './screens/History';
import { InboxScreen } from './screens/Inbox';
import { MailScreen } from './screens/Mail';
import { MatterScreen } from './screens/Matter';
import { PrintLookupScreen } from './screens/PrintLookup';
import { RegisterScreen } from './screens/Register';
import { SearchScreen } from './screens/Search';
import { SsoCallback } from './screens/screens';
import { SignIn, SignInForm } from './screens/SignIn';
import { OldFiles } from './screens/OldFiles';
import { Logins, MySignIn } from './screens/Logins';
import { People, PersonScreen } from './screens/People';
import { watchIdle } from './idle';
import { IDLE_MINUTES, session, useSession } from './session';
import { Shell } from './shell/Shell';
import { useRole } from './ui/role';
import { Empty, Failed, Loading, NoSignal } from './ui/states';

/** The permission every role holds. The dev-only bench hangs its menu line on it. */
const ENTER = 'office.me.view';
// Loaded only in development. A production build does not contain the dev page or the bench at all.
const DevPage = __OFFICE_DEV_SERVER__ ? lazy(() => import('./screens/DevPage')) : null;
const BenchPage = __OFFICE_DEV_SERVER__ ? lazy(() => import('./screens/BenchPage')) : null;
// Written so that a build drops the line and its address altogether, not only the page behind them.
const BENCH_LINE: MenuItem[] = __OFFICE_DEV_SERVER__
  ? [{ label: 'Test bench', to: '/bench', permission: ENTER, icon: FlaskConical }]
  : [];

/** A screen that stands alone, outside the shell: while the roles are read, or when they cannot be. */
const Alone = ({ children }: { children: ReactNode }) => (
  <main className="min-h-dvh pb-10">{children}</main>
);

/** Everything behind the sign-in: the person's roles, then the shell with the screens inside. */
function Signed({ dev, menu }: { dev: boolean; menu: readonly MenuItem[] }) {
  const { pass, visit } = useSession();
  const me = useQuery({ queryKey: ['me', visit], queryFn: fetchMe, enabled: pass !== null });
  const Bench = dev ? BenchPage : null;
  const place = useLocation().pathname;

  if (pass === null) return <SignIn dev={dev} />;
  if (me.isPending) {
    return (
      <Alone>
        <Loading page what="your roles" />
      </Alone>
    );
  }
  if (me.isError) {
    const retry = () => void me.refetch();
    const changePerson = dev ? (
      <button
        type="button"
        onClick={() => session.signOut()}
        className="mx-auto block min-h-11 rounded-xl border border-line px-6 text-lg font-semibold hover:bg-card"
      >
        Pick another person
      </button>
    ) : null;
    if (noSignal(me.error)) {
      return (
        <Alone>
          <NoSignal page onRetry={retry} />
        </Alone>
      );
    }
    if (isAxiosError(me.error) && me.error.response?.status === 403) {
      return (
        <Alone>
          <Failed page title="You have no role in the office yet." hint={sentenceOf(me.error)} />
          {changePerson}
        </Alone>
      );
    }
    return (
      <Alone>
        <Failed page title="Your roles could not be loaded." onRetry={retry} />
        {changePerson}
      </Alone>
    );
  }

  return (
    <Shell
      me={me.data}
      menu={Bench === null ? menu : [...menu, ...BENCH_LINE]}
      onChangePerson={() => (dev ? session.signOut() : void signOutEverywhere())}
      changeWords={dev ? 'Pick another person' : 'Sign out'}
    >
      <ScreenGuard place={place}>
        <Routes>
          <Route index element={<Home me={me.data} menu={menu} />} />
          <Route path="/businesses" element={<BusinessesScreen />} />
          <Route path="/businesses/:id" element={<BusinessScreen me={me.data} />} />
          <Route path="/matters/:id" element={<MatterScreen me={me.data} />} />
          <Route path="/documents/:id" element={<DocumentScreen me={me.data} />} />
          <Route path="/documents/:id/write" element={<EditorScreen />} />
          <Route path="/write" element={<NewPaperScreen />} />
          <Route path="/p/:code" element={<PrintLookupScreen />} />
          <Route path="/inbox" element={<InboxScreen me={me.data} />} />
          <Route path="/mail" element={<MailScreen me={me.data} />} />
          <Route path="/register" element={<RegisterScreen me={me.data} />} />
          <Route path="/search" element={<SearchScreen me={me.data} />} />
          <Route path="/assistant" element={<AssistantScreen />} />
          <Route path="/admin/businesses" element={<KeepBusinesses me={me.data} />} />
          <Route path="/admin/roles" element={<PeopleAndRoles me={me.data} />} />
          <Route path="/admin/people" element={<People me={me.data} />} />
          <Route path="/admin/people/:id" element={<PersonScreen me={me.data} />} />
          <Route path="/history" element={<HistoryScreen />} />
          <Route path="/old-files" element={<OldFiles />} />
          <Route path="/letterheads" element={<LetterheadsScreen />} />
          <Route path="/admin/settings" element={<SettingsScreen />} />
          <Route path="/admin/logins" element={<Logins me={me.data} />} />
          <Route path="/ai" element={<AiConnectionsScreen me={me.data} />} />
          <Route path="/admin/connections" element={<ConnectionsScreen />} />
          <Route path="/me/signin" element={<MySignIn />} />
          {__OFFICE_DEV_SERVER__ && Bench !== null && (
            <Route
              path="/bench"
              element={
                <Suspense fallback={<Loading what="the test bench" />}>
                  <Bench />
                </Suspense>
              }
            />
          )}
          <Route path="*" element={<Empty page title="There is nothing at this address." />} />
        </Routes>
      </ScreenGuard>
    </Shell>
  );
}

/**
 * The first page after sign-in. The list of Businesses needs its own permission; a person whose role in
 * use has not got it goes to the first page of their own menu instead, never to a page that would
 * refuse them.
 */
function Home({ me, menu }: { me: Me; menu: readonly MenuItem[] }) {
  const role = useRole(me);
  const permissions = role?.permissions ?? [];
  // The morning page first, for everyone who reads the office's papers (Batch 17).
  if (permissions.includes('office.document.view')) return <TodayScreen me={me} />;
  if (permissions.includes('office.business.view')) return <BusinessesScreen />;
  const first = menuFor(menu, permissions, role?.businessId == null).find(
    (item) => item.to !== '/',
  );
  if (first === undefined) {
    return (
      <Empty
        page
        title="There is nothing to open in this role."
        hint="This role is a trust given by name. Switch to your working role."
      />
    );
  }
  return <Navigate to={first.to} replace />;
}

/**
 * The web app. `dev` and `menu` are given only by tests; a running app takes `dev` from how it is
 * served (true only under Vite's dev server, never in a build) and the menu from `src/menu.ts`.
 */
export function App({
  dev = __OFFICE_DEV_SERVER__,
  menu = MENU,
}: {
  dev?: boolean;
  menu?: readonly MenuItem[];
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        // A screen's answers are forgotten a minute after the screen is left (13 Dec, Sri: as little
        // of the office's data in the browser, for as short a time, as the work needs).
        defaultOptions: {
          queries: { retry: false, refetchOnWindowFocus: false, gcTime: 60_000 },
        },
      }),
  );

  // Signed out, by the person, by a 401 or after 15 minutes without use: everything read is forgotten.
  // Only at the moment of signing out: a 401 that finds no one signed in must not wipe and ask again.
  useEffect(() => {
    let was = session.get().pass;
    return session.subscribe(() => {
      const now = session.get().pass;
      if (was !== null && now === null) client.clear();
      was = now;
    });
  }, [client]);

  // 15 minutes without a tap, a key or a scroll: the server ends the sign-in, and the app forgets.
  useEffect(
    () =>
      watchIdle({
        minutes: IDLE_MINUTES,
        signedIn: () => session.get().pass !== null,
        onIdle: () => void signOutEverywhere().finally(() => session.signOut('idle')),
      }),
    [],
  );

  // When the API says a role is no longer what the screen thinks, the roles are read again.
  useEffect(() => {
    const readAgain = () => void client.invalidateQueries({ queryKey: ['me'] });
    // Looked at again after a while: the roles and the office's time are read afresh.
    const lookedAt = () => {
      if (document.visibilityState === 'visible') readAgain();
    };
    whenRolesChange(readAgain);
    document.addEventListener('visibilitychange', lookedAt);
    return () => {
      whenRolesChange(() => {});
      document.removeEventListener('visibilitychange', lookedAt);
    };
  }, [client]);

  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Routes>
          {dev && DevPage !== null && (
            <Route
              path="/dev"
              element={
                <Suspense fallback={<Loading what="the dev page" />}>
                  <DevPage />
                </Suspense>
              }
            />
          )}
          <Route path="/sso-callback" element={<SsoCallback />} />
          <Route path="/signin" element={<SignInForm dev={dev} />} />
          <Route path="/setup" element={<SetupScreen />} />
          <Route path="/forgot" element={<ForgotScreen />} />
          <Route path="/reset" element={<ResetScreen />} />
          <Route path="*" element={<Signed dev={dev} menu={menu} />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
