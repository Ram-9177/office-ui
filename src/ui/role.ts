import { useQuery } from '@tanstack/react-query';
import { fetchLists, type Me, type MyRole } from '../api';
import { useSession } from '../session';

/** The role the person is working in: the one they picked, or their first. */
export function useRole(me: Me): MyRole | undefined {
  const { roleId } = useSession();
  return me.roles.find((each) => each.assignmentId === roleId) ?? me.roles[0];
}

/**
 * What the screen offers. A button shows only when the role in use holds its permission; the server
 * decides again when it is pressed, and for the place it is pressed in.
 */
export function useCan(me: Me): (permission: string) => boolean {
  const role = useRole(me);
  return (permission) => role?.permissions.includes(permission) ?? false;
}

/** Does any role the person holds carry this? For what they may see, whichever role they work in. */
export const holds = (me: Me, permission: string): boolean =>
  me.roles.some((role) => role.permissions.includes(permission));

/** The pick lists every screen shares: read once, and kept. */
export const useLists = () =>
  useQuery({ queryKey: ['lists'], queryFn: fetchLists, staleTime: Infinity });
