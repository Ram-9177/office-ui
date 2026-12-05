import { useEffect, useState } from 'react';

/**
 * The Desk's theme switch: Auto (light from 7 am to 7 pm, dark after), Light or Dark. The choice is
 * kept on this device only; nothing about the person is. `index.html` applies it before the first paint.
 */
export type ThemeMode = 'auto' | 'light' | 'dark';
const KEY = 'office-theme';

const readMode = (): ThemeMode => {
  try {
    const kept = localStorage.getItem(KEY);
    return kept === 'light' || kept === 'dark' ? kept : 'auto';
  } catch {
    return 'auto';
  }
};

const apply = (mode: ThemeMode) => {
  const hour = new Date().getHours();
  document.documentElement.dataset.theme =
    mode === 'auto' ? (hour >= 7 && hour < 19 ? 'light' : 'dark') : mode;
};

export function useTheme(): [ThemeMode, (mode: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(readMode);
  useEffect(() => {
    apply(mode);
    if (mode !== 'auto') return undefined;
    // Auto follows the clock: checked once a minute while the app is open.
    const timer = window.setInterval(() => apply('auto'), 60_000);
    return () => window.clearInterval(timer);
  }, [mode]);
  const choose = (next: ThemeMode) => {
    try {
      if (next === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // A browser that keeps nothing still switches, for this visit.
    }
    setMode(next);
  };
  return [mode, choose];
}
