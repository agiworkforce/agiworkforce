import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, type ReactElement } from 'react';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError } }));

vi.mock('../HighlightedCode', () => ({
  HighlightedCode: ({ code }: { code: string }) => code,
}));

vi.mock('../MermaidDiagram', () => ({
  MermaidDiagram: ({ source }: { source: string }) => source,
}));

const { CodeBlock } = await import('../CodeBlock');
const { CodeBlockEditorContext } = await import('../codeBlockEditor');

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface Mounted {
  readonly container: HTMLDivElement;
  readonly unmount: () => void;
}

function mountClient(node: ReactElement): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

const PYTHON_SOURCE = 'print("hello")\n';
const PYTHON_LANGUAGE_CLASS = 'language-python';

function findCopyButton(container: HTMLDivElement): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(
    '.code-block-header-bar > div > button:last-child',
  );
  if (!button) throw new Error('copy button not found');
  return button;
}

beforeEach(() => {
  toastError.mockClear();
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

describe('CodeBlock header', () => {
  it('renders a header bar holding the language label and the copy control', () => {
    const view = mountClient(
      <CodeBlock className={PYTHON_LANGUAGE_CLASS}>{PYTHON_SOURCE}</CodeBlock>,
    );

    const header = view.container.querySelector('.code-block-header-bar');
    expect(header).not.toBeNull();
    expect(header?.querySelector('.code-block-lang-label')).not.toBeNull();
    expect(header?.querySelector('button')).not.toBeNull();

    view.unmount();
  });

  it('shows the fence language as the label text beside a code icon', () => {
    const view = mountClient(
      <CodeBlock className={PYTHON_LANGUAGE_CLASS}>{PYTHON_SOURCE}</CodeBlock>,
    );

    const label = view.container.querySelector('.code-block-lang-label');
    expect(label?.textContent).toBe('Python');
    expect(label?.classList.contains('code-block-lang-label')).toBe(true);
    expect(label?.parentElement?.classList.contains('code-block-lang')).toBe(true);
    expect(label?.parentElement?.querySelector('svg')).not.toBeNull();

    view.unmount();
  });
});

describe('CodeBlock copy control', () => {
  it('starts as one always-visible 32px icon control at the end of the header', () => {
    const view = mountClient(
      <CodeBlock className={PYTHON_LANGUAGE_CLASS}>{PYTHON_SOURCE}</CodeBlock>,
    );

    const button = findCopyButton(view.container);
    expect(button.textContent).toBe('');
    expect(button.getAttribute('aria-label')).toBe('Copy code');
    expect(button.getAttribute('title')).toBe('Copy code');
    expect(button.className.split(/\s+/)).toEqual(expect.arrayContaining(['h-8', 'min-w-8']));
    expect(button.closest('[class*="opacity-0"]')).toBeNull();

    view.unmount();
  });

  it('writes the fenced source to the clipboard and reports success', async () => {
    const view = mountClient(
      <CodeBlock className={PYTHON_LANGUAGE_CLASS}>{PYTHON_SOURCE}</CodeBlock>,
    );

    const button = findCopyButton(view.container);
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(navigator.clipboard.writeText).toHaveBeenCalledExactlyOnceWith('print("hello")');
    expect(button.textContent).toBe('Copied');
    expect(button.getAttribute('aria-label')).toBe('Code copied');

    view.unmount();
  });

  it('reports failure when the clipboard write rejects', async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('denied'));

    const view = mountClient(
      <CodeBlock className={PYTHON_LANGUAGE_CLASS}>{PYTHON_SOURCE}</CodeBlock>,
    );

    const button = findCopyButton(view.container);
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(button.textContent).toBe('Copy failed');
    expect(button.getAttribute('aria-label')).toBe('Copying code failed');
    // The button already says so; a toast as well would be a second notice for one failure.
    expect(toastError).not.toHaveBeenCalled();

    view.unmount();
  });

  it('keeps Copy at the top of a 200-line block and copies the whole source', async () => {
    const lines = Array.from({ length: 200 }, (_, index) => {
      const number = String(index + 1).padStart(3, '0');
      return `# QA-LINE-${number}`;
    });
    lines.push('print("LONG_CODE_COMPLETE")');
    const source = lines.join('\n');
    const view = mountClient(<CodeBlock className={PYTHON_LANGUAGE_CLASS}>{source}</CodeBlock>);

    const scroller = view.container.querySelector('.code-block-body-scroll');
    const button = findCopyButton(view.container);
    expect(scroller).not.toBeNull();
    expect(button.compareDocumentPosition(scroller!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(navigator.clipboard.writeText).toHaveBeenCalledExactlyOnceWith(source);
    view.unmount();
  });
});

describe('CodeBlock horizontal scroll cues', () => {
  function sizeCode(element: HTMLElement, scrollWidth: number, clientWidth: number) {
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scrollWidth });
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: clientWidth });
  }

  it('shows a cue only on the side of a long line that still overflows', () => {
    const view = mountClient(
      <CodeBlock className={PYTHON_LANGUAGE_CLASS}>{`print("${'x'.repeat(250)}")`}</CodeBlock>,
    );
    const pre = view.container.querySelector<HTMLPreElement>('.code-block-body-scroll pre')!;
    const cue = (side: string) => view.container.querySelector(`[data-scroll-cue="${side}"]`);

    expect(cue('start')).toBeNull();
    expect(cue('end')).toBeNull();

    sizeCode(pre, 1800, 320);
    act(() => {
      pre.dispatchEvent(new Event('scroll'));
    });
    expect(cue('end')).not.toBeNull();
    expect(cue('start')).toBeNull();

    pre.scrollLeft = 1480;
    act(() => {
      pre.dispatchEvent(new Event('scroll'));
    });
    expect(cue('end')).toBeNull();
    expect(cue('start')).not.toBeNull();
    expect(cue('start')?.closest('.code-block-body-scroll')).not.toBeNull();

    view.unmount();
  });
});

describe('CodeBlock vertical scrolling', () => {
  const CODE_BLOCK_CSS = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../codeBlock.css'),
    'utf8',
  );

  function rule(selector: string): { readonly at: number; readonly body: string } {
    const at = CODE_BLOCK_CSS.indexOf(`\n${selector} {`);
    expect(at, `${selector} rule`).toBeGreaterThanOrEqual(0);
    return { at, body: CODE_BLOCK_CSS.slice(at, CODE_BLOCK_CSS.indexOf('}', at)) };
  }

  it('scrolls a tall block vertically only in the body under the header', () => {
    const body = rule('.code-block-body-scroll').body;
    expect(body).toMatch(/max-height:\s*min\(/);
    expect(body).toMatch(/overflow-y:\s*auto/);
    expect(body).toMatch(/overflow-x:\s*hidden/);
  });

  it.each(['.code-block-body-scroll pre', '.code-block-body-fill pre'])(
    'lets %s grow to its content so it never adds a second vertical scroller',
    (selector) => {
      const base = rule('.code-block-body pre');
      const override = rule(selector);
      expect(override.at).toBeGreaterThan(base.at);
      expect(override.body).toMatch(/max-height:\s*none/);
      expect(override.body).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
    },
  );
});

describe('CodeBlock secondary controls', () => {
  it('keeps Download and Expand in the header, revealed on hover, focus and touch', () => {
    const view = mountClient(
      <CodeBlock className={PYTHON_LANGUAGE_CLASS}>{PYTHON_SOURCE}</CodeBlock>,
    );

    const header = view.container.querySelector('.code-block-header-bar');
    const download = header?.querySelector('button[aria-label^="Download"]');
    const expand = header?.querySelector('button[aria-label="Expand code"]');
    expect(download).not.toBeNull();
    expect(expand).not.toBeNull();
    const group = expand?.parentElement?.className.split(/\s+/) ?? [];
    expect(group).toEqual(
      expect.arrayContaining([
        'opacity-0',
        'group-hover/code:opacity-100',
        'group-focus-within/code:opacity-100',
        '[@media(hover:none)]:opacity-100',
      ]),
    );

    view.unmount();
  });
});

describe('CodeBlock non-fenced and mermaid branches', () => {
  it('renders inline code without a header when the fence has no language', () => {
    const view = mountClient(<CodeBlock>{'x = 1'}</CodeBlock>);

    expect(view.container.querySelector('.code-block-header-bar')).toBeNull();
    expect(view.container.querySelector('code')?.textContent).toBe('x = 1');

    view.unmount();
  });

  it('delegates a mermaid fence to MermaidDiagram instead of the header/body layout', () => {
    const source = 'graph TD; A-->B;';
    const view = mountClient(<CodeBlock className="language-mermaid">{source}</CodeBlock>);

    expect(view.container.querySelector('.code-block-header-bar')).toBeNull();
    expect(view.container.textContent).toBe(source);

    view.unmount();
  });
});

describe('CodeBlock language token', () => {
  it('keeps a hyphenated language token whole in the header', () => {
    const view = mountClient(<CodeBlock className="language-shell-session">$ ls</CodeBlock>);
    expect(view.container.querySelector('.code-block-lang-label')?.textContent).toBe(
      'shell-session',
    );
    view.unmount();
  });
});

describe('CodeBlock with a sheet', () => {
  const SHEET = 'Item,Count\nPencil,12\n"Note, large",3\n';

  it('draws a CSV block as a table, never as comma text', () => {
    const { container, unmount } = mountClient(
      <CodeBlock className="language-csv">{SHEET}</CodeBlock>,
    );
    const cells = (selector: string) =>
      Array.from(container.querySelectorAll(selector), (cell) => cell.textContent);
    expect(cells('thead th')).toEqual(['Item', 'Count']);
    expect(cells('tbody td')).toEqual(['Pencil', '12', 'Note, large', '3']);
    expect(container.querySelector('pre')).toBeNull();
    unmount();
  });

  it('opens beside the chat only where the surface has a panel for it', () => {
    const open = vi.fn();
    const { container, unmount } = mountClient(
      <CodeBlockEditorContext.Provider value={open}>
        <CodeBlock className="language-csv">{SHEET}</CodeBlock>
      </CodeBlockEditorContext.Provider>,
    );
    const button = container.querySelector<HTMLButtonElement>(
      '[aria-label="Open this table beside the chat"]',
    );
    act(() => button!.click());
    expect(open).toHaveBeenCalledWith(SHEET.trimEnd());
    unmount();

    const without = mountClient(<CodeBlock className="language-csv">{SHEET}</CodeBlock>);
    expect(
      without.container.querySelector('[aria-label="Open this table beside the chat"]'),
    ).toBeNull();
    without.unmount();
  });

  it('keeps text that is no table as code', () => {
    const { container, unmount } = mountClient(
      <CodeBlock className="language-csv">{'only one line'}</CodeBlock>,
    );
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('pre')).not.toBeNull();
    unmount();
  });
});
