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
  Italic,
  List,
  ListOrdered,
  Minus,
  Redo2,
  Rows3,
  SeparatorHorizontal,
  Table2,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  fetchEditable,
  noSignal,
  PLAIN_PAGE,
  saveEditable,
  sentenceOf,
  writeNewPaper,
  type EditorPaper,
  type PageLayout,
} from '../api';
import { Failed, Loading, NoSignal } from '../ui/states';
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
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      canMerge: e.can().mergeCells(),
      canSplit: e.can().splitCell(),
    }),
  });
  const run = () => editor.chain().focus();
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
      <Tool name="Align left" on={state.left} onClick={() => run().setTextAlign('left').run()}>
        <AlignLeft className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Centre" on={state.center} onClick={() => run().setTextAlign('center').run()}>
        <AlignCenter className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Align right" on={state.right} onClick={() => run().setTextAlign('right').run()}>
        <AlignRight className="size-5" aria-hidden="true" />
      </Tool>
      <Tool name="Justify" on={state.justify} onClick={() => run().setTextAlign('justify').run()}>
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

function EditPaper({ paper }: { paper: EditorPaper }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const editor = useOfficeEditor(paper.doc, paper.canSave);
  const [note, setNote] = useState('');
  const [page, setPage] = useState<PageLayout>(paper.page ?? PLAIN_PAGE);
  const save = useMutation({
    mutationFn: () =>
      saveEditable(paper.id, {
        baseVersion: paper.version,
        doc: editor.getJSON(),
        page,
        ...(note.trim() === '' ? {} : { note: note.trim() }),
      }),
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
      <PageSetup page={page} onChange={setPage} disabled={!paper.canSave} />
      <div className="mt-5">
        <Toolbar editor={editor} />
        <Sheet editor={editor} page={page} />
      </div>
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
            Leave without saving
          </Link>
        </div>
      )}
      <div className="mt-3">
        <Said error={save.error} />
      </div>
    </>
  );
}

/** /documents/:id/write — a paper opened in the office's editor. */
export function EditorScreen() {
  const { id = '' } = useParams();
  const paper = useQuery({ queryKey: ['editable', id], queryFn: () => fetchEditable(id) });
  if (paper.isPending) return <Loading page what="the paper" />;
  if (paper.isError) {
    if (noSignal(paper.error)) return <NoSignal page onRetry={() => void paper.refetch()} />;
    return (
      <Failed
        page
        title="This paper could not be opened in the editor."
        hint={sentenceOf(paper.error) ?? 'Nothing was changed. Try again in a moment.'}
        onRetry={() => void paper.refetch()}
      />
    );
  }
  return <EditPaper paper={paper.data} />;
}

/** /write — a new paper, written in the app. It arrives in the Inbox to be filed. */
export function NewPaperScreen() {
  const navigate = useNavigate();
  const editor = useOfficeEditor(EMPTY, true);
  const [title, setTitle] = useState('');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState<PageLayout>(PLAIN_PAGE);
  const write = useMutation({
    mutationFn: () =>
      writeNewPaper({ title: title.trim(), doc: editor.getJSON(), page, private: mine }),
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
      <PageSetup page={page} onChange={setPage} />
      <div className="mt-5">
        <Toolbar editor={editor} />
        <Sheet editor={editor} page={page} />
      </div>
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
        <Said error={write.error} />
      </div>
    </>
  );
}
