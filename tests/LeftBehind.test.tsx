import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { watchIdle } from '../src/idle';
import { session } from '../src/session';
import { fakeApi, usual, type Call } from './support/api';

/** 13 Dec (Sri): nothing of the office stays in the browser longer than the work needs. */
let calls: Call[];
const at = (address: string) => window.history.replaceState(null, '', address);

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  session.signIn('pass-of-babu');
  at('/');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('signed out after 15 minutes without use', () => {
  const watch = (signedIn = true) => {
    let clock = 0;
    const onIdle = vi.fn();
    vi.useFakeTimers();
    const stop = watchIdle({
      minutes: 15,
      onIdle,
      signedIn: () => signedIn,
      now: () => clock,
      checkEveryMs: 1000,
    });
    const pass = (minutes: number) => {
      clock += minutes * 60_000;
      vi.advanceTimersByTime(1000);
    };
    return { onIdle, pass, stop };
  };

  it('15 minutes without a tap ends it, once', () => {
    const { onIdle, pass, stop } = watch();
    pass(14);
    expect(onIdle).not.toHaveBeenCalled();
    pass(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
    pass(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
    stop();
  });

  it('a tap, a key or a scroll starts the 15 minutes again', () => {
    const { onIdle, pass, stop } = watch();
    for (const use of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
      pass(14);
      window.dispatchEvent(new Event(use));
    }
    pass(14);
    expect(onIdle).not.toHaveBeenCalled();
    stop();
  });

  it('no one signed in: nothing to end', () => {
    const { onIdle, pass, stop } = watch(false);
    pass(60);
    expect(onIdle).not.toHaveBeenCalled();
    stop();
  });
});

describe('nothing left behind at sign-out', () => {
  it('the sign-in page says why, after the app ended it', async () => {
    act(() => session.signOut('idle'));
    at('/signin');
    render(<App dev={false} />);
    expect(
      (await screen.findAllByRole('status')).some((s) =>
        /15 minutes without use/.test(s.textContent ?? ''),
      ),
    ).toBe(true);
  });

  it('signing out forgets every answer the page held: the next sign-in reads afresh', async () => {
    render(<App dev={false} />);
    await screen.findByRole('main');
    const before = calls.filter((c) => c.url === '/me').length;
    act(() => session.signOut());
    act(() => session.signIn('pass-of-babu'));
    await screen.findByRole('main');
    expect(calls.filter((c) => c.url === '/me').length).toBeGreaterThan(before);
  });
});
