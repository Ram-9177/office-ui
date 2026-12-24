import {
  Archive,
  BookOpenText,
  Bot,
  Building2,
  History,
  KeyRound,
  Inbox,
  LibraryBig,
  PlugZap,
  Mail,
  Search,
  Sparkles,
  SlidersHorizontal,
  Stamp,
  Sun,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { MyRole } from './api';

/** The three parts of the sidebar, in order. */
export type MenuGroup = 'work' | 'records' | 'admin';
export const GROUPS: readonly { id: MenuGroup; label: string }[] = [
  { id: 'work', label: 'Daily work' },
  { id: 'records', label: 'Papers and records' },
  { id: 'admin', label: 'Office admin' },
];

/** One line of the menu: where it goes, the permission a person needs to see it, and its part. */
export interface MenuItem {
  label: string;
  to: string;
  permission: string;
  icon: LucideIcon;
  group?: MenuGroup;
  /** The screen covers the whole office: a role for one Business only does not open it. */
  wholeOffice?: true;
}

/**
 * The menu. A line shows only to a person whose role holds its permission: the menu comes from
 * permissions, never from the name of a role. Each step adds the line of the screen it builds.
 */
export const MENU: readonly MenuItem[] = [
  { label: 'Today', to: '/', permission: 'office.document.view', icon: Sun, group: 'work' },
  {
    label: 'Businesses',
    to: '/businesses',
    permission: 'office.business.view',
    icon: LibraryBig,
    group: 'records',
  },
  { label: 'Search', to: '/search', permission: 'office.search.use', icon: Search, group: 'work' },
  // Batch 37: full Claude inside the app (Sri: instead of the Claude app).
  {
    label: 'Assistant',
    to: '/assistant',
    permission: 'office.assistant.use',
    icon: Sparkles,
    group: 'work',
    wholeOffice: true,
  },
  { label: 'Inbox', to: '/inbox', permission: 'office.inbox.view', icon: Inbox, group: 'work' },
  { label: 'Mail', to: '/mail', permission: 'office.mail.view', icon: Mail, group: 'work' },
  {
    label: 'Register',
    to: '/register',
    permission: 'office.register.view',
    icon: BookOpenText,
    group: 'records',
  },
  {
    label: 'Add or close Businesses',
    to: '/admin/businesses',
    permission: 'office.business.manage',
    icon: Building2,
    group: 'admin',
    wholeOffice: true,
  },
  {
    label: 'People and roles',
    to: '/admin/people',
    permission: 'office.role.view',
    icon: UsersRound,
    group: 'admin',
    wholeOffice: true,
  },
  {
    label: 'Old files',
    to: '/old-files',
    permission: 'office.legacy.manage',
    icon: Archive,
    group: 'admin',
  },
  {
    label: 'Letterheads',
    to: '/letterheads',
    permission: 'office.letterhead.manage',
    icon: Stamp,
    group: 'admin',
    wholeOffice: true,
  },
  {
    label: 'Logins',
    to: '/admin/logins',
    permission: 'office.login.manage',
    icon: KeyRound,
    group: 'admin',
    wholeOffice: true,
  },
  {
    label: 'AI apps',
    to: '/ai',
    permission: 'office.ai.manage',
    icon: Bot,
    group: 'admin',
    wholeOffice: true,
  },
  {
    label: 'Connections',
    to: '/admin/connections',
    permission: 'office.connection.manage',
    icon: PlugZap,
    group: 'admin',
    wholeOffice: true,
  },
  {
    label: 'Settings',
    to: '/admin/settings',
    permission: 'office.setting.manage',
    icon: SlidersHorizontal,
    group: 'admin',
    wholeOffice: true,
  },
  {
    label: 'History',
    to: '/history',
    permission: 'office.history.view',
    icon: History,
    group: 'records',
    wholeOffice: true,
  },
];

/**
 * The lines a person may see, given the permissions of the role they are working in, part by part
 * (daily work first), keeping the order of the list inside each part.
 */
export const menuFor = (
  menu: readonly MenuItem[],
  permissions: readonly string[],
  wholeOffice = true,
): MenuItem[] => {
  const mine = menu.filter(
    (item) => permissions.includes(item.permission) && (wholeOffice || item.wholeOffice !== true),
  );
  const rank = (item: MenuItem) => GROUPS.findIndex((group) => group.id === (item.group ?? 'work'));
  return mine
    .map((item, at) => ({ item, at }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.at - b.at)
    .map(({ item }) => item);
};

/** Where a role holds, in words: the whole office, or the one Business it names. */
export const scopeOf = (role: Pick<MyRole, 'campusName' | 'business'>): string =>
  role.business === null ? (role.campusName ?? 'the whole office') : `${role.business.name} only`;

/**
 * Where to go after sign-in: the place that was asked for, but only if it is a path inside this app.
 * An address that leads anywhere else is dropped, and the person lands on the first page.
 */
export function insideOffice(returnTo: string | null): string {
  if (returnTo === null) return '/';
  if (!returnTo.startsWith('/') || returnTo.startsWith('//') || returnTo.includes('\\')) return '/';
  return returnTo;
}
