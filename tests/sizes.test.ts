import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { answers, atEachSize, SIZES } from './support/sizes';

const [mobile, tablet, pos, desktop] = SIZES;

describe('the test window answers as a device of its size would', () => {
  it('widths and heights, in px and in rem', () => {
    expect(answers('(min-width: 768px)', mobile)).toBe(false);
    expect(answers('(min-width: 768px)', tablet)).toBe(true);
    expect(answers('(min-width: 48rem) and (max-width: 1400px)', pos)).toBe(true);
    expect(answers('(min-width: 48rem) and (max-width: 1400px)', desktop)).toBe(false);
    expect(answers('(max-height: 800px)', pos)).toBe(true);
  });

  it('the pointer: the phone, the tablet and the POS are touched, the desktop has a mouse', () => {
    expect(SIZES.map((size) => answers('(pointer: coarse)', size))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(answers('(hover: hover)', desktop)).toBe(true);
    expect(answers('(orientation: portrait)', mobile)).toBe(true);
  });

  it('a question it does not know is refused, never guessed', () => {
    expect(() => answers('(prefers-reduced-motion: reduce)', desktop)).toThrowError(
      /cannot answer/,
    );
    expect(() => answers('screen', desktop)).toThrowError(/cannot answer/);
  });
});

atEachSize((size) => {
  it('the window is that size, and says so when asked', () => {
    expect([window.innerWidth, window.innerHeight]).toEqual([size.width, size.height]);
    expect(window.matchMedia('(min-width: 768px)').matches).toBe(size.width >= 768);
  });
});

describe('browser walk of Batch 5 · nothing runs off the side at 768 wide', () => {
  it('the shell’s content column may shrink below its widest select (minmax(0,1fr), not 1fr)', () => {
    // At 768 wide, a select whose longest option is long ("Rice · batch RB-1102 · 5 kg · Block M · …")
    // pushed a 1fr column past the window: Batches and Cold chain ran 40 to 150 px off the side.
    const shell = readFileSync(path.resolve(__dirname, '../src/shell/Shell.tsx'), 'utf8');
    expect(shell).toContain('md:grid-cols-[19rem_minmax(0,1fr)]');
    expect(shell).not.toContain('md:grid-cols-[19rem_1fr]');
  });
});
