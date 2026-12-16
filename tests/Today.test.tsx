import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { fakeApi, usual, type Call } from './support/api';

/** 16 Dec (Sri): the office works at all hours, so Today says the same at any time. */
const at = (address: string) => window.history.replaceState(null, '', address);
const openAt = (now: string) => {
  fakeApi(api, (call: Call) => {
    const answer = usual(call);
    if (call.url !== '/me' || typeof answer !== 'object' || answer === undefined) return answer;
    return { ...answer, data: { ...(answer.data as object), time: { now, stands: false } } };
  });
  session.signIn('pass-of-babu');
  at('/');
  return render(<App dev={false} />);
};

beforeEach(() => session.signOut());

describe('Today at any hour', () => {
  for (const [when, now] of [
    ['early morning', '2026-11-11T00:30:00.000Z'],
    ['afternoon', '2026-11-11T09:00:00.000Z'],
    ['late night', '2026-11-11T20:30:00.000Z'],
  ] as const) {
    it(`greets the same way in the ${when}`, async () => {
      const { unmount } = openAt(now);
      const heading = await screen.findByRole('heading', { level: 1, name: /Babu/ });
      expect(heading.textContent).toMatch(/^Welcome/);
      expect(heading.textContent).not.toMatch(/morning|afternoon|evening/i);
      unmount();
    });
  }
});
