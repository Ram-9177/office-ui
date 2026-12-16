/**
 * Signs out after a time without use (13 Dec, Sri: nothing of the office left in an open browser).
 * Any tap, key, wheel or touch counts as use. `onIdle` runs once; watching starts again only when
 * `watchIdle` is called again.
 */
export function watchIdle(options: {
  minutes: number;
  onIdle: () => void;
  /** Whether someone is signed in now: no one, nothing to end. */
  signedIn: () => boolean;
  now?: () => number;
  checkEveryMs?: number;
}): () => void {
  const now = options.now ?? Date.now;
  let last = now();
  const used = () => {
    last = now();
  };
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
  events.forEach((name) => window.addEventListener(name, used, { passive: true }));
  const check = window.setInterval(() => {
    if (!options.signedIn()) {
      last = now();
      return;
    }
    if (now() - last >= options.minutes * 60_000) {
      last = now();
      options.onIdle();
    }
  }, options.checkEveryMs ?? 30_000);
  return () => {
    events.forEach((name) => window.removeEventListener(name, used));
    window.clearInterval(check);
  };
}
