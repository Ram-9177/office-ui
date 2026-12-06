import { useSyncExternalStore } from 'react';

/**
 * Who is signed in, for as long as this page is open.
 *
 * The pass lives in memory and nowhere else: never in `localStorage`, never in `sessionStorage`, never
 * in a cookie (build guide §3.4). Reloading the page forgets it, and the person signs in again.
 * `roleId` is the role the person is working in: the id of one of their assignments.
 */
export interface Session {
  pass: string | null;
  roleId: string | null;
  /** Goes up with every sign-in, so that nothing read for one person is ever shown to the next. */
  visit: number;
}

let state: Session = { pass: null, roleId: null, visit: 0 };
const listeners = new Set<() => void>();
const set = (next: Session) => {
  state = next;
  listeners.forEach((listener) => listener());
};

export const session = {
  get: (): Session => state,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  signIn: (pass: string) => set({ pass, roleId: null, visit: state.visit + 1 }),
  /** The same person with a newer pass: the test bench hands one back when it moves the clock. */
  renew: (pass: string) => set({ ...state, pass }),
  pickRole: (roleId: string) => set({ ...state, roleId }),
  signOut: () => set({ pass: null, roleId: null, visit: state.visit }),
};

export function useSession(): Session {
  return useSyncExternalStore(session.subscribe, session.get);
}
