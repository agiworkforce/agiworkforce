import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodeBlockEditorContext } from './codeBlockEditor';
import { GeneratedFileLinksContext, type GeneratedFileLink } from './generatedFileLinks';
import { HostBridgeContext, type ChatHostBridge } from '../../lib/hostBridge';

vi.mock('./MermaidDiagram', () => ({
  MermaidDiagram: ({ source }: { source: string }) => <pre>{source}</pre>,
}));

vi.mock('./HighlightedCode', () => ({
  HighlightedCode: ({ code }: { code: string }) => <>{code}</>,
}));

const { MarkdownContent } = await import('./MarkdownContent');

const FRAME_WORK_URL = 'https://frame.work';
const PRICE_LABEL = '$1,999';

const CITATIONS = [{ url: FRAME_WORK_URL, title: 'Framework Laptop 13' }] as const;

beforeEach(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

describe('MarkdownContent citation links', () => {
  it('keeps a priced table cell readable when its href matches a cited domain', () => {
    const markdown = [
      '| Laptop | Price |',
      '| --- | --- |',
      `| Framework 13 | [**${PRICE_LABEL}**](${FRAME_WORK_URL}) |`,
    ].join('\n');

    render(<MarkdownContent content={markdown} citations={CITATIONS} />);

    const link = screen.getByRole('link', { name: PRICE_LABEL });
    expect(link.getAttribute('href')).toBe(FRAME_WORK_URL);
    expect(link.querySelector('strong')?.textContent).toBe(PRICE_LABEL);
  });

  it('collapses a link whose own text is only the cited bare domain', () => {
    render(
      <MarkdownContent
        content={`Buy it at [frame.work](${FRAME_WORK_URL}).`}
        citations={CITATIONS}
      />,
    );

    expect(screen.getByRole('link', { name: /^Source 1:/ }).getAttribute('href')).toBe(
      FRAME_WORK_URL,
    );
  });

  it('collapses a bracketed citation marker into a chip', () => {
    render(<MarkdownContent content="The price held [1]." citations={CITATIONS} />);

    expect(screen.getByRole('link', { name: /^Source 1:/ }).getAttribute('href')).toBe(
      FRAME_WORK_URL,
    );
    expect(screen.queryByText('[1]')).toBeNull();
  });

  it('leaves uncertain numeric markers unlinked without disabling explicit source links', () => {
    render(
      <MarkdownContent
        content={`Uncertain [1]. See [Framework pricing](${FRAME_WORK_URL}).`}
        citations={CITATIONS}
        linkifyNumericCitations={false}
      />,
    );

    expect(screen.getByText(/Uncertain \[1\]/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Source 1:/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Framework pricing' }).getAttribute('href')).toBe(
      FRAME_WORK_URL,
    );
  });

  it('keeps prose link text when the href is an exact cited url', () => {
    render(
      <MarkdownContent
        content={`See the [Framework pricing page](${FRAME_WORK_URL}) for details.`}
        citations={CITATIONS}
      />,
    );

    expect(screen.getByRole('link', { name: 'Framework pricing page' }).getAttribute('href')).toBe(
      FRAME_WORK_URL,
    );
  });
});

describe('MarkdownContent task lists', () => {
  const TASK_LIST = '- [x] Shipped\n- [ ] Pending';

  it('renders a completed item as a checked, disabled checkbox', () => {
    render(<MarkdownContent content={TASK_LIST} />);

    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    expect((boxes[0] as HTMLInputElement).checked).toBe(true);
    expect((boxes[0] as HTMLInputElement).disabled).toBe(true);
    expect((boxes[1] as HTMLInputElement).checked).toBe(false);
  });

  it('drops the bullet marker from a task list and its items', () => {
    const { container } = render(<MarkdownContent content={TASK_LIST} />);

    const list = container.querySelector('ul');
    expect(list?.className).toContain('list-none');
    expect(list?.className).not.toContain('list-disc');
    for (const item of Array.from(container.querySelectorAll('li'))) {
      expect(item.className).toContain('list-none');
    }
  });

  it('keeps the bullet marker on a plain list', () => {
    const { container } = render(<MarkdownContent content={'- One\n- Two'} />);

    const list = container.querySelector('ul');
    expect(list?.className).toContain('list-disc');
    expect(list?.className).not.toContain('list-none');
  });

  it('paints a finished step in the grey of quiet text with a tick in the page colour, never in blue', () => {
    const { container } = render(<MarkdownContent content={TASK_LIST} />);

    const boxes = Array.from(container.querySelectorAll('input[type="checkbox"]'));
    const checkedBox = boxes[0]?.parentElement;
    const openBox = boxes[1]?.parentElement;
    expect(checkedBox?.className).toContain('bg-[var(--chat-text-muted)]');
    expect(checkedBox?.className).toContain('text-[var(--chat-bg)]');
    expect(checkedBox?.className).not.toContain('accent');
    expect(checkedBox?.querySelector('svg')).not.toBeNull();
    expect(openBox?.className).toContain('border-[var(--chat-text-muted)]');
    expect(checkedBox?.className).toContain('border-[var(--chat-text-muted)]');
    expect(openBox?.querySelector('svg')).toBeNull();
  });
});

describe('MarkdownContent table alignment', () => {
  const OVERFLOWING_TABLE = [
    '| Resource | Rules |',
    '| --- | --- |',
    '| Guide | Escape `|` in cells and retain this complete rule. |',
  ].join('\n');

  it.each([true, false])('preserves overflowing table source while streaming=%s', (isStreaming) => {
    render(<MarkdownContent content={OVERFLOWING_TABLE} isStreaming={isStreaming} />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByLabelText('Markdown code block').textContent).toBe(OVERFLOWING_TABLE);
  });

  it('copies every character from an overflowing generated table', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<MarkdownContent content={OVERFLOWING_TABLE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledExactlyOnceWith(OVERFLOWING_TABLE));
  });

  it('keeps synthetic fallback source out of the fenced-code editor', () => {
    render(
      <CodeBlockEditorContext.Provider value={vi.fn()}>
        <MarkdownContent content={OVERFLOWING_TABLE} />
      </CodeBlockEditorContext.Provider>,
    );
    expect(screen.queryByRole('button', { name: 'Edit this code beside the chat' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Expand code' })).toBeTruthy();
  });

  it('retains the editor for a real Markdown code fence', () => {
    const openEditor = vi.fn();
    render(
      <CodeBlockEditorContext.Provider value={openEditor}>
        <MarkdownContent content={'```markdown\n# Saved source\n```'} />
      </CodeBlockEditorContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit this code beside the chat' }));
    expect(openEditor).toHaveBeenCalledExactlyOnceWith('# Saved source');
  });

  it('keeps valid escaped inline pipes in a normal table', () => {
    const source = OVERFLOWING_TABLE.replace('`|`', '`\\|`');
    const { container } = render(<MarkdownContent content={source} />);
    expect(screen.getByRole('table')).toBeTruthy();
    expect(container.querySelectorAll('td')).toHaveLength(2);
    expect(container.querySelectorAll('td')[1]?.textContent).toBe(
      'Escape | in cells and retain this complete rule.',
    );
  });

  it('does not render executable markup hidden in an overflowing cell', () => {
    const source = '| Key | Value |\n| --- | --- |\n| A | B | <img src=x onerror=alert(1)> |';
    const { container } = render(<MarkdownContent content={source} />);
    expect(container.querySelector('img,script,iframe')).toBeNull();
    expect(screen.getByLabelText('Markdown code block').textContent).toBe(source);
  });

  it('keeps a short row as an ordinary table', () => {
    render(<MarkdownContent content={'| A | B |\n| --- | --- |\n| One |'} />);
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'One' })).toBeTruthy();
  });

  it('maps left, center and right alignment to start, center and end on headers and cells', () => {
    const markdown = [
      '| Label | Status | Amount |',
      '| :--- | :---: | ---: |',
      '| Alpha | Ready | 1,234 |',
    ].join('\n');

    const { container } = render(<MarkdownContent content={markdown} />);

    const headers = Array.from(container.querySelectorAll('th'));
    const cells = Array.from(container.querySelectorAll('td'));
    expect(headers.map((header) => header.className)).toEqual([
      expect.stringContaining('text-start'),
      expect.stringContaining('text-center'),
      expect.stringContaining('text-end'),
    ]);
    expect(cells.map((cell) => cell.className)).toEqual([
      expect.stringContaining('text-start'),
      expect.stringContaining('text-center'),
      expect.stringContaining('text-end'),
    ]);
    expect(cells[2]?.textContent).toBe('1,234');
    const region = screen.getByRole('region', { name: 'Table' });
    expect(region.className).toContain('overflow-x-auto');
    expect(region.querySelector('table')).not.toBeNull();
  });
});

describe('MarkdownContent literal HTML', () => {
  it('preserves underline while stripping its executable attributes and arbitrary styles', () => {
    const { container } = render(
      <MarkdownContent
        content={'Select <u onclick="alert(1)" style="position:fixed">this text</u>.'}
      />,
    );

    const underline = container.querySelector('u');
    expect(underline?.textContent).toBe('this text');
    expect(underline?.hasAttribute('onclick')).toBe(false);
    expect(underline?.hasAttribute('style')).toBe(false);
    expect(container.textContent).toBe('Select this text.');
  });

  it('keeps an angle-bracket placeholder visible as text', () => {
    const { container } = render(
      <MarkdownContent content={'**Result:** FINAL=<number>'} literalHtml />,
    );

    expect(container.textContent).toContain('Result: FINAL=<number>');
    expect(container.querySelector('number')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('Result:');
  });

  it('shows hostile markup literally without creating executable elements', () => {
    const hostile = '<script>window.__xss=1</script><img src=x onerror="window.__xss=1">';
    const { container } = render(<MarkdownContent content={hostile} literalHtml />);

    expect(container.textContent).toContain(hostile);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).toContain('&lt;script&gt;');
    expect(container.innerHTML).toContain('&lt;img');
  });
});

describe('MarkdownContent broken characters', () => {
  it('shows an HTML block that holds two unpaired low surrogates', () => {
    const { container } = render(
      <MarkdownContent content={'<p>Report \udc00\udc00 ready</p>\n\nNext paragraph.'} />,
    );

    const [block, next] = container.querySelectorAll('p');
    expect(block?.textContent).toMatch(/^Report .* ready$/);
    expect(next?.textContent).toBe('Next paragraph.');
  });
});

describe('MarkdownContent unlabeled fences', () => {
  it('renders a multiline fence without a language as a code block with plain-text language', () => {
    const { container } = render(<MarkdownContent content={'```\nline one\nline two\n```'} />);
    expect(container.querySelector('.code-block-container')).not.toBeNull();
    expect(container.querySelector('.code-block-lang-label')?.textContent).toBe('Plain text');
  });

  it('keeps inline code inline', () => {
    const { container } = render(<MarkdownContent content="use `npm test` here" />);
    expect(container.querySelector('.code-block-container')).toBeNull();
  });

  it('keeps the inline styles and hidden layer KaTeX lays a formula out with', () => {
    const { container } = render(<MarkdownContent content={'Energy is $E = mc^2$.'} />);

    const html = container.querySelector('.katex .katex-html');
    expect(html).not.toBeNull();
    expect(html?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('.katex-html [style]').length).toBeGreaterThan(0);
  });

  it('keeps asterisks inside inline math instead of reading them as emphasis', () => {
    const { container } = render(
      <MarkdownContent content={'So $a*b*c$ holds, and *this* is italic.'} />,
    );

    expect(container.querySelectorAll('.katex')).toHaveLength(1);
    expect(container.querySelector('.katex annotation')?.textContent).toBe('a*b*c');
    expect(container.querySelectorAll('em')).toHaveLength(1);
    expect(container.querySelector('em')?.textContent).toBe('this');
  });

  it('renders an inline \\( \\) formula that holds escaped currency signs as one formula', () => {
    const { container } = render(
      <MarkdownContent
        content={
          'Your balance grows to \\( \\$5{,}000 \\times (1.005)^{120} = \\$9{,}096.98 \\) by then.'
        }
      />,
    );

    expect(container.querySelectorAll('.katex')).toHaveLength(1);
    expect(container.querySelector('.katex annotation')?.textContent).toBe(
      '\\$5{,}000 \\times (1.005)^{120} = \\$9{,}096.98',
    );
    expect(container.querySelector('.katex-display')).toBeNull();
    expect(container.querySelector('.katex-html')?.textContent).not.toContain('\\times');
    expect(container.textContent).toContain('by then.');
  });

  it('leaves one-line display math in a fence as written', () => {
    const { container } = render(<MarkdownContent content={'```latex\n$$x+y$$\n```'} />);
    expect(container.querySelector('.katex')).toBeNull();
    expect(container.textContent).toContain('$$x+y$$');
  });
});

describe('MarkdownContent footnotes', () => {
  it('links each reference to its definition and back through matching ids', () => {
    const { container } = render(
      <MarkdownContent content={'Claim[^1] and more.\n\n[^1]: The note.'} />,
    );
    const reference = container.querySelector('sup a') as HTMLAnchorElement;
    const target = reference.getAttribute('href')?.slice(1) ?? '';
    const definition = container.querySelector(`li[id="${target}"]`);
    expect(definition).not.toBeNull();
    const back = definition?.querySelector('a') as HTMLAnchorElement;
    expect(container.querySelector(`a[id="${back.getAttribute('href')?.slice(1)}"]`)).toBe(
      reference,
    );
  });

  it('keeps footnote ids unique between two messages on one page', () => {
    const first = render(<MarkdownContent content={'A[^1]\n\n[^1]: one'} footnoteScope="m1" />);
    const second = render(<MarkdownContent content={'B[^1]\n\n[^1]: two'} footnoteScope="m2" />);
    const idOf = (view: typeof first) => view.container.querySelector('li')?.getAttribute('id');
    expect(idOf(first)).toBeTruthy();
    expect(idOf(first)).not.toBe(idOf(second));
  });

  it('keeps the sanitizer prefix on raw html ids and leaves other in-page links as written', () => {
    const { container } = render(
      <MarkdownContent content={'<div id="config">x</div>\n\n[source](#research-source-2)'} />,
    );
    expect(container.querySelector('[id="config"]')).toBeNull();
    expect(container.querySelector('[id="user-content-config"]')).not.toBeNull();
    expect(container.querySelector('a')?.getAttribute('href')).toBe('#research-source-2');
  });
});

describe('MarkdownContent table chrome', () => {
  const markdown = [
    '| Building | City | Height |',
    '| --- | --- | ---: |',
    '| Burj Khalifa | Dubai | 828 m |',
    '| Shanghai Tower | Shanghai | 632 m |',
  ].join('\n');

  it('draws only horizontal rules: no outer border, no column rules, no header fill', () => {
    const { container } = render(<MarkdownContent content={markdown} />);
    const table = container.querySelector('table');
    const cells = Array.from(container.querySelectorAll('th, td'));
    expect(table?.className.split(/\s+/)).not.toContain('border');
    for (const cell of cells) {
      const classes = cell.className.split(/\s+/);
      expect(classes).toContain('border-b');
      expect(classes).not.toContain('border');
      expect(classes.some((name) => name.startsWith('bg-'))).toBe(false);
      expect(classes).toContain('align-top');
    }
    expect(table?.className).toContain('[&_tbody>tr:last-child>td]:border-b-0');
  });

  it('keeps real header cells in a header row, in semibold and one step below body size', () => {
    const { container } = render(<MarkdownContent content={markdown} />);
    const headers = screen.getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual(['Building', 'City', 'Height']);
    expect(headers.every((header) => header.closest('thead') !== null)).toBe(true);
    expect(headers.every((header) => header.className.includes('font-semibold'))).toBe(true);
    expect(container.querySelector('table')?.className.split(/\s+/)).toContain('text-sm');
  });

  it('right-aligns a column the answer marked numeric, with tabular figures', () => {
    render(<MarkdownContent content={markdown} />);
    const height = screen.getByRole('cell', { name: '828 m' });
    const city = screen.getByRole('cell', { name: 'Dubai' });
    expect(height.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['text-end', 'tabular-nums']),
    );
    expect(city.className.split(/\s+/)).toContain('text-start');
    expect(city.className.split(/\s+/)).not.toContain('tabular-nums');
  });

  it('scrolls a wide table inside a labelled, focusable region that never clamps its height', () => {
    render(<MarkdownContent content={markdown} />);
    const region = screen.getByRole('region', { name: 'Table' });
    expect(region.getAttribute('tabindex')).toBe('0');
    const classes = region.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['overflow-x-auto', 'max-w-full']));
    expect(classes.some((name) => name.startsWith('max-h-'))).toBe(false);
    expect(region.querySelector('table')?.className.split(/\s+/)).toContain('w-full');
  });

  it('gives the table actions their own row, so revealing them covers no text above the table', () => {
    const { container } = render(<MarkdownContent content={markdown} />);
    const actions = container.querySelector('[data-markdown-table-actions]');
    const classes = actions?.className.split(/\s+/) ?? [];
    expect(classes).toEqual(
      expect.arrayContaining([
        'opacity-0',
        'pointer-events-none',
        'group-hover/table:opacity-100',
        'group-focus-within/table:opacity-100',
        '[@media(hover:none)]:opacity-100',
      ]),
    );
    expect(classes).not.toContain('absolute');
    expect(classes).not.toContain('bottom-full');
    expect(actions?.querySelector('button[aria-label="Copy table"]')).not.toBeNull();
    expect(actions?.querySelector('button[aria-label="Expand table"]')).not.toBeNull();
  });
});

describe('MarkdownContent links and headings', () => {
  it('draws a link in the one blue with an underline, and no arrow after its words', () => {
    render(<MarkdownContent content="Read [Qdrant](https://qdrant.tech/documentation/)." />);
    const link = screen.getByRole('link', { name: 'Qdrant' });
    expect(link.className.split(/\s+/)).toEqual(
      expect.arrayContaining([
        'text-[var(--chat-accent-primary-text)]',
        'underline',
        'underline-offset-4',
      ]),
    );
    expect(link.querySelector('svg')).toBeNull();
  });

  it('opens a section heading with generous space above and drops it at the top', () => {
    const { container } = render(<MarkdownContent content={'Intro.\n\n## Trade-offs\n\nBody.'} />);
    const heading = container.querySelector('h2');
    expect(heading?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['mt-7', 'mb-3', 'first:mt-0']),
    );
  });
});

describe('MarkdownContent sandbox file links', () => {
  const FILE_ID = '0d9aeb96-c753-45b8-a48c-6033b9545424';
  const FILE = {
    id: FILE_ID,
    fileName: 'Picnic_Grocery_List.docx',
    uri: `/api/files/${FILE_ID}`,
  };
  const ANSWER =
    'Here it is: [**Download the grocery list (.docx)**](sandbox:/home/user/Picnic_Grocery_List.docx)';

  function renderWithFiles(content: string, files: readonly GeneratedFileLink[]) {
    return render(
      <GeneratedFileLinksContext.Provider value={files}>
        <MarkdownContent content={content} />
      </GeneratedFileLinksContext.Provider>,
    );
  }

  it('links a sandbox path to the stored file the message generated', () => {
    renderWithFiles(ANSWER, [FILE]);

    const link = screen.getByRole('link', { name: 'Download the grocery list (.docx)' });
    expect(link.getAttribute('href')).toBe(`/api/files/${FILE_ID}`);
    expect(link.getAttribute('download')).toBe('Picnic_Grocery_List.docx');
    expect(link.getAttribute('target')).toBeNull();
    expect(link.querySelector('strong')?.textContent).toBe('Download the grocery list (.docx)');
  });

  it('matches a percent-encoded path and links the last file saved under that name', () => {
    const revised = {
      ...FILE,
      id: 'revised',
      uri: '/api/files/revised',
      fileName: 'Picnic List.docx',
    };
    renderWithFiles('[the list](sandbox:/home/user/Picnic%20List.docx)', [
      { ...revised, id: 'first', uri: '/api/files/first' },
      revised,
    ]);

    expect(screen.getByRole('link', { name: 'the list' }).getAttribute('href')).toBe(
      '/api/files/revised',
    );
  });

  it('renders the text without a dead link when no generated file matches', () => {
    renderWithFiles(ANSWER, [{ ...FILE, fileName: 'Other.docx' }]);

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Download the grocery list (.docx)').tagName).toBe('STRONG');
  });

  it('renders the text without a dead link when the message has no generated files', () => {
    render(<MarkdownContent content={ANSWER} />);

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Download the grocery list (.docx)')).toBeTruthy();
  });

  it('leaves a sandbox path inside a code block as written', () => {
    const { container } = renderWithFiles(
      '```md\n[x](sandbox:/home/user/Picnic_Grocery_List.docx)\n```',
      [FILE],
    );

    expect(screen.queryByRole('link')).toBeNull();
    expect(container.textContent).toContain('sandbox:/home/user/Picnic_Grocery_List.docx');
  });

  it('downloads through the host bridge where the host reads cloud files itself', async () => {
    const fetchCloudFile = vi.fn(async () => new Blob(['docx']));
    const bridge = { getSnapshot: vi.fn(), fetchCloudFile } as unknown as ChatHostBridge;
    const createObjectURL = vi.fn(() => 'blob:picnic');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    render(
      <HostBridgeContext.Provider value={bridge}>
        <GeneratedFileLinksContext.Provider value={[FILE]}>
          <MarkdownContent content={ANSWER} />
        </GeneratedFileLinksContext.Provider>
      </HostBridgeContext.Provider>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Download the grocery list (.docx)' }));

    expect(fetchCloudFile).toHaveBeenCalledWith(`/api/files/${FILE_ID}`);
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:picnic');
  });
});

describe('MarkdownContent literal user text', () => {
  const PASTED = ['Fix this:', 'def total(items):', '    if not items:', '        return 0'].join(
    '\n',
  );

  it('keeps the indentation of pasted code lines when the text is the user own', () => {
    const { container } = render(<MarkdownContent content={PASTED} literalHtml />);

    const paragraph = container.querySelector('p');
    expect(paragraph?.textContent).toBe(PASTED);
    expect(paragraph?.querySelector('br')).toBeNull();
  });

  it('still breaks lines with a br in an answer, which is not the user own text', () => {
    const { container } = render(<MarkdownContent content={PASTED} />);

    expect(container.querySelectorAll('p br').length).toBe(3);
  });
});
