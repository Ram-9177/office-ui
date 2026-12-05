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
  SlidersHorizontal,
  Stamp,
  Sun,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { MyRole } from './api';

/** One line of the menu: where it goes, and the permission a person needs to see it. */
export interface MenuItem {
  label: string;
  to: string;
  permission: string;
  icon: LucideIcon;
}

/**
 * The menu. A line shows only to a person whose role holds its permission: the menu comes from
 * permissions, never from the name of a role. Each step adds the line of the screen it builds.
 */
export const MENU: readonly MenuItem[] = [
  { label: 'Today', to: '/', permission: 'office.document.view', icon: Sun },
  { label: 'Businesses', to: '/businesses', permission: 'office.business.view', icon: LibraryBig },
  { label: 'Search', to: '/search', permission: 'office.search.use', icon: Search },
  { label: 'Inbox', to: '/inbox', permission: 'office.inbox.view', icon: Inbox },
  { label: 'Mail', to: '/mail', permission: 'office.mail.view', icon: Mail },
  { label: 'Register', to: '/register', permission: 'office.register.view', icon: BookOpenText },
  {
    label: 'Keep the list',
    to: '/admin/businesses',
    permission: 'office.business.manage',
    icon: Building2,
  },
  {
    label: 'People and roles',
    to: '/admin/people',
    permission: 'office.role.view',
    icon: UsersRound,
  },
  { label: 'Old files', to: '/old-files', permission: 'office.legacy.manage', icon: Archive },
  {
    label: 'Letterheads',
    to: '/letterheads',
    permission: 'office.letterhead.manage',
    icon: Stamp,
  },
  { label: 'Logins', to: '/admin/logins', permission: 'office.login.manage', icon: KeyRound },
  { label: 'AI apps', to: '/ai', permission: 'office.ai.manage', icon: Bot },
  {
    label: 'Connections',
    to: '/admin/connections',
    permission: 'office.connection.manage',
    icon: PlugZap,
  },
  {
    label: 'Settings',
    to: '/admin/settings',
    permission: 'office.setting.manage',
    icon: SlidersHorizontal,
  },
  { label: 'History', to: '/history', permission: 'office.history.view', icon: History },
];

/** The lines a person may see, given the permissions of the role they are working in. */
export const menuFor = (menu: readonly MenuItem[], permissions: readonly string[]): MenuItem[] =>
  menu.filter((item) => permissions.includes(item.permission));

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
