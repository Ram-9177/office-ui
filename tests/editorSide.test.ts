import { describe, expect, it } from 'vitest';
import { changesOf, linesOf, pagesOf, type DocNode } from '../src/screens/editorSide';

/** Batch 35: what sits beside the editor. */
const p = (text: string): DocNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content });

describe('the changes from the version opened', () => {
  it('names a changed line once, and lines added and taken out', () => {
    const before = linesOf(doc(p('To the Collector'), p('Sub: land'), p('Regards')));
    const after = linesOf(
      doc(p('To the District Collector'), p('Sub: land'), p('New line'), p('Regards')),
    );
    expect(changesOf(before, after).map((c) => c.kind)).toEqual([
      'changed',
      'same',
      'added',
      'same',
    ]);
    expect(changesOf(after, before).map((c) => c.kind)).toEqual([
      'changed',
      'same',
      'removed',
      'same',
    ]);
  });

  it('reads lists, tables, pictures, signatures and new pages as lines', () => {
    const lines = linesOf(
      doc(
        {
          type: 'orderedList',
          content: [
            { type: 'listItem', content: [p('One')] },
            { type: 'listItem', content: [p('Two')] },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [p('A')] },
                { type: 'tableCell', content: [p('Jan')] },
              ],
            },
          ],
        },
        { type: 'image', attrs: { src: 'data:image/png;base64,AA', width: 100, alt: 'Seal' } },
        { type: 'pageBreak' },
        { type: 'image', attrs: { src: 'data:image/png;base64,AA', width: 100, signature: true } },
      ),
    );
    expect(lines).toEqual([
      '1. One',
      '2. Two',
      'A | Jan',
      '[Picture: Seal]',
      '— new page —',
      '[Signature]',
    ]);
  });

  it('no change gives no changes', () => {
    const lines = linesOf(doc(p('Same'), p('Words')));
    expect(changesOf(lines, lines).every((c) => c.kind === 'same')).toBe(true);
  });
});

describe('the pages as they print', () => {
  it('a new page starts at every page break', () => {
    expect(
      pagesOf(doc(p('1'), { type: 'pageBreak' }, p('2'), { type: 'pageBreak' }, p('3'))).map(
        (page) => page.length,
      ),
    ).toEqual([1, 1, 1]);
  });
});
