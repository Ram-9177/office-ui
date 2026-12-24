import { render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { MENU } from '../src/menu';
import { calledBy } from '../src/ui/words';
import { Done, Failed } from '../src/ui/states';

// 21 Dec (Sri): friendly, the Kitchen's way: plain words, a ✓ when something is done, and a page that
// is not for your role says so instead of "could not be loaded" with a button that cannot help.

const refused = (status: number) =>
  new AxiosError('refused', 'ERR', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: 'You may not do that.', code: 'FORBIDDEN' },
  });

describe('a page that is not for your role', () => {
  it('says so, and offers the way home instead of "Try again"', () => {
    render(
      <MemoryRouter>
        <Failed
          page
          title="The settings could not be read."
          error={refused(403)}
          onRetry={() => {}}
        />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('heading', { name: 'This page is not part of your role.' }),
    ).toBeTruthy();
    expect(screen.getByText(/ask the admin/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the start page' }).getAttribute('href')).toBe(
      '/',
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('keeps "Try again" for a real failure', () => {
    render(
      <MemoryRouter>
        <Failed
          page
          title="The settings could not be read."
          error={refused(500)}
          onRetry={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'The settings could not be read.' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('a finished act', () => {
  it('is told with a ✓ and the words', () => {
    render(<Done>Saved as the next version.</Done>);
    const done = screen.getByRole('status');
    expect(done.textContent).toBe('✓ Saved as the next version.');
  });
});

describe('plain words', () => {
  it('the admin keeps the Businesses under a name that says so', () => {
    const labels = MENU.map((each) => each.label);
    expect(labels).toContain('Add or close Businesses');
    expect(labels).not.toContain('Keep the list');
  });
});

describe('how Home calls a person', () => {
  // 21 Dec review: "Welcome, KVK" for the Chairman. Initials are not a first name.
  it('keeps initials with the name, and a title with the name', () => {
    expect(calledBy('KVK Rao')).toBe('KVK Rao');
    expect(calledBy('K. V. K. Rao')).toBe('K. V. K. Rao');
    expect(calledBy('Dr Iyer')).toBe('Dr Iyer');
    expect(calledBy('Vinay Kumar')).toBe('Vinay');
    expect(calledBy('Sriram')).toBe('Sriram');
    expect(calledBy('')).toBe('');
  });
});
