import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreenGuard } from '../src/ui/ScreenGuard';

// 21 Dec 2026 review: a fault while drawing one screen left the whole app blank, menu and all, so the
// person had no way on but to reload. Now the screen says so and the menu stays.

function Broken(): never {
  throw new Error('a screen broke');
}

// React tells the console about a caught fault; keep the test output quiet.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('a screen that breaks', () => {
  it('says the page stopped working and what to do, without the fault’s own words', () => {
    render(
      <ScreenGuard place="/documents/1">
        <Broken />
      </ScreenGuard>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'This page stopped working.' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open it again' })).toBeTruthy();
    expect(screen.queryByText(/a screen broke/)).toBeNull();
  });

  it('clears when the person goes to another page', () => {
    const { rerender } = render(
      <ScreenGuard place="/documents/1">
        <Broken />
      </ScreenGuard>,
    );
    rerender(
      <ScreenGuard place="/inbox">
        <p>The inbox</p>
      </ScreenGuard>,
    );
    expect(screen.getByText('The inbox')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
