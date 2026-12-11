import type { CSSProperties, ReactNode } from 'react';
import type { PageLayout } from '../api';

/**
 * Beside the editor (Batch 35, Sri, 11 Dec 2026: "preview side by side, comparison, both"): the paper
 * as it will print, page by page, and the changes from the version that was opened, both kept up to
 * date as the person writes. Built from the editor's own JSON with React, so nothing in a paper is
 * ever put on the screen as HTML.
 */

interface Mark {
  type: string;
  attrs?: { fontSize?: string | null };
}
export interface DocNode {
  type: string;
  text?: string;
  marks?: Mark[];
  attrs?: Record<string, unknown>;
  content?: DocNode[];
}

const PICTURE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/;

// ————— The paper as it prints —————

function inline(nodes: DocNode[] | undefined): ReactNode[] {
  return (nodes ?? []).map((node, i) => {
    if (node.type === 'hardBreak') return <br key={i} />;
    let out: ReactNode = node.text ?? '';
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') out = <strong>{out}</strong>;
      if (mark.type === 'italic') out = <em>{out}</em>;
      if (mark.type === 'underline') out = <u>{out}</u>;
      if (mark.type === 'textStyle' && typeof mark.attrs?.fontSize === 'string')
        out = <span style={{ fontSize: mark.attrs.fontSize }}>{out}</span>;
    }
    return <span key={i}>{out}</span>;
  });
}

const alignOf = (node: DocNode): CSSProperties | undefined => {
  const align = node.attrs?.textAlign;
  return align === 'center' || align === 'right' || align === 'justify'
    ? { textAlign: align }
    : undefined;
};

function block(node: DocNode, key: number): ReactNode {
  switch (node.type) {
    case 'paragraph':
      return (
        <p key={key} style={alignOf(node)}>
          {inline(node.content)}
          {(node.content ?? []).length === 0 && <br />}
        </p>
      );
    case 'heading': {
      const level = node.attrs?.level === 2 ? 'h2' : node.attrs?.level === 3 ? 'h3' : 'h1';
      const Tag = level;
      return (
        <Tag key={key} style={alignOf(node)}>
          {inline(node.content)}
        </Tag>
      );
    }
    case 'bulletList':
      return <ul key={key}>{(node.content ?? []).map(block)}</ul>;
    case 'orderedList':
      return <ol key={key}>{(node.content ?? []).map(block)}</ol>;
    case 'listItem':
      return <li key={key}>{(node.content ?? []).map(block)}</li>;
    case 'horizontalRule':
      return <hr key={key} />;
    case 'table':
      return (
        <table key={key}>
          <tbody>
            {(node.content ?? []).map((row, r) => (
              <tr key={r}>
                {(row.content ?? []).map((cell, c) => {
                  const Cell = cell.type === 'tableHeader' ? 'th' : 'td';
                  return (
                    <Cell
                      key={c}
                      colSpan={Number(cell.attrs?.colspan ?? 1)}
                      rowSpan={Number(cell.attrs?.rowspan ?? 1)}
                    >
                      {(cell.content ?? []).map(block)}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'image': {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src : '';
      if (!PICTURE.test(src)) return null;
      const signature = node.attrs?.signature === true;
      const align =
        node.attrs?.align === 'center' || node.attrs?.align === 'right' ? node.attrs.align : 'left';
      return (
        <figure key={key} className="office-picture" data-align={align}>
          <img
            src={src}
            width={Number(node.attrs?.width ?? 320)}
            alt={
              typeof node.attrs?.alt === 'string'
                ? node.attrs.alt
                : signature
                  ? 'Signature'
                  : 'Picture'
            }
          />
        </figure>
      );
    }
    default:
      return null;
  }
}

/** The pages: a new page starts at every page break. */
export const pagesOf = (doc: DocNode): DocNode[][] => {
  const pages: DocNode[][] = [[]];
  for (const node of doc.content ?? []) {
    if (node.type === 'pageBreak') pages.push([]);
    else pages[pages.length - 1]!.push(node);
  }
  return pages;
};

const SHAPE: Record<PageLayout['size'], number> = { A4: 297 / 210, Letter: 11 / 8.5 };
const MARGIN: Record<PageLayout['margins'], string> = { narrow: '6%', normal: '12%', wide: '18%' };

export function PrintPreview({ doc, page }: { doc: DocNode; page: PageLayout }) {
  const pages = pagesOf(doc);
  const tall = page.orientation === 'portrait' ? SHAPE[page.size] : 1 / SHAPE[page.size];
  return (
    <section aria-label="As it will print" className="flex flex-col gap-4">
      {pages.map((nodes, i) => (
        <article
          key={i}
          aria-label={`Page ${i + 1} of ${pages.length}`}
          className="office-editor relative mx-auto flex w-full max-w-[40rem] flex-col bg-white text-[0.8rem] shadow-md"
          style={{ minHeight: 0, aspectRatio: `1 / ${tall}`, padding: MARGIN[page.margins] }}
        >
          {page.header !== '' && (
            <p className="absolute inset-x-0 top-[3%] text-center text-xs text-muted">
              {page.header}
            </p>
          )}
          <div className="flex-1">{nodes.map(block)}</div>
          {(page.footer !== '' || page.pageNumbers) && (
            <p className="absolute inset-x-0 bottom-[3%] text-center text-xs text-muted">
              {[page.footer, page.pageNumbers ? `Page ${i + 1} of ${pages.length}` : '']
                .filter((each) => each !== '')
                .join(' · ')}
            </p>
          )}
        </article>
      ))}
      <p className="text-base text-muted">
        Pages break here where you start a new page. A very long page continues onto the next sheet
        when it prints.
      </p>
    </section>
  );
}

// ————— The changes from the version opened —————

/** Each block of the paper as one line of plain words, in reading order. */
export function linesOf(doc: DocNode): string[] {
  const lines: string[] = [];
  const words = (node: DocNode): string =>
    (node.content ?? [])
      .map((n) => (n.type === 'text' ? (n.text ?? '') : n.type === 'hardBreak' ? ' ' : words(n)))
      .join('');
  const walk = (nodes: DocNode[], prefix: (i: number) => string) => {
    nodes.forEach((node, i) => {
      switch (node.type) {
        case 'paragraph':
        case 'heading':
          lines.push(prefix(i) + words(node));
          break;
        case 'bulletList':
          for (const item of node.content ?? []) walk(item.content ?? [], () => '• ');
          break;
        case 'orderedList':
          (node.content ?? []).forEach((item, n) => walk(item.content ?? [], () => `${n + 1}. `));
          break;
        case 'table':
          for (const row of node.content ?? [])
            lines.push(
              (row.content ?? [])
                .map((cell) => (cell.content ?? []).map(words).join(' '))
                .join(' | '),
            );
          break;
        case 'horizontalRule':
          lines.push('— line across —');
          break;
        case 'pageBreak':
          lines.push('— new page —');
          break;
        case 'image':
          lines.push(
            node.attrs?.signature === true
              ? '[Signature]'
              : `[Picture${typeof node.attrs?.alt === 'string' && node.attrs.alt !== '' ? `: ${node.attrs.alt}` : ''}]`,
          );
          break;
        default:
          break;
      }
    });
  };
  walk(doc.content ?? [], () => '');
  return lines.filter((line, i, all) => line.trim() !== '' || (i > 0 && all[i - 1]!.trim() !== ''));
}

type Op<T> = { kind: 'same' | 'added' | 'removed'; value: T };

/** The longest common run of two lists, as same, added and removed (small papers: plain LCS). */
export function diff<T>(a: T[], b: T[]): Op<T>[] {
  const n = a.length;
  const m = b.length;
  // Past about 2,500 × 2,500 the table is too big for a phone: compare line by line instead.
  if (n * m > 6_250_000)
    return [
      ...a.map((value) => ({ kind: 'removed' as const, value })),
      ...b.map((value) => ({ kind: 'added' as const, value })),
    ];
  const table: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1)
    for (let j = m - 1; j >= 0; j -= 1)
      table[i]![j] =
        a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const out: Op<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', value: a[i]! });
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      out.push({ kind: 'removed', value: a[i]! });
      i += 1;
    } else {
      out.push({ kind: 'added', value: b[j]! });
      j += 1;
    }
  }
  while (i < n) out.push({ kind: 'removed', value: a[i++]! });
  while (j < m) out.push({ kind: 'added', value: b[j++]! });
  return out;
}

export interface LineChange {
  kind: 'same' | 'added' | 'removed' | 'changed';
  before: string | null;
  after: string | null;
}

/** Line changes, with a removed line followed by an added one shown as one changed line. */
export function changesOf(before: string[], after: string[]): LineChange[] {
  const ops = diff(before, after);
  const out: LineChange[] = [];
  for (let k = 0; k < ops.length; k += 1) {
    const op = ops[k]!;
    const next = ops[k + 1];
    if (op.kind === 'removed' && next?.kind === 'added') {
      out.push({ kind: 'changed', before: op.value, after: next.value });
      k += 1;
    } else if (op.kind === 'same') out.push({ kind: 'same', before: op.value, after: op.value });
    else if (op.kind === 'removed') out.push({ kind: 'removed', before: op.value, after: null });
    else out.push({ kind: 'added', before: null, after: op.value });
  }
  return out;
}

/** One changed line, word by word: what went is struck out, what came is underlined. */
function Words({ before, after }: { before: string; after: string }) {
  const ops = diff(before.split(/(\s+)/), after.split(/(\s+)/));
  return (
    <>
      {ops.map((op, i) =>
        op.kind === 'same' ? (
          <span key={i}>{op.value}</span>
        ) : op.kind === 'removed' ? (
          <del key={i} className="bg-red-tint text-red">
            {op.value}
          </del>
        ) : (
          <ins key={i} className="bg-green-tint text-green">
            {op.value}
          </ins>
        ),
      )}
    </>
  );
}

const LABEL = { added: 'Added', removed: 'Taken out', changed: 'Changed' } as const;

export function ChangesSoFar(props: { before: DocNode; after: DocNode; version: number }) {
  const changes = changesOf(linesOf(props.before), linesOf(props.after));
  const count = changes.filter((c) => c.kind !== 'same').length;
  return (
    <section aria-label={`Changes from version ${props.version}`} className="flex flex-col gap-3">
      <p role="status" className="text-lg font-semibold">
        {count === 0
          ? `No changes yet from version ${props.version}.`
          : `${count} ${count === 1 ? 'change' : 'changes'} from version ${props.version}`}
      </p>
      <ol className="flex flex-col gap-1.5">
        {changes.map((change, i) => (
          <li
            key={i}
            className={
              change.kind === 'same'
                ? 'px-3 py-1 text-base text-muted'
                : `rounded-lg border-l-4 px-3 py-2 text-base ${
                    change.kind === 'added'
                      ? 'border-green bg-green-tint'
                      : change.kind === 'removed'
                        ? 'border-red bg-red-tint'
                        : 'border-amber bg-amber-tint'
                  }`
            }
          >
            {change.kind !== 'same' && (
              <span className="mr-2 text-sm font-bold">{LABEL[change.kind]}:</span>
            )}
            {change.kind === 'changed' ? (
              <Words before={change.before!} after={change.after!} />
            ) : change.kind === 'removed' ? (
              <del>{change.before}</del>
            ) : (
              (change.after ?? change.before)
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
