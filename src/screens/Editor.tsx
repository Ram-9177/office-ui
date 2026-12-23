import { Node } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  CalendarDays,
  Columns3,
  Highlighter,
  ImagePlus,
  Italic,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  Omega,
  PanelLeft,
  Redo2,
  RemoveFormatting,
  Rows3,
  Search,
  SeparatorHorizontal,
  Signature,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table2,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  dropNewDraft,
  fetchDraft,
  fetchEditable,
  fetchNewDraft,
  keepNewDraft,
  noSignal,
  PLAIN_PAGE,
  sentenceOf,
  writeNewPaper,
  type EditorDraft,
  type EditorPaper,
  type PageLayout,
} from '../api';
import { AutoSaveLine, draftTime, useAutoSave } from './autosave';
import { usePresence } from './Paper';
import { Failed, Loading, NoSignal } from '../ui/states';
import { firstWidth, PICTURE_COUNT, PICTURE_WIDTHS, pictureFromFile } from './picture';
import { field, plain, Said, strong } from '../ui/words';
import { officeDay, officeToday } from '../time';
import {
  FindReplace,
  FONT_SIZES,
  FONTS,
  HIGHLIGHTS,
  LINE_HEIGHTS,
  ParagraphLook,
  SmallText,
  Subscript,
  Superscript,
  TEXT_COLOURS,
  SafeFontSize,
  TextLook,
} from './word';
import { WordDesk } from './Desk';
import {
  DraftNotes,
  LayoutSwitch,
  OutputView,
  PaperSide,
  SaveRow,
  SecondPaper,
  SideViews,
  TwoColumns,
  useLayout,
  usePaperSession,
} from './TwoSides';

/**
 * The office's own editor (Batch 32, Sri, 11 Dec 2026: "the user should not depend on outside").
 * Headings, bold, italic, underline, font size, alignment, lists and tables, saved as a Word file, so
 * no paper needs Word to be written or changed. Pasted text keeps only these parts: anything else
 * (scripts, links, colours, other fonts) is dropped by the editor before it can be saved, and the server
 * checks every save again against the same list.
 */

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

export const EXTENSIONS = [
  StarterKit.configure({
    // Only what the server keeps: no links, code or quotes.
    link: false,
    code: false,
    codeBlock: false,
    blockquote: false,
    heading: { levels: [1, 2, 3] },
  }),
  TextStyle,
  SafeFontSize,
  // Batch 36: Word's main features, each kept in the Word file by the server.
  TextLook,
  ParagraphLook,
  Superscript,
  Subscript,
  SmallText,
  FindReplace,
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  TableKit.configure({ table: { resizable: false } }),
  PageBreak,
  Picture,
];

export const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };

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

/** What the View tab and the status bar change: how big the page shows, the pane, full screen. */
export interface DeskView {
  zoom: number;
  setZoom: (zoom: number) => void;
  nav: boolean;
  setNav: (on: boolean) => void;
  full: boolean;
  setFull: (on: boolean) => void;
}

type RibbonTab = 'Home' | 'Insert' | 'Layout' | 'View';
const RIBBON_TABS: readonly RibbonTab[] = ['Home', 'Insert', 'Layout', 'View'];

/** Symbols an office letter needs, with the names a screen reader says. */
const SYMBOLS = [
  ['₹', 'Rupee sign'],
  ['©', 'Copyright sign'],
  ['®', 'Registered sign'],
  ['™', 'Trade mark sign'],
  ['§', 'Section sign'],
  ['°', 'Degree sign'],
  ['±', 'Plus or minus'],
  ['×', 'Times sign'],
  ['÷', 'Division sign'],
  ['–', 'En dash'],
  ['—', 'Em dash'],
  ['…', 'Three dots'],
  ['•', 'Bullet'],
  ['✓', 'Tick'],
] as const;

/** A small panel that opens under a button of the ribbon: colours, symbols. */
function Dropdown(props: {
  name: string;
  icon: ReactNode;
  swatch?: string | null;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        title={props.name}
        aria-label={props.name}
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
        className="relative grid size-11 shrink-0 place-items-center rounded-lg text-ink hover:bg-hover"
      >
        {props.icon}
        {props.swatch !== undefined && (
          <span
            aria-hidden="true"
            className="absolute right-2 bottom-1.5 left-2 h-1 rounded-sm border border-line"
            style={{ background: props.swatch ?? 'transparent' }}
          />
        )}
      </button>
      {open && (
        <div
          role="group"
          aria-label={props.name}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
          className="absolute top-12 left-0 z-30 flex w-64 flex-wrap gap-1 rounded-xl border border-line bg-card p-2 shadow-lg"
        >
          {props.children(close)}
        </div>
      )}
    </span>
  );
}

function Swatches(props: {
  colours: readonly (readonly [string, string])[];
  none: string;
  onPick: (colour: string | null) => void;
}) {
  return (
    <>
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => props.onPick(null)}
        className="min-h-11 w-full rounded-lg border border-line px-3 text-left text-base hover:bg-hover"
      >
        {props.none}
      </button>
      {props.colours.map(([hex, name]) => (
        <button
          key={hex}
          type="button"
          title={name}
          aria-label={name}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => props.onPick(hex)}
          className="size-11 rounded-lg border border-line"
          style={{ background: hex }}
        />
      ))}
    </>
  );
}

/**
 * The ribbon (Batch 36, Sri: "make the more full layout of the word"): Undo and Redo always; Home,
 * Insert, Layout and View as Word has them. The table and picture tools show while one is chosen.
 */
export function Toolbar(props: {
  editor: Editor;
  page?: PageLayout;
  onPage?: (page: PageLayout) => void;
  pageLocked?: boolean;
  onFind?: () => void;
  view?: DeskView;
}) {
  const { editor } = props;
  // Two papers can sit side by side, each with its own bar: names must not clash.
  const own = useId();
  const [tab, setTab] = useState<RibbonTab>('Home');
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const look = e.getAttributes('textStyle') as {
        fontSize?: string;
        fontFamily?: string | null;
        color?: string | null;
        backgroundColor?: string | null;
      };
      const block = (
        e.isActive('heading') ? e.getAttributes('heading') : e.getAttributes('paragraph')
      ) as { lineHeight?: string | null };
      return {
        style: e.isActive('heading', { level: 1 })
          ? 'h1'
          : e.isActive('heading', { level: 2 })
            ? 'h2'
            : e.isActive('heading', { level: 3 })
              ? 'h3'
              : 'p',
        size: look.fontSize ?? '',
        font: look.fontFamily ?? '',
        colour: look.color ?? null,
        highlight: look.backgroundColor ?? null,
        lineHeight: block.lineHeight ?? '',
        bold: e.isActive('bold'),
        italic: e.isActive('italic'),
        underline: e.isActive('underline'),
        strike: e.isActive('strike'),
        superscript: e.isActive('superscript'),
        subscript: e.isActive('subscript'),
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
      };
    },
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
  const select = 'min-h-11 rounded-lg border border-line bg-card px-2 text-base';
  const view = props.view;

  const home = (
    <>
      <label className="sr-only" htmlFor={`${own}-style`}>
        Style
      </label>
      <select
        id={`${own}-style`}
        value={state.style}
        onChange={(event) => {
          const v = event.target.value;
          if (v === 'p') run().setParagraph().run();
          else
            run()
              .setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 })
              .run();
        }}
        className={select}
      >
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <label className="sr-only" htmlFor={`${own}-font`}>
        Font
      </label>
      <select
        id={`${own}-font`}
        value={state.font}
        onChange={(event) =>
          run()
            .setFont(event.target.value === '' ? null : event.target.value)
            .run()
        }
        className={`${select} max-w-40`}
      >
        <option value="">Font (Calibri)</option>
        {FONTS.map((font) => (
          <option key={font} value={font} style={{ fontFamily: font }}>
            {font}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor={`${own}-size`}>
        Font size
      </label>
      <select
        id={`${own}-size`}
        value={state.size}
        onChange={(event) => {
          const v = event.target.value;
          if (v === '') run().unsetFontSize().run();
          else run().setFontSize(v).run();
        }}
        className={select}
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
      <Tool name="Strikethrough" on={state.strike} onClick={() => run().toggleStrike().run()}>
        <Strikethrough className="size-5" aria-hidden="true" />
      </Tool>
      <Tool
        name="Superscript (Ctrl+.)"
        on={state.superscript}
        onClick={() => run().toggleSuperscript().run()}
      >
        <SuperscriptIcon className="size-5" aria-hidden="true" />
      </Tool>
      <Tool
        name="Subscript (Ctrl+,)"
        on={state.subscript}
        onClick={() => run().toggleSubscript().run()}
      >
        <SubscriptIcon className="size-5" aria-hidden="true" />
      </Tool>
      <Dropdown
        name="Text colour"
        icon={<Baseline className="size-5" aria-hidden="true" />}
        swatch={state.colour ?? '#000000'}
      >
        {(close) => (
          <Swatches
            colours={TEXT_COLOURS}
            none="Automatic"
            onPick={(hex) => {
              run().setTextColour(hex).run();
              close();
            }}
          />
        )}
      </Dropdown>
      <Dropdown
        name="Highlighter"
        icon={<Highlighter className="size-5" aria-hidden="true" />}
        swatch={state.highlight}
      >
        {(close) => (
          <Swatches
            colours={HIGHLIGHTS}
            none="No highlight"
            onPick={(hex) => {
              run().setHighlighter(hex).run();
              close();
            }}
          />
        )}
      </Dropdown>
      <Tool
        name="Clear formatting"
        onClick={() => run().unsetAllMarks().unsetTextAlign().setLineHeight(null).run()}
      >
        <RemoveFormatting className="size-5" aria-hidden="true" />
      </Tool>
      <Gap />
      <Tool name="Bulleted list" on={state.bullets} onClick={() => run().toggleBulletList().run()}>
        <List className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Numbered list" on={state.numbers} onClick={() => run().toggleOrderedList().run()}>
        <ListOrdered className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Decrease indent" onClick={() => run().indentLess().run()}>
        <ListIndentDecrease className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Increase indent" onClick={() => run().indentMore().run()}>
        <ListIndentIncrease className="size-5" aria-hidden="true" />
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
      <label className="sr-only" htmlFor={`${own}-line`}>
        Line spacing
      </label>
      <select
        id={`${own}-line`}
        value={state.lineHeight}
        onChange={(event) =>
          run()
            .setLineHeight(event.target.value === '' ? null : event.target.value)
            .run()
        }
        className={select}
      >
        <option value="">Line spacing</option>
        {LINE_HEIGHTS.map((each) => (
          <option key={each} value={each}>
            {each}
          </option>
        ))}
      </select>
      {props.onFind !== undefined && (
        <>
          <Gap />
          <Tool name="Find and replace (Ctrl+F)" onClick={props.onFind}>
            <Search className="size-5" aria-hidden="true" />
          </Tool>
        </>
      )}
    </>
  );

  const insert = (
    <>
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
      <Tool
        name="Insert a table"
        onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
      >
        <Table2 className="size-5" aria-hidden="true" />
      </Tool>
      <Gap />
      <Tool name="Start a new page" onClick={() => run().setPageBreak().run()}>
        <SeparatorHorizontal className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Line across" onClick={() => run().setHorizontalRule().run()}>
        <Minus className="size-5" aria-hidden="true" />
      </Tool>
      <Gap />
      <Dropdown name="Symbol" icon={<Omega className="size-5" aria-hidden="true" />}>
        {(close) =>
          SYMBOLS.map(([symbol, name]) => (
            <button
              key={symbol}
              type="button"
              title={name}
              aria-label={name}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                run().insertContent(symbol).run();
                close();
              }}
              className="grid size-11 place-items-center rounded-lg border border-line text-xl hover:bg-hover"
            >
              {symbol}
            </button>
          ))
        }
      </Dropdown>
      <Tool
        name="Today’s date"
        onClick={() =>
          run()
            .insertContent(officeDay(officeToday({ now: new Date().toISOString() })))
            .run()
        }
      >
        <CalendarDays className="size-5" aria-hidden="true" />
      </Tool>
    </>
  );

  const layout =
    props.page !== undefined && props.onPage !== undefined ? (
      <PageSetup page={props.page} onChange={props.onPage} disabled={props.pageLocked} bare />
    ) : (
      <p className="text-base text-muted">The page is set where the paper is saved.</p>
    );

  const viewTab =
    view === undefined ? (
      <p className="text-base text-muted">Nothing to change here.</p>
    ) : (
      <>
        <Tool name="Navigation pane" on={view.nav} onClick={() => view.setNav(!view.nav)}>
          <PanelLeft className="size-5" aria-hidden="true" />
        </Tool>
        <Tool
          name={view.full ? 'Leave full screen' : 'Full screen'}
          on={view.full}
          onClick={() => view.setFull(!view.full)}
        >
          {view.full ? (
            <Minimize2 className="size-5" aria-hidden="true" />
          ) : (
            <Maximize2 className="size-5" aria-hidden="true" />
          )}
        </Tool>
        <Gap />
        <Tool
          name="Zoom out"
          disabled={view.zoom <= 50}
          onClick={() => view.setZoom(Math.max(50, view.zoom - 10))}
        >
          <ZoomOut className="size-5" aria-hidden="true" />
        </Tool>
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => view.setZoom(100)}
          className="min-h-11 rounded-lg px-3 text-base hover:bg-hover"
        >
          {view.zoom} % (back to 100 %)
        </button>
        <Tool
          name="Zoom in"
          disabled={view.zoom >= 200}
          onClick={() => view.setZoom(Math.min(200, view.zoom + 10))}
        >
          <ZoomIn className="size-5" aria-hidden="true" />
        </Tool>
      </>
    );

  return (
    <div
      role="toolbar"
      aria-label="Writing tools"
      className="sticky top-0 z-10 rounded-t-2xl border border-b-0 border-line bg-card"
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 pt-1">
        <div role="tablist" aria-label="Ribbon" className="flex flex-wrap">
          {RIBBON_TABS.map((each) => (
            <button
              key={each}
              type="button"
              role="tab"
              aria-selected={tab === each}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setTab(each)}
              className={`min-h-11 border-b-2 px-3 text-base font-semibold ${
                tab === each
                  ? 'border-blue text-blue'
                  : 'border-transparent text-ink hover:bg-hover'
              }`}
            >
              {each}
            </button>
          ))}
        </div>
        <span className="ml-auto flex">
          <Tool name="Undo" disabled={!state.canUndo} onClick={() => run().undo().run()}>
            <Undo2 className="size-5" aria-hidden="true" />
          </Tool>
          <Tool name="Redo" disabled={!state.canRedo} onClick={() => run().redo().run()}>
            <Redo2 className="size-5" aria-hidden="true" />
          </Tool>
        </span>
      </div>
      <div
        role="tabpanel"
        aria-label={tab}
        className="flex flex-wrap items-center gap-0.5 px-2 py-1.5"
      >
        {tab === 'Home' && home}
        {tab === 'Insert' && insert}
        {tab === 'Layout' && <div className="w-full">{layout}</div>}
        {tab === 'View' && viewTab}
      </div>
      {state.inTable && (
        <div
          role="group"
          aria-label="Table tools"
          className="flex flex-wrap items-center gap-0.5 border-t border-line px-2 py-1.5"
        >
          <span className="px-2 text-base font-semibold text-muted">Table</span>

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
        </div>
      )}
      {state.picture && (
        <div className="border-t border-line px-2 py-1.5">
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
        </div>
      )}
      {said !== null && (
        <p role="alert" className="m-2 rounded-lg bg-red-tint p-3 text-base text-red">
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
  const titleId = `${useId()}-sign`;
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
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 grid place-items-center bg-night/40 p-4"
    >
      <div className="w-full max-w-xl rounded-2xl bg-card p-5 shadow-lg">
        <h2 id={titleId} className="text-2xl font-bold">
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
export function Sheet({
  editor,
  page,
  zoom = 100,
}: {
  editor: Editor;
  page: PageLayout;
  /** The View tab's zoom, in per cent (Batch 36). */
  zoom?: number;
}) {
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
        style={zoom === 100 ? undefined : { zoom: zoom / 100 }}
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
export function PageSetup(props: {
  page: PageLayout;
  onChange: (page: PageLayout) => void;
  disabled?: boolean;
  /** Inside the ribbon's Layout tab: the settings alone, with no box to open. */
  bare?: boolean;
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
  const settings = (
    <fieldset
      className={`grid gap-3 sm:grid-cols-3 ${props.bare === true ? '' : 'mt-3'}`}
      disabled={disabled}
    >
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
        The letterhead is chosen when the paper is sent out, so the same paper can go on any of the
        office&rsquo;s letterheads.
      </p>
    </fieldset>
  );
  if (props.bare === true) return settings;
  return (
    <details className="mt-4 rounded-2xl border border-line bg-card p-4">
      <summary className="min-h-11 cursor-pointer content-center text-lg font-semibold">
        Page setup
      </summary>
      {settings}
    </details>
  );
}

export function useOfficeEditor(content: object, editable: boolean) {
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
        // Batch 36: the browser's own spell check, in Indian English.
        spellcheck: 'true',
        lang: 'en-IN',
        class: 'min-h-[24rem] outline-none',
      },
    },
  });
}

function EditPaper({ paper, draft }: { paper: EditorPaper; draft: EditorDraft | null }) {
  const navigate = useNavigate();
  // The others on the paper see "changing" while this is open, and this screen shows them (UAT, 20 Dec
  // 2026: someone writing here was invisible to the people reading the paper).
  const others = usePresence(paper.id, null, 'editing');
  const [layout, setLayout] = useLayout(['one', 'output', 'two']);
  const [everTwo, setEverTwo] = useState(layout === 'two');
  const session = usePaperSession(
    { ...paper, page: paper.page ?? PLAIN_PAGE },
    {
      draft,
      onSaved: () => {
        // One page goes back to the paper, as before; two sides stay, and the other side follows.
        if (layout === 'one') void navigate(`/documents/${paper.id}`);
      },
    },
  );
  const { editor, page, setPage, version } = session;
  const writing = (
    <WordDesk editor={editor} page={page} onPage={setPage} pageLocked={!paper.canSave} />
  );
  return (
    <>
      <p className="text-lg text-muted">
        <Link to={`/documents/${paper.id}`} className="font-semibold text-blue underline">
          {paper.title}
        </Link>{' '}
        · version {version}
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
      {layout !== 'two' && <DraftNotes session={session} />}
      <LayoutSwitch
        layout={layout}
        allowed={['one', 'output', 'two']}
        onChange={(to) => {
          setLayout(to);
          if (to === 'two') setEverTwo(true);
        }}
      />
      {layout !== 'two' && paper.warnings.length > 0 && (
        <ul
          role="status"
          className="mt-4 flex flex-col gap-1 rounded-xl border-l-4 border-amber bg-amber-tint p-4 text-lg"
        >
          {paper.warnings.map((each) => (
            <li key={each}>{each}</li>
          ))}
        </ul>
      )}
      {layout !== 'two' && !paper.canSave && (
        <p role="status" className="mt-4 rounded-xl bg-hover p-4 text-lg">
          This is a stamped copy. It is read here, never changed.
        </p>
      )}
      <TwoColumns
        single={layout === 'one'}
        left={{
          name: layout === 'two' ? 'This paper' : 'Writing',
          body:
            layout === 'two' ? (
              <PaperSide
                session={session}
                heading={<h2 className="text-2xl font-bold">{paper.title}</h2>}
              />
            ) : (
              writing
            ),
        }}
        right={{
          name: layout === 'two' ? 'The other paper' : 'Output and trace',
          body: (
            <>
              {layout === 'output' && (
                <SideViews
                  views={['output', 'trace', 'trail']}
                  label="What to show beside the writing"
                  editor={editor}
                  page={page}
                  paperId={paper.id}
                  title={paper.title}
                  baseVersion={version}
                />
              )}
              {/* Kept mounted once opened: switching layout never loses what was typed there. */}
              {everTwo && (
                <div hidden={layout !== 'two'}>
                  <SecondPaper besideId={paper.id} />
                </div>
              )}
            </>
          ),
        }}
      />
      {layout !== 'two' && (
        <div className="mt-5">
          <SaveRow session={session} leave />
        </div>
      )}
    </>
  );
}

/** /documents/:id/write — a paper opened in the office's editor. */
export function EditorScreen() {
  const { id = '' } = useParams();
  // Never kept once the editor closes: each opening reads the newest version, so a save stands on it.
  const paper = useQuery({
    queryKey: ['editable', id],
    queryFn: () => fetchEditable(id),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  // The person's own draft; if it cannot be read, the paper still opens as it was saved.
  const draft = useQuery({
    queryKey: ['draft', id],
    queryFn: () => fetchDraft(id),
    gcTime: 0,
    retry: false,
  });
  // A copy from before this opening is never written on: wait for the one asked for now.
  if (paper.isPending || draft.isPending || (!paper.isFetchedAfterMount && !paper.isError))
    return <Loading page what="the paper" />;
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
  // Batch 37: "Make this a Word paper" from the Assistant brings its answer here, ready to change.
  const location = useLocation();
  const fromAssistant = (location.state as { fromAssistant?: object } | null)?.fromAssistant;
  if (draft.isPending) return <Loading page what="your paper" />;
  return <NewPaper draft={draft.data ?? null} fromAssistant={fromAssistant ?? null} />;
}

function NewPaper({
  draft,
  fromAssistant,
}: {
  draft: EditorDraft | null;
  fromAssistant: object | null;
}) {
  const navigate = useNavigate();
  const editor = useOfficeEditor(fromAssistant ?? draft?.doc ?? EMPTY, true);
  const [title, setTitle] = useState(fromAssistant === null ? (draft?.title ?? '') : '');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState<PageLayout>(draft?.page ?? PLAIN_PAGE);
  const [layout, setLayout] = useLayout(['one', 'output']);
  const [cameBack, setCameBack] = useState<string | null>(
    fromAssistant === null ? (draft?.savedAt ?? null) : null,
  );
  // An unsaved new paper was waiting when the Assistant's answer came: it may be brought back instead.
  const [waitingPaper, setWaitingPaper] = useState<EditorDraft | null>(
    fromAssistant === null ? null : draft,
  );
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
      <label className="mt-5 flex flex-col gap-1 text-lg font-semibold">
        Title of the paper
        <input
          className={field}
          value={title}
          maxLength={150}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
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
      {fromAssistant !== null && (
        <p role="status" className="mt-4 rounded-xl border-l-4 border-blue bg-card p-4 text-lg">
          The Assistant's answer is here, ready to change. Give it a title and save it: it waits in
          your Inbox to be filed.
        </p>
      )}
      {waitingPaper !== null && (
        <div
          role="status"
          className="mt-4 flex flex-col gap-3 rounded-xl border-l-4 border-amber bg-amber-tint p-4 text-lg sm:flex-row sm:items-center"
        >
          <p className="flex-1">
            You also had an unsaved new paper from {draftTime(waitingPaper.savedAt)}. It is replaced
            by this answer once you type.
          </p>
          <button
            type="button"
            className={plain}
            onClick={() => {
              editor.commands.setContent(waitingPaper.doc, { emitUpdate: false });
              setTitle(waitingPaper.title ?? '');
              setPage(waitingPaper.page);
              setWaitingPaper(null);
            }}
          >
            Bring that paper back instead
          </button>
        </div>
      )}
      <LayoutSwitch layout={layout} allowed={['one', 'output']} onChange={setLayout} />
      <TwoColumns
        single={layout === 'one'}
        left={{
          name: 'Writing',
          body: <WordDesk editor={editor} page={page} onPage={setPage} />,
        }}
        right={{
          name: 'Output',
          body: layout === 'output' && (
            <OutputView editor={editor} page={page} paperId={null} title={title || 'New paper'} />
          ),
        }}
      />
      <AutoSaveLine state={auto.state} />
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
      <div className="mt-3">
        <Said error={write.error ?? startAfresh.error} />
      </div>
    </>
  );
}
