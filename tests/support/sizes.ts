import { beforeEach, describe } from 'vitest';

/** The four test sizes of `docs/Four_devices.md`, section 2. The POS and the two hand devices are touched. */
export const SIZES = [
  { device: 'mobile', width: 390, height: 844, touch: true },
  { device: 'tablet', width: 1180, height: 820, touch: true },
  { device: 'POS', width: 1366, height: 768, touch: true },
  { device: 'desktop', width: 1440, height: 900, touch: false },
] as const;
export type Size = (typeof SIZES)[number];

/**
 * Answers a media query as a browser of this size would: widths, heights, the kind of pointer.
 * A query it does not know is refused, never guessed: add it here when a screen first needs it.
 */
export function answers(query: string, size: Size): boolean {
  return query.split(' and ').every((part) => {
    const found = /^\(\s*([a-z-]+)\s*:\s*([^)]+?)\s*\)$/.exec(part.trim());
    const feature = found?.[1] ?? '';
    const value = found?.[2] ?? '';
    const px = () => parseFloat(value) * (value.endsWith('rem') ? 16 : 1);

    switch (feature) {
      case 'min-width':
        return size.width >= px();
      case 'max-width':
        return size.width <= px();
      case 'min-height':
        return size.height >= px();
      case 'max-height':
        return size.height <= px();
      case 'pointer':
        return value === (size.touch ? 'coarse' : 'fine');
      case 'hover':
        return value === (size.touch ? 'none' : 'hover');
      case 'orientation':
        return value === (size.width >= size.height ? 'landscape' : 'portrait');
      default:
        throw new Error(
          `The test window cannot answer "${query}" yet. Add it to tests/support/sizes.ts.`,
        );
    }
  });
}

/** Makes the test window this size. jsdom lays nothing out, so this is what a screen can ask about. */
export function setSize(size: Size): void {
  const quiet = () => undefined;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: size.width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: size.height });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: answers(query, size),
      media: query,
      onchange: null,
      addEventListener: quiet,
      removeEventListener: quiet,
      addListener: quiet,
      removeListener: quiet,
      dispatchEvent: () => false,
    }),
  });
  window.dispatchEvent(new Event('resize'));
}

/**
 * Runs a screen's tests once at each of the four sizes (`office-ui/CLAUDE.md`, Tests).
 * The same tests must pass at every size: a device changes the layout, never what a person may do
 * or which numbers they see. Whether a screen fits, and how big its text and targets are, can only
 * be seen in a real browser: that part of the screen check runs there (docs index, question 20).
 */
export function atEachSize(tests: (size: Size) => void): void {
  describe.each(SIZES)('on $device, $width × $height', (size) => {
    beforeEach(() => setSize(size));
    tests(size);
  });
}
