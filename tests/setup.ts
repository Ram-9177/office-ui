import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Each test starts with an empty page.
afterEach(() => {
  cleanup();
});

// jsdom lays nothing out, so it has no getClientRects or getBoundingClientRect on text. The editor
// asks for them to scroll the writing into view (Batch 33, after a new page): an empty answer is what
// a page with no layout would give.
const noRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
const noBox = () => ({
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  width: 0,
  height: 0,
  toJSON: () => ({}),
});
const layoutless: unknown[] = [Element.prototype, Range.prototype, Text.prototype];
for (const kind of layoutless as Record<string, unknown>[]) {
  kind.getClientRects ??= noRects;
  kind.getBoundingClientRect ??= noBox;
}
