import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { officeDay, officeTime } from '../src/time';
import { ANAND, fakeApi, TIME, usual, type Call } from './support/api';
import { atEachSize } from './support/sizes';

let calls: Call[];
const officeSays = (time: { now: string; stands: boolean }) => {
  calls = fakeApi(api, (call) =>
    call.url === '/me' ? { status: 200, data: { ...ANAND, time } } : usual(call),
  );
};
beforeEach(() => {
  session.signOut();
  window.history.replaceState(null, '', '/');
  officeSays(TIME);
  session.signIn('pass-of-anand');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a day with no time, as the office says it', () => {
  it('is written day first, with the month in letters', () => {
    expect(officeDay('2026-11-11')).toBe('11 Nov 2026');
    expect(officeDay('2026-01-05')).toBe('5 Jan 2026');
  });
});

describe('a moment, as the office says it', () => {
  it('is in India time, whatever the device is set to', () => {
    expect(officeTime('2026-11-11T03:20:00.000Z')).toBe('Wed 11 Nov · 08:50');
    expect(officeTime(new Date('2026-11-11T09:20:00+05:30'))).toBe('Wed 11 Nov · 09:20');
    // Midnight is 00:00 of the new day, and a moment late in the evening abroad is the next day here.
    expect(officeTime('2026-11-10T18:30:00.000Z')).toBe('Wed 11 Nov · 00:00');
    expect(officeTime('2026-11-30T18:29:00.000Z')).toBe('Mon 30 Nov · 23:59');
  });
});

atEachSize(() => {
  describe("the shell shows Office's time, never the device's", () => {
    const counting = () =>
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });

    it('as the server told it', async () => {
      render(<App dev />);

      const shown = await screen.findByText('Wed 11 Nov · 08:50');
      expect(shown.tagName).toBe('TIME');
      expect(shown.getAttribute('datetime')).toBe(TIME.now);
      expect(screen.queryByText(/the clock stands/)).toBeNull();
    });

    it('between two answers it counts on from the server, so a phone with a wrong clock shows the right time', async () => {
      counting();
      vi.setSystemTime(new Date('2031-01-01T00:00:00Z')); // the device believes it is 2031
      render(<App dev />);
      await screen.findByText('Wed 11 Nov · 08:50');

      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(screen.getByText('Wed 11 Nov · 08:51')).toBeTruthy();
    });

    it('when the clock of the test bench stands, it says so and counts nothing', async () => {
      officeSays({ now: TIME.now, stands: true });
      counting();
      render(<App dev />);
      await screen.findByText('Wed 11 Nov · 08:50');

      act(() => {
        vi.advanceTimersByTime(600_000);
      });

      expect(screen.getByText('Wed 11 Nov · 08:50')).toBeTruthy();
      expect(screen.getByText(/the clock stands \(test bench\)/)).toBeTruthy();
    });

    it('looked at again after a while, the roles and the time are read afresh', async () => {
      render(<App dev />);
      await screen.findByText('Wed 11 Nov · 08:50');
      const asked = () => calls.filter((call) => call.url === '/me').length;
      const before = asked();
      officeSays({ now: '2026-11-11T04:10:00.000Z', stands: false });

      fireEvent(document, new Event('visibilitychange'));

      expect(await screen.findByText('Wed 11 Nov · 09:40')).toBeTruthy();
      await waitFor(() => expect(asked()).toBe(1));
      expect(before).toBe(1);
    });
  });
});
