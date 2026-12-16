import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';
import { HERE_EVERY_MS, usePresence } from '../src/screens/Paper';
import { session } from '../src/session';
import { fakeApi, usual, type Call } from './support/api';

/** 16 Dec audit: an open paper says "I am here" less often, and not at all from a background tab. */
let calls: Call[];
const here = () => calls.filter((c) => c.url === '/documents/doc-1/here').length;
const show = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, (call) =>
    call.url === '/documents/doc-1/here' ? { status: 200, data: { others: [] } } : usual(call),
  );
  session.signIn('pass-of-babu');
  vi.useFakeTimers();
  show('visible');
});
afterEach(() => {
  vi.useRealTimers();
  show('visible');
});

describe('who is here', () => {
  it('says so at once, then every 8 seconds, never every 3', async () => {
    expect(HERE_EVERY_MS).toBeGreaterThanOrEqual(8_000);
    // The server forgets a person after 20 seconds: two beats must fit inside that.
    expect(HERE_EVERY_MS * 2).toBeLessThan(20_000);
    const { unmount } = renderHook(() => usePresence('doc-1', null, 'reading'));
    await vi.advanceTimersByTimeAsync(400);
    const first = here();
    expect(first).toBeGreaterThanOrEqual(1);
    await vi.advanceTimersByTimeAsync(HERE_EVERY_MS * 3);
    expect(here() - first).toBe(3);
    unmount();
  });

  it('a background tab asks the server nothing, and says "here" again the moment it comes back', async () => {
    const { unmount } = renderHook(() => usePresence('doc-1', null, 'reading'));
    await vi.advanceTimersByTimeAsync(400);
    show('hidden');
    const before = here();
    await vi.advanceTimersByTimeAsync(HERE_EVERY_MS * 10);
    expect(here()).toBe(before);
    show('visible');
    await vi.advanceTimersByTimeAsync(1);
    expect(here()).toBe(before + 1);
    unmount();
  });
});
