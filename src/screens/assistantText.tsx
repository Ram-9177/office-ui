import type { ReactNode } from 'react';

/**
 * The Assistant's answers come in plain text with a little Markdown (headings, lists, **bold**). Here
 * they are read into blocks: shown as headings, lists and paragraphs, never as HTML (nothing an answer
 * says is ever run as code), and turned into a Word paper for the office's editor.
 */
export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'paragraph'; text: string };

const BULLET = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/;

export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const endParagraph = () => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
    const bullet = BULLET.exec(line);
    if (heading !== null) {
      endParagraph();
      blocks.push({ kind: 'heading', text: heading[1]!.trim() });
    } else if (bullet !== null) {
      endParagraph();
      const ordered = bullet[1] !== undefined;
      const last = blocks.at(-1);
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(bullet[2]!.trim());
      else blocks.push({ kind: 'list', ordered, items: [bullet[2]!.trim()] });
    } else if (line.trim() === '') {
      endParagraph();
    } else {
      paragraph.push(line);
    }
  }
  endParagraph();
  return blocks;
}

/** A line with its **bold** parts made strong, as text: never as HTML. */
export function withBold(line: string): ReactNode[] {
  return line
    .split(/(\*\*[^*]+\*\*)/g)
    .filter((piece) => piece !== '')
    .map((piece, i) =>
      /^\*\*[^*]+\*\*$/.test(piece) ? <strong key={i}>{piece.slice(2, -2)}</strong> : piece,
    );
}

/** The answer as it shows: headings, lists and paragraphs. */
export function Answer({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3 text-lg leading-relaxed">
      {blocksOf(text).map((block, i) => {
        if (block.kind === 'heading')
          return (
            <h3 key={i} className="text-xl font-bold">
              {withBold(block.text)}
            </h3>
          );
        if (block.kind === 'list') {
          const List = block.ordered ? 'ol' : 'ul';
          return (
            <List key={i} className={`${block.ordered ? 'list-decimal' : 'list-disc'} pl-7`}>
              {block.items.map((item, j) => (
                <li key={j}>{withBold(item)}</li>
              ))}
            </List>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {withBold(block.text)}
          </p>
        );
      })}
    </div>
  );
}

type Inline = { type: 'text'; text: string; marks?: { type: 'bold' }[] };
const inline = (line: string): Inline[] =>
  line
    .split(/(\*\*[^*]+\*\*)/g)
    .filter((piece) => piece !== '')
    .map((piece) =>
      /^\*\*[^*]+\*\*$/.test(piece)
        ? { type: 'text', text: piece.slice(2, -2), marks: [{ type: 'bold' }] }
        : { type: 'text', text: piece },
    );
const paragraphOf = (line: string) =>
  line.trim() === '' ? { type: 'paragraph' } : { type: 'paragraph', content: inline(line) };

/** The answer as a paper for the office's editor: its headings, lists and paragraphs, its bold kept. */
export function paperOf(text: string): { type: 'doc'; content: object[] } {
  const content = blocksOf(text).flatMap((block): object[] => {
    if (block.kind === 'heading')
      return [{ type: 'heading', attrs: { level: 2 }, content: inline(block.text) }];
    if (block.kind === 'list')
      return [
        {
          type: block.ordered ? 'orderedList' : 'bulletList',
          content: block.items.map((item) => ({ type: 'listItem', content: [paragraphOf(item)] })),
        },
      ];
    return block.text.split('\n').map(paragraphOf);
  });
  return { type: 'doc', content: content.length > 0 ? content : [{ type: 'paragraph' }] };
}
