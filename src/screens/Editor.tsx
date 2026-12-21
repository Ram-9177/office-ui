import { Node } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { FontSize, TextStyle } from '@tiptap/extension-text-style';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Columns3,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Minus,
  Redo2,
  Rows3,
  SeparatorHorizontal,
  Signature,
  Table2,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  dropDraft,
  dropNewDraft,
  fetchDraft,
  fetchEditable,
  fetchNewDraft,
  keepDraft,
  keepNewDraft,
  noSignal,
  PLAIN_PAGE,
  saveEditable,
  sentenceOf,
  writeNewPaper,
  type EditorDraft,
  type EditorPaper,
  type PageLayout,
} from '../api';
import { Failed, Loading, NoSignal } from '../ui/states';
import { AutoSaveLine, draftTime, useAutoSave } from './autosave';
import { usePresence } from './Paper';
import { ChangesSoFar, PrintPreview, type DocNode } from './editorSide';
import { firstWidth, PICTURE_COUNT, PICTURE_WIDTHS, pictureFromFile } from './picture';
import { field, plain, Said, strong } from '../ui/words';

/**
 * The office's own editor (Batch 32, Sri, 11 Dec 2026: "the user should not depend on outside").
 * Headings, bold, italic, underline, font size, alignment, lists and tables, saved as a Word file, so
 * no paper needs Word to be written or changed. Pasted text keeps only these parts: anything else
 * (scripts, links, colours, other fonts) is dropped by the editor before it can be saved, and the server
 * checks every save again against the same list.
 */

const FONT_SIZES = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28] as const;

/** A new page starts here (Batch 33): shown as a dashed line, written as a page break in Word. */
const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: () => [
    'div',
    {
      'data-page-break': '',
      class: 'office-page-break',
      role: 'separator',
      'aria-label': 'New page',
    },
    'New page',
  ],
  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ chain }) =>
          // The writing goes on in a new line after the break, so typing never replaces it.
          chain()
            .insertContent([{ type: this.name }, { type: 'paragraph' }])
            .run(),
    };
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageBreak: { setPageBreak: () => ReturnType };
  }
}

/**
 * A picture or a signature (Batch 34): kept inside the paper, shown at a width, placed left, centre or
 * right. Only a picture added here is taken in: a picture pasted from a web page is left out.
 */
const Picture = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({
    src: { default: null },
    width: { default: 320 },
    align: { default: null },
    alt: { default: null },
    signature: { default: null },
  }),
  parseHTML: () => [
    {
      tag: 'figure[data-picture]',
      getAttrs: (el) => {
        const img = el.querySelector('img');
        const src = img?.getAttribute('src') ?? '';
        if (!/^data:image\/(?:png|jpeg);base64,/.test(src)) return false;
        return {
          src,
          width: Number(img?.getAttribute('width') ?? 320),
          align: el.getAttribute('data-align'),
          alt: img?.getAttribute('alt') || null,
          signature: el.hasAttribute('data-signature') ? true : null,
        };
      },
    },
  ],
  renderHTML: ({ node }) => {
    const a = node.attrs as {
      src: string;
      width: number;
      align: string | null;
      alt: string | null;
      signature: boolean | null;
    };
    return [
      'figure',
      {
        'data-picture': '',
        'data-align': a.align ?? 'left',
        ...(a.signature === true ? { 'data-signature': '' } : {}),
        class: 'office-picture',
      },
      [
        'img',
        {
          src: a.src,
          width: String(a.width),
          alt: a.alt ?? (a.signature === true ? 'Signature' : 'Picture'),
          draggable: 'false',
        },
      ],
    ];
  },
});

const EXTENSIONS = [
  StarterKit.configure({
    // Only what the server keeps: no links, code, quotes or strike-through.
    link: false,
    code: false,
    codeBlock: false,
    blockquote: false,
    strike: false,
    heading: { levels: [1, 2, 3] },
  }),
  TextStyle,
  FontSize,
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  TableKit.configure({ table: { resizable: false } }),
  PageBreak,
  Picture,
];

const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };

/** One button of the bar: a 44 px square with its name for a screen reader and a tooltip. */
function Tool(props: {
  name: string;
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={props.name}
      aria-label={props.name}
      aria-pressed={props.on}
      disabled={props.disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={props.onClick}
      className={`grid size-11 shrink-0 place-items-center rounded-lg text-ink hover:bg-hover disabled:text-muted disabled:hover:bg-transparent ${
        props.on === true ? 'bg-blue-tint text-blue' : ''
      }`}
    >
      {props.children}
    </button>
  );
}

const Gap = () => <span aria-hidden="true" className="mx-1 h-7 w-px shrink-0 bg-line" />;

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : 'p',
      size: (e.getAttributes('textStyle').fontSize as string | undefined) ?? '',
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      left: e.isActive({ textAlign: 'left' }),
      center: e.isActive({ textAlign: 'center' }),
      right: e.isActive({ textAlign: 'right' }),
      justify: e.isActive({ textAlign: 'justify' }),
      bullets: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
      inTable: e.isActive('table'),
      picture: e.isActive('image'),
      pictureAlign: (e.getAttributes('image').align as string | null) ?? 'left',
      pictureWidth: (e.getAttributes('image').width as number | undefined) ?? 320,
      pictureAlt: (e.getAttributes('image').alt as string | null) ?? '',
      pictures: (() => {
        let count = 0;
        e.state.doc.descendants((n) => {
          if (n.type.name === 'image') count += 1;
        });
        return count;
      })(),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      canMerge: e.can().mergeCells(),
      canSplit: e.can().splitCell(),
    }),
  });
  const run = () => editor.chain().focus();
  const [said, setSaid] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  /** The picture chosen keeps its own place: the alignment buttons move it, not the words. */
  const align = (to: 'left' | 'center' | 'right' | 'justify') =>
    state.picture
      ? to !== 'justify' &&
        run()
          .updateAttributes('image', { align: to === 'left' ? null : to })
          .run()
      : run().setTextAlign(to).run();
  const addPicture = (attrs: Record<string, unknown>) => {
    if (state.pictures >= PICTURE_COUNT) {
      setSaid('A paper can hold at most 20 pictures.');
      return;
    }
    setSaid(null);
    run()
      .insertContent([{ type: 'image', attrs }, { type: 'paragraph' }])
      .run();
  };
  return (
    <div
      role="toolbar"
      aria-label="Writing tools"
      className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-t-2xl border border-b-0 border-line bg-card px-2 py-1.5"
    >
      <label className="sr-only" htmlFor="editor-style">
        Style
      </label>
      <select
        id="editor-style"
        value={state.style}
        onChange={(event) => {
          const v = event.target.value;
          if (v === 'p') run().setParagraph().run();
          else
            run()
              .setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 })
              .run();
        }}
        className="min-h-11 rounded-lg border border-line bg-card px-2 text-base"
      >
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <label className="sr-only" htmlFor="editor-size">
        Font size
      </label>
      <select
        id="editor-size"
        value={state.size}
        onChange={(event) => {
          const v = event.target.value;
          if (v === '') run().unsetFontSize().run();
          else run().setFontSize(v).run();
        }}
        className="min-h-11 w-24 rounded-lg border border-line bg-card px-2 text-base"
      >
        <option value="">Size</option>
        {FONT_SIZES.map((size) => (
          <option key={size} value={`${size}pt`}>
            {size}
          </option>
        ))}
      </select>
      <Gap />
      <Tool name="Bold" on={state.bold} onClick={() => run().toggleBold().run()}>
        <Bold className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Italic" on={state.italic} onClick={() => run().toggleItalic().run()}>
        <Italic className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Underline" on={state.underline} onClick={() => run().toggleUnderline().run()}>
        <UnderlineIcon className="size-5" aria-hidden="true" />
      </Tool>
      <Gap />
      <Tool name="Align left" on={state.left} onClick={() => void align('left')}>
        <AlignLeft className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Centre" on={state.center} onClick={() => void align('center')}>
        <AlignCenter className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Align right" on={state.right} onClick={() => void align('right')}>
        <AlignRight className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Justify" on={state.justify} onClick={() => void align('justify')}>
        <AlignJustify className="size-5" aria-hidden="true" />
      </Tool>
      <Gap />
      <Tool name="Bulleted list" on={state.bullets} onClick={() => run().toggleBulletList().run()}>
        <List className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Numbered list" on={state.numbers} onClick={() => run().toggleOrderedList().run()}>
        <ListOrdered className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Line across" onClick={() => run().setHorizontalRule().run()}>
        <Minus className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Start a new page" onClick={() => run().setPageBreak().run()}>
        <SeparatorHorizontal className="size-5" aria-hidden="true" />
      </Tool>
      <Gap />
      <Tool name="Add a picture" onClick={() => chooser.current?.click()}>
        <ImagePlus className="size-5" aria-hidden="true" />
      </Tool>
      <input
        ref={chooser}
        type="file"
        accept="image/png,image/jpeg"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a picture"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file === undefined) return;
          void pictureFromFile(file).then((found) => {
            if (typeof found === 'string') setSaid(found);
            else addPicture({ src: found.src, width: firstWidth(found.width) });
          });
        }}
      />
      <Tool name="Add a signature" onClick={() => setSigning(true)}>
        <Signature className="size-5" aria-hidden="true" />
      </Tool>
      <Gap />
      <Tool
        name="Insert a table"
        onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
      >
        <Table2 className="size-5" aria-hidden="true" />
      </Tool>
      {state.inTable && (
        <>
          <Tool name="Add a row below" onClick={() => run().addRowAfter().run()}>
            <Rows3 className="size-5" aria-hidden="true" />
          </Tool>
          <Tool name="Add a column to the right" onClick={() => run().addColumnAfter().run()}>
            <Columns3 className="size-5" aria-hidden="true" />
          </Tool>
          <Tool
            name="Merge the chosen cells"
            disabled={!state.canMerge}
            onClick={() => run().mergeCells().run()}
          >
            <TableCellsMerge className="size-5" aria-hidden="true" />
          </Tool>
          <Tool
            name="Split the cell"
            disabled={!state.canSplit}
            onClick={() => run().splitCell().run()}
          >
            <TableCellsSplit className="size-5" aria-hidden="true" />
          </Tool>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run().deleteRow().run()}
            className="min-h-11 rounded-lg px-2 text-base hover:bg-hover"
          >
            Remove row
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run().deleteColumn().run()}
            className="min-h-11 rounded-lg px-2 text-base hover:bg-hover"
          >
            Remove column
          </button>
          <Tool name="Remove the table" onClick={() => run().deleteTable().run()}>
            <Trash2 className="size-5" aria-hidden="true" />
          </Tool>
        </>
      )}
      <span className="ml-auto flex">
        <Tool name="Undo" disabled={!state.canUndo} onClick={() => run().undo().run()}>
          <Undo2 className="size-5" aria-hidden="true" />
        </Tool>
        <Tool name="Redo" disabled={!state.canRedo} onClick={() => run().redo().run()}>
          <Redo2 className="size-5" aria-hidden="true" />
        </Tool>
      </span>
      {state.picture && (
        <div className="flex w-full flex-wrap items-end gap-3 border-t border-line pt-2">
          <label className="flex flex-col gap-1 text-base font-semibold">
            Picture size
            <select
              className={field}
              value={
                PICTURE_WIDTHS.find(([w]) => w === state.pictureWidth)?.[0] ?? state.pictureWidth
              }
              onChange={(event) =>
                run()
                  .updateAttributes('image', { width: Number(event.target.value) })
                  .run()
              }
            >
              {!PICTURE_WIDTHS.some(([w]) => w === state.pictureWidth) && (
                <option value={state.pictureWidth}>As it is</option>
              )}
              {PICTURE_WIDTHS.map(([w, words]) => (
                <option key={w} value={w}>
                  {words}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-base font-semibold">
            Words for the picture, read aloud to people who cannot see it
            <input
              className={field}
              value={state.pictureAlt}
              maxLength={150}
              onChange={(event) =>
                editor
                  .chain()
                  .updateAttributes('image', {
                    alt: event.target.value === '' ? null : event.target.value,
                  })
                  .run()
              }
            />
          </label>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run().deleteSelection().run()}
            className="min-h-11 rounded-lg px-3 text-base hover:bg-hover"
          >
            Remove the picture
          </button>
        </div>
      )}
      {said !== null && (
        <p role="alert" className="w-full rounded-lg bg-red-tint p-3 text-base text-red">
          {said}
        </p>
      )}
      {signing && (
        <SignaturePad
          onCancel={() => setSigning(false)}
          onUse={(src) => {
            setSigning(false);
            addPicture({ src, width: 180, signature: true });
          }}
        />
      )}
    </div>
  );
}

/** The signature cut to its ink, with a little room around it, as a PNG. */
function inkOnly(pad: HTMLCanvasElement): string | undefined {
  const pen = pad.getContext('2d');
  if (pen === null) return undefined;
  const { data, width, height } = pen.getImageData(0, 0, pad.width, pad.height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (data[(y * width + x) * 4 + 3]! > 0) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (right < 0) return undefined;
  const room = 8;
  left = Math.max(0, left - room);
  top = Math.max(0, top - room);
  right = Math.min(width - 1, right + room);
  bottom = Math.min(height - 1, bottom + room);
  const cut = document.createElement('canvas');
  cut.width = right - left + 1;
  cut.height = bottom - top + 1;
  cut
    .getContext('2d')
    ?.drawImage(pad, left, top, cut.width, cut.height, 0, 0, cut.width, cut.height);
  return cut.toDataURL('image/png');
}

/**
 * A pad to sign on with a finger, a pen or the mouse. The signature becomes a PNG picture in the
 * paper, marked as a signature. It is the person's own mark on this paper: nothing keeps it for reuse.
 */
function SignaturePad(props: { onUse: (src: string) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [marked, setMarked] = useState(false);
  useEffect(() => {
    const pad = canvas.current;
    const pen = pad?.getContext?.('2d');
    if (pad === null || pad === undefined || pen === null || pen === undefined) return;
    pen.lineWidth = 3;
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    pen.strokeStyle = '#10213f';
  }, []);
  const at = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const pad = event.currentTarget;
    const box = pad.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * pad.width) / (box.width || pad.width),
      y: ((event.clientY - box.top) * pad.height) / (box.height || pad.height),
    };
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sign-title"
      className="fixed inset-0 z-50 grid place-items-center bg-night/40 p-4"
    >
      <div className="w-full max-w-xl rounded-2xl bg-card p-5 shadow-lg">
        <h2 id="sign-title" className="text-2xl font-bold">
          Add a signature
        </h2>
        <p className="mt-1 text-base text-muted">
          Sign in the box with your finger, a pen or the mouse.
        </p>
        <canvas
          ref={canvas}
          width={600}
          height={200}
          aria-label="Sign here"
          className="mt-3 h-40 w-full touch-none rounded-xl border-2 border-dashed border-line bg-sheet"
          onPointerDown={(event) => {
            const pen = event.currentTarget.getContext('2d');
            if (pen === null) return;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            drawing.current = true;
            const p = at(event);
            pen.beginPath();
            pen.moveTo(p.x, p.y);
          }}
          onPointerMove={(event) => {
            if (!drawing.current) return;
            const pen = event.currentTarget.getContext('2d');
            if (pen === null) return;
            const p = at(event);
            pen.lineTo(p.x, p.y);
            pen.stroke();
            setMarked(true);
          }}
          onPointerUp={() => {
            drawing.current = false;
          }}
          onPointerLeave={() => {
            drawing.current = false;
          }}
        />
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className={strong}
            disabled={!marked}
            onClick={() => {
              const src = canvas.current === null ? undefined : inkOnly(canvas.current);
              if (src !== undefined && src.startsWith('data:image/png;base64,')) props.onUse(src);
            }}
          >
            Use this signature
          </button>
          <button
            type="button"
            className={plain}
            onClick={() => {
              const pad = canvas.current;
              pad?.getContext('2d')?.clearRect(0, 0, pad.width, pad.height);
              setMarked(false);
            }}
          >
            Clear
          </button>
          <button type="button" className={plain} onClick={props.onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

const MARGIN_PADDING: Record<PageLayout['margins'], string> = {
  narrow: 'sm:px-8 sm:py-8',
  normal: 'sm:px-16 sm:py-14',
  wide: 'sm:px-24 sm:py-20',
};

/** The page the words sit on: white, as wide and with the margins it will print with. */
function Sheet({ editor, page }: { editor: Editor; page: PageLayout }) {
  const wide = page.orientation === 'landscape';
  const footer = [page.footer, page.pageNumbers ? 'Page 1 of …' : '']
    .filter((each) => each !== '')
    .join(' · ');
  return (
    <div className="rounded-b-2xl border border-line bg-paper p-3 sm:p-6">
      <div
        className={`mx-auto rounded-sm bg-sheet px-5 py-6 shadow-sm ${MARGIN_PADDING[page.margins]} ${
          wide ? 'max-w-[72rem]' : 'max-w-[52rem]'
        }`}
      >
        {page.header !== '' && (
          <p className="mb-6 border-b border-line pb-2 text-center text-sm text-muted">
            {page.header}
          </p>
        )}
        <EditorContent editor={editor} className="office-editor" />
        {footer !== '' && (
          <p className="mt-6 border-t border-line pt-2 text-center text-sm text-muted">{footer}</p>
        )}
      </div>
    </div>
  );
}

const PAGE_CHOICES = {
  size: [
    ['A4', 'A4'],
    ['Letter', 'Letter'],
  ],
  orientation: [
    ['portrait', 'Upright'],
    ['landscape', 'Sideways'],
  ],
  margins: [
    ['narrow', 'Narrow'],
    ['normal', 'Normal'],
    ['wide', 'Wide'],
  ],
} as const;

/** The page's settings: size, way up, margins, a line at the top and bottom, page numbers. */
function PageSetup(props: {
  page: PageLayout;
  onChange: (page: PageLayout) => void;
  disabled?: boolean;
}) {
  const { page, onChange, disabled = false } = props;
  const set = <K extends keyof PageLayout>(key: K, value: PageLayout[K]) =>
    onChange({ ...page, [key]: value });
  const pick = (key: 'size' | 'orientation' | 'margins', label: string) => (
    <label className="flex flex-col gap-1 text-base font-semibold">
      {label}
      <select
        className={field}
        value={page[key]}
        disabled={disabled}
        onChange={(event) => set(key, event.target.value as never)}
      >
        {PAGE_CHOICES[key].map(([value, words]) => (
          <option key={value} value={value}>
            {words}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <details className="mt-4 rounded-2xl border border-line bg-card p-4">
      <summary className="min-h-11 cursor-pointer content-center text-lg font-semibold">
        Page setup
      </summary>
      <fieldset className="mt-3 grid gap-3 sm:grid-cols-3" disabled={disabled}>
        <legend className="sr-only">Page setup</legend>
        {pick('size', 'Paper size')}
        {pick('orientation', 'Way up')}
        {pick('margins', 'Margins')}
        <label className="flex flex-col gap-1 text-base font-semibold sm:col-span-3">
          Line at the top of every page
          <input
            className={field}
            value={page.header}
            maxLength={200}
            onChange={(event) => set('header', event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-base font-semibold sm:col-span-3">
          Line at the bottom of every page
          <input
            className={field}
            value={page.footer}
            maxLength={200}
            onChange={(event) => set('footer', event.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-lg sm:col-span-3">
          <input
            type="checkbox"
            className="size-5"
            checked={page.pageNumbers}
            onChange={(event) => set('pageNumbers', event.target.checked)}
          />
          Number the pages (Page 1 of 3)
        </label>
        <p className="text-base text-muted sm:col-span-3">
          The letterhead is chosen when the paper is sent out, so the same paper can go on any of
          the office&rsquo;s letterheads.
        </p>
      </fieldset>
    </details>
  );
}

type Beside = 'none' | 'preview' | 'changes';

/** The paper as it stands, a moment after the person stops typing. */
function useLiveDoc(editor: Editor): DocNode {
  const [doc, setDoc] = useState<DocNode>(() => editor.getJSON() as DocNode);
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      clearTimeout(wait);
      wait = setTimeout(() => setDoc(editor.getJSON() as DocNode), 250);
    };
    editor.on('update', changed);
    return () => {
      clearTimeout(wait);
      editor.off('update', changed);
    };
  }, [editor]);
  return doc;
}

/** Choose what sits beside the writing: nothing, the printed pages, or the changes so far. */
function BesideChooser(props: { value: Beside; onChange: (to: Beside) => void; changes: boolean }) {
  const choices: [Beside, string][] = [
    ['none', 'Writing only'],
    ['preview', 'Beside it: as it prints'],
    ...(props.changes ? ([['changes', 'Beside it: the changes']] as [Beside, string][]) : []),
  ];
  return (
    <div role="radiogroup" aria-label="Side by side" className="mt-4 flex flex-wrap gap-2">
      {choices.map(([key, words]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={props.value === key}
          onClick={() => props.onChange(key)}
          className={`min-h-11 rounded-xl border px-4 text-base font-semibold ${
            props.value === key
              ? 'border-press-ink bg-press text-press-ink'
              : 'border-line bg-card hover:bg-hover'
          }`}
        >
          {words}
        </button>
      ))}
    </div>
  );
}

/** The writing, and beside it what was chosen: one column on a phone, two from a laptop up. */
function WithBeside(props: {
  editor: Editor;
  page: PageLayout;
  beside: Beside;
  opened?: { doc: DocNode; version: number };
}) {
  const live = useLiveDoc(props.editor);
  const two = props.beside !== 'none';
  return (
    <div className={`mt-3 grid gap-x-4 ${two ? 'xl:grid-cols-2' : ''}`}>
      {/* The tools span both columns, so they keep one row on a laptop. */}
      <div className={two ? 'xl:col-span-2' : ''}>
        <Toolbar editor={props.editor} />
      </div>
      <div className="min-w-0">
        <Sheet editor={props.editor} page={props.page} />
      </div>
      {two && (
        <aside
          aria-label={props.beside === 'preview' ? 'As it will print' : 'The changes'}
          className="mt-4 min-w-0 rounded-2xl border border-line bg-paper p-3 sm:p-5 xl:mt-0 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto"
        >
          {props.beside === 'preview' ? (
            <PrintPreview doc={live} page={props.page} />
          ) : props.opened !== undefined ? (
            <ChangesSoFar before={props.opened.doc} after={live} version={props.opened.version} />
          ) : null}
        </aside>
      )}
    </div>
  );
}

function useOfficeEditor(content: object, editable: boolean) {
  return useEditor({
    extensions: EXTENSIONS,
    content,
    editable,
    // The page's own stylesheet styles the editor: nothing is injected into the page.
    injectCSS: false,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        'aria-label': 'The paper',
        'aria-multiline': 'true',
        role: 'textbox',
        class: 'min-h-[24rem] outline-none',
      },
    },
  });
}

function EditPaper({ paper, draft }: { paper: EditorPaper; draft: EditorDraft | null }) {
  // The others on the paper see "changing" while this is open, and this screen shows them (UAT, 20 Dec
  // 2026: someone writing here was invisible to the people reading the paper).
  const others = usePresence(paper.id, null, 'editing');
  const client = useQueryClient();
  const navigate = useNavigate();
  // A draft written on the version open now comes back by itself; one written on an older version waits
  // for the person to choose, because someone has saved since.
  const current = draft !== null && paper.canSave && draft.baseVersion === paper.version;
  const [waiting, setWaiting] = useState<EditorDraft | null>(
    draft !== null && paper.canSave && !current ? draft : null,
  );
  const [cameBack, setCameBack] = useState<string | null>(current ? draft.savedAt : null);
  const editor = useOfficeEditor(current ? draft.doc : paper.doc, paper.canSave);
  const [note, setNote] = useState('');
  const [page, setPage] = useState<PageLayout>(current ? draft.page : (paper.page ?? PLAIN_PAGE));
  const [beside, setBeside] = useState<Beside>('none');
  const auto = useAutoSave({
    editor,
    enabled: paper.canSave,
    keep: () => keepDraft(paper.id, { baseVersion: paper.version, doc: editor.getJSON(), page }),
    watch: [page],
  });
  const throwAway = useMutation({
    mutationFn: async () => {
      await auto.settle();
      await dropDraft(paper.id);
    },
    onSuccess: () => {
      editor.commands.setContent(paper.doc, { emitUpdate: false });
      setPage(paper.page ?? PLAIN_PAGE);
      setCameBack(null);
      setWaiting(null);
      auto.forget();
      auto.resume();
    },
    onError: () => auto.resume(),
  });
  const bringBack = (kept: EditorDraft) => {
    editor.commands.setContent(kept.doc, { emitUpdate: false });
    setPage(kept.page);
    setWaiting(null);
    setCameBack(kept.savedAt);
    // Kept again at once, now on the version open here.
    editor.commands.focus('end');
    void keepDraft(paper.id, { baseVersion: paper.version, doc: kept.doc, page: kept.page });
  };
  const save = useMutation({
    mutationFn: async () => {
      // No draft is kept after the version: the version holds the work.
      await auto.settle();
      return saveEditable(paper.id, {
        baseVersion: paper.version,
        doc: editor.getJSON(),
        page,
        ...(note.trim() === '' ? {} : { note: note.trim() }),
      });
    },
    onError: () => auto.resume(),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['document', paper.id] });
      await client.invalidateQueries({ queryKey: ['preview', paper.id] });
      void navigate(`/documents/${paper.id}`);
    },
  });
  return (
    <>
      <p className="text-lg text-muted">
        <Link to={`/documents/${paper.id}`} className="font-semibold text-blue underline">
          {paper.title}
        </Link>{' '}
        · version {paper.version}
      </p>
      <h1 className="mt-1 text-3xl font-bold">Write in the app</h1>
      {others.length > 0 && (
        <ul aria-label="Here now" className="mt-3 flex flex-wrap gap-2 text-base">
          {others.map((each, i) => (
            <li
              key={`${each.name}-${i}`}
              className="flex items-center gap-2 rounded-full border-2 border-line bg-card px-3 py-1"
            >
              <span className="font-bold">{each.name}</span>
              {each.role !== null && <span>· {each.role}</span>}
              <span className="text-muted">
                · {each.mode === 'editing' ? 'also changing it' : 'reading'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {paper.warnings.length > 0 && (
        <ul
          role="status"
          className="mt-4 flex flex-col gap-1 rounded-xl border-l-4 border-amber bg-amber-tint p-4 text-lg"
        >
          {paper.warnings.map((each) => (
            <li key={each}>{each}</li>
          ))}
        </ul>
      )}
      {!paper.canSave && (
        <p role="status" className="mt-4 rounded-xl bg-hover p-4 text-lg">
          This is a stamped copy. It is read here, never changed.
        </p>
      )}
      {cameBack !== null && (
        <div
          role="status"
          className="mt-4 flex flex-col gap-3 rounded-xl border-l-4 border-blue bg-card p-4 text-lg sm:flex-row sm:items-center"
        >
          <p className="flex-1">
            Your unsaved work from {draftTime(cameBack)} is back, just as you left it.
          </p>
          <button
            type="button"
            className={plain}
            disabled={throwAway.isPending}
            onClick={() => throwAway.mutate()}
          >
            Throw it away
          </button>
        </div>
      )}
      {waiting !== null && (
        <div
          role="status"
          className="mt-4 flex flex-col gap-3 rounded-xl border-l-4 border-amber bg-amber-tint p-4 text-lg"
        >
          <p>
            You have unsaved work from {draftTime(waiting.savedAt)}, written on version{' '}
            {waiting.baseVersion}. Someone has saved version {paper.version} since. Bring your work
            back and look at <b>Beside it: the changes</b> before you save, or throw it away.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={strong} onClick={() => bringBack(waiting)}>
              Bring my work back
            </button>
            <button
              type="button"
              className={plain}
              disabled={throwAway.isPending}
              onClick={() => throwAway.mutate()}
            >
              Throw it away
            </button>
          </div>
        </div>
      )}
      <PageSetup page={page} onChange={setPage} disabled={!paper.canSave} />
      <BesideChooser value={beside} onChange={setBeside} changes={paper.canSave} />
      <WithBeside
        editor={editor}
        page={page}
        beside={beside}
        opened={{ doc: paper.doc as DocNode, version: paper.version }}
      />
      {paper.canSave && (
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-lg font-semibold">
            What changed, in a few words (optional)
            <input
              className={field}
              value={note}
              maxLength={200}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <button
            type="button"
            className={strong}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? 'Saving…' : 'Save as a new version'}
          </button>
          <Link to={`/documents/${paper.id}`} className={`${plain} grid place-items-center`}>
            Leave for now
          </Link>
        </div>
      )}
      {paper.canSave && <AutoSaveLine state={auto.state} />}
      <div className="mt-3">
        <Said error={save.error ?? throwAway.error} />
      </div>
    </>
  );
}

/** /documents/:id/write — a paper opened in the office's editor. */
export function EditorScreen() {
  const { id = '' } = useParams();
  const paper = useQuery({ queryKey: ['editable', id], queryFn: () => fetchEditable(id) });
  // The person's own draft; if it cannot be read, the paper still opens as it was saved.
  const draft = useQuery({
    queryKey: ['draft', id],
    queryFn: () => fetchDraft(id),
    gcTime: 0,
    retry: false,
  });
  if (paper.isPending || draft.isPending) return <Loading page what="the paper" />;
  if (paper.isError) {
    if (noSignal(paper.error)) return <NoSignal page onRetry={() => void paper.refetch()} />;
    return (
      <Failed
        page
        title="This paper could not be opened in the editor."
        hint={sentenceOf(paper.error) ?? 'Nothing was changed. Try again in a moment.'}
        onRetry={() => void paper.refetch()}
        error={paper.error}
      />
    );
  }
  return <EditPaper paper={paper.data} draft={draft.data ?? null} />;
}

/** /write — a new paper, written in the app. It arrives in the Inbox to be filed. */
export function NewPaperScreen() {
  const draft = useQuery({
    queryKey: ['draft', 'new'],
    queryFn: fetchNewDraft,
    gcTime: 0,
    retry: false,
  });
  if (draft.isPending) return <Loading page what="your paper" />;
  return <NewPaper draft={draft.data ?? null} />;
}

function NewPaper({ draft }: { draft: EditorDraft | null }) {
  const navigate = useNavigate();
  const editor = useOfficeEditor(draft?.doc ?? EMPTY, true);
  const [title, setTitle] = useState(draft?.title ?? '');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState<PageLayout>(draft?.page ?? PLAIN_PAGE);
  const [beside, setBeside] = useState<Beside>('none');
  const [cameBack, setCameBack] = useState<string | null>(draft?.savedAt ?? null);
  const auto = useAutoSave({
    editor,
    enabled: true,
    keep: () => keepNewDraft({ title: title.trim(), doc: editor.getJSON(), page }),
    watch: [page, title],
  });
  const startAfresh = useMutation({
    mutationFn: async () => {
      await auto.settle();
      await dropNewDraft();
    },
    onSuccess: () => {
      editor.commands.setContent(EMPTY, { emitUpdate: false });
      setTitle('');
      setPage(PLAIN_PAGE);
      setCameBack(null);
      auto.forget();
      auto.resume();
    },
    onError: () => auto.resume(),
  });
  const write = useMutation({
    mutationFn: async () => {
      await auto.settle();
      return writeNewPaper({ title: title.trim(), doc: editor.getJSON(), page, private: mine });
    },
    onError: () => auto.resume(),
    onSuccess: () => void navigate('/inbox'),
  });
  return (
    <>
      <h1 className="text-3xl font-bold">Write a new paper</h1>
      <p className="mt-1 text-lg text-muted">
        Write it here, with no Word needed. It is saved as a Word file and waits in your Inbox to be
        filed.
      </p>
      {cameBack !== null && (
        <div
          role="status"
          className="mt-4 flex flex-col gap-3 rounded-xl border-l-4 border-blue bg-card p-4 text-lg sm:flex-row sm:items-center"
        >
          <p className="flex-1">
            The paper you were writing at {draftTime(cameBack)} is back, just as you left it.
          </p>
          <button
            type="button"
            className={plain}
            disabled={startAfresh.isPending}
            onClick={() => startAfresh.mutate()}
          >
            Start afresh
          </button>
        </div>
      )}
      <label className="mt-5 flex flex-col gap-1 text-lg font-semibold">
        Title of the paper
        <input
          className={field}
          value={title}
          maxLength={150}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <PageSetup page={page} onChange={setPage} />
      <BesideChooser value={beside} onChange={setBeside} changes={false} />
      <WithBeside editor={editor} page={page} beside={beside} />
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex min-h-11 items-center gap-2 text-lg">
          <input
            type="checkbox"
            className="size-5"
            checked={mine}
            onChange={(event) => setMine(event.target.checked)}
          />
          Keep it to myself until it is filed
        </label>
        <button
          type="button"
          className={`${strong} sm:ml-auto`}
          disabled={write.isPending || title.trim().length < 3}
          onClick={() => write.mutate()}
        >
          {write.isPending ? 'Saving…' : 'Save to my Inbox'}
        </button>
      </div>
      {title.trim().length < 3 && (
        <p className="mt-2 text-base text-muted">Give the paper a title to save it.</p>
      )}
      <AutoSaveLine state={auto.state} />
      <div className="mt-3">
        <Said error={write.error ?? startAfresh.error} />
      </div>
    </>
  );
}
