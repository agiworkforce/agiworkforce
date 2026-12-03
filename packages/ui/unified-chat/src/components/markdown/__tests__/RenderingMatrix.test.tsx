import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../MermaidDiagram', () => ({
  MermaidDiagram: ({ source }: { source: string }) => <pre>{source}</pre>,
}));

vi.mock('../HighlightedCode', () => ({
  HighlightedCode: ({ code, language }: { code: string; language: string }) => (
    <code data-testid="highlighted" data-language={language}>
      {code}
    </code>
  ),
}));

const { MarkdownContent } = await import('../MarkdownContent');

beforeEach(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

function renderMarkdown(content: string) {
  return render(<MarkdownContent content={content} />).container;
}

describe('lists', () => {
  it('nests an unordered list inside its parent item rather than beside it', () => {
    const container = renderMarkdown('- outer\n  - inner\n    - deepest\n- sibling');

    const outer = container.querySelector('ul');
    expect(outer?.children).toHaveLength(2);
    const nested = outer?.querySelector('li > ul');
    expect(nested).not.toBeNull();
    expect(nested?.querySelector('li > ul > li')?.textContent).toContain('deepest');
  });

  it('nests an ordered list inside an unordered one and keeps both markers', () => {
    const container = renderMarkdown('- outer\n  1. first\n  2. second');

    const nested = container.querySelector('ul > li > ol');
    expect(nested?.className).toContain('list-decimal');
    expect(container.querySelector('ul')?.className).toContain('list-disc');
    expect(nested?.querySelectorAll('li')).toHaveLength(2);
  });

  it('starts an ordered list at the number the author wrote, not at one', () => {
    const container = renderMarkdown('5. five\n6. six');

    const list = container.querySelector('ol');
    expect(list?.getAttribute('start')).toBe('5');
    expect(list?.querySelectorAll('li')).toHaveLength(2);
  });

  it('numbers a plain ordered list from one with no start attribute', () => {
    expect(renderMarkdown('1. one\n2. two').querySelector('ol')?.getAttribute('start')).toBeNull();
  });

  it('restarts numbering for a nested ordered list', () => {
    const container = renderMarkdown('1. one\n   1. inner one\n   2. inner two\n2. two');

    const nested = container.querySelector('ol > li > ol');
    expect(nested?.getAttribute('start')).toBeNull();
    expect(nested?.querySelectorAll('li')).toHaveLength(2);
  });
});

describe('blockquote', () => {
  it('renders a quote with its own boundary and drops the trailing margin', () => {
    const container = renderMarkdown('> a quoted line\n>\n> and a second paragraph');

    const quote = container.querySelector('blockquote');
    expect(quote?.className).toContain('border-s-2');
    expect(quote?.querySelectorAll('p')).toHaveLength(2);
  });

  it('nests a quote inside a quote', () => {
    const container = renderMarkdown('> outer\n>\n> > inner');

    expect(container.querySelector('blockquote > blockquote')?.textContent).toContain('inner');
  });

  it('keeps a list inside a quote a list', () => {
    const container = renderMarkdown('> - one\n> - two');

    expect(container.querySelectorAll('blockquote ul > li')).toHaveLength(2);
  });
});

describe('long content', () => {
  const LONG_URL = `https://example.com/${'segment-'.repeat(30)}end`;

  it('lets a long url break inside the word rather than overflow the bubble', () => {
    renderMarkdown(`See ${LONG_URL} for the detail.`);

    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe(LONG_URL);
    expect(link.className).toContain('wrap-anywhere');
  });

  it('breaks a paragraph with no whitespace at all', () => {
    const container = renderMarkdown('x'.repeat(4000));

    const paragraph = container.querySelector('p');
    expect(paragraph?.className).toContain('wrap-anywhere');
    expect(paragraph?.textContent).toHaveLength(4000);
  });

  it('breaks a long unbroken token inside a list item', () => {
    const token = 'y'.repeat(600);
    const container = renderMarkdown(`- ${token}`);

    expect(container.querySelector('li')?.className).toContain('wrap-anywhere');
  });

  it('keeps table cell words whole and lets the table scroll instead', () => {
    const container = renderMarkdown('| RAM | Storage |\n| --- | --- |\n| 16 GB | 512 GB SSD |');

    for (const cell of Array.from(container.querySelectorAll('th, td'))) {
      expect(cell.className).not.toContain('wrap-anywhere');
      expect(cell.className).not.toContain('break-all');
      expect(cell.className).toContain('break-words');
      expect(cell.className).toContain('min-w-18');
    }
    expect(screen.getByRole('region', { name: 'Table' }).className).toContain('overflow-x-auto');
  });

  it('keeps an extremely long code line scrollable instead of wrapping it', () => {
    const container = renderMarkdown(`\`\`\`python\nprint("${'z'.repeat(2000)}")\n\`\`\``);

    const pre = container.querySelector('.code-block-body pre');
    expect(pre?.getAttribute('tabindex')).toBe('0');
    expect(pre?.className ?? '').not.toContain('break-words');
  });
});

describe('tables', () => {
  const TABLE = [
    '| Region | Q1 | Q2 | Q3 | Q4 |',
    '| --- | --- | --- | --- | --- |',
    '| North | 1 | 2 | 3 | 4 |',
    '| South | 5 | 6 | 7 | 8 |',
  ].join('\n');

  it('puts a wide table in a scroll region a keyboard can reach', () => {
    renderMarkdown(TABLE);

    const region = screen.getByRole('region', { name: 'Table' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.className).toContain('overflow-x-auto');
    expect(region.className).toContain('max-w-full');
  });

  it('keeps the table itself at the width of its container, so a narrow one does not stretch', () => {
    const container = renderMarkdown(TABLE);
    expect(container.querySelector('table')?.className).toContain('w-full');
  });

  it('renders the header row as header cells and the body rows as data cells', () => {
    renderMarkdown(TABLE);

    expect(screen.getAllByRole('columnheader')).toHaveLength(5);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getAllByRole('cell')).toHaveLength(10);
  });

  it('aligns cells to the top so a wrapped cell does not float its neighbours', () => {
    const container = renderMarkdown(TABLE);
    expect(container.querySelector('td')?.className).toContain('align-top');
    expect(container.querySelector('th')?.className).toContain('align-top');
  });

  it('keeps every word whole, so a narrow screen scrolls the table rather than splitting words', () => {
    const container = renderMarkdown(TABLE);

    for (const cell of container.querySelectorAll('th, td')) {
      const classes = cell.className.split(/\s+/);
      expect(classes).toContain('break-words');
      expect(classes).toContain('min-w-18');
      expect(classes).not.toContain('wrap-anywhere');
    }
  });

  it('keeps a figure whole, so a minus sign never wraps away from its digits', () => {
    const figures = [
      '-$2,954.48',
      '\u2212$2,954.48',
      '($2,281.10)',
      '-4.26%',
      '+12.5%',
      '$420,000',
      '3.9 h',
    ];
    const container = renderMarkdown(
      [
        `| Year | Cash flow | Note |`,
        '| --- | --- | --- |',
        ...figures.map(
          (figure) => `| 1 | ${figure} | Cash flow after debt service and the reserve |`,
        ),
      ].join('\n'),
    );

    const rows = Array.from(container.querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(figures.length);
    rows.forEach((row, index) => {
      const [year, figure, note] = Array.from(row.querySelectorAll('td'), (cell) => cell.className);
      expect(figure, figures[index]).toContain('whitespace-nowrap');
      expect(figure).toContain('break-words');
      expect(figure).toContain('min-w-18');
      expect(year).toContain('whitespace-nowrap');
      expect(note).not.toContain('whitespace-nowrap');
    });
    expect(container.querySelector('[data-markdown-table-scroll]')?.className).toContain(
      'overflow-x-auto',
    );
  });

  it('still wraps a cell that holds words or a number inside a sentence', () => {
    const container = renderMarkdown(
      '| Item | Detail |\n| --- | --- |\n| Rent | 3 months in advance, then -$2,954.48 monthly |\n| Total | n/a |',
    );

    const [word, sentence, label, text] = Array.from(container.querySelectorAll('td'), (cell) =>
      cell.className.split(/\s+/),
    );
    for (const classes of [word, sentence, label, text]) {
      expect(classes).not.toContain('whitespace-nowrap');
    }
  });

  it('lets only a token too long to keep whole break anywhere, above a readable floor', () => {
    const longToken = 'a'.repeat(25);
    const longestWord = 'b'.repeat(24);
    const container = renderMarkdown(
      `| Key | Value |\n| --- | --- |\n| ${longestWord} | see ${longToken} here |`,
    );

    const [word, token] = Array.from(container.querySelectorAll('td'), (cell) =>
      cell.className.split(/\s+/),
    );
    expect(word).toContain('break-words');
    expect(word).not.toContain('wrap-anywhere');
    expect(token).toContain('wrap-anywhere');
    expect(token).toContain('min-w-36');
    expect(token).not.toContain('break-words');
  });

  it('makes a link and inline code inside a cell follow the rule of the cell', () => {
    const container = renderMarkdown(
      '| Name | Where |\n| --- | --- |\n| [Read the guide](https://example.com) | `store.ts` |',
    );

    const [link, code] = Array.from(container.querySelectorAll('td'));
    expect(link?.querySelector('a')?.className).toContain('wrap-anywhere');
    expect(link?.className).toContain('[&_a]:[overflow-wrap:inherit]');
    expect(link?.className.split(/\s+/)).toContain('break-words');
    expect(code?.querySelector('code')).not.toBeNull();
    expect(code?.className).toContain('[&_code]:[overflow-wrap:inherit]');
  });
});

describe('math', () => {
  it('renders inline math inline, inside the sentence that carries it', () => {
    const container = renderMarkdown('The identity $E = mc^2$ still holds.');

    const paragraph = container.querySelector('p');
    expect(paragraph?.querySelector('.katex')).not.toBeNull();
    expect(paragraph?.querySelector('.katex-display')).toBeNull();
    expect(paragraph?.textContent).toContain('still holds');
  });

  it('renders a fenced block as display math', () => {
    const container = renderMarkdown('Before\n\n$$\n\\int_0^1 x^2 dx\n$$\n\nAfter');

    expect(container.querySelector('.katex-display')).not.toBeNull();
  });

  it('renders one-line block math as display math, not as inline math', () => {
    const container = renderMarkdown('Before\n\n$$\\int_0^1 x^2 dx$$\n\nAfter');

    expect(container.querySelector('.katex-display')).not.toBeNull();
    expect(container.textContent).toContain('Before');
    expect(container.textContent).toContain('After');
  });

  it('renders bracket-delimited block math as display math', () => {
    const container = renderMarkdown('Given \\[ a^2 + b^2 = c^2 \\] we are done.');

    expect(container.querySelector('.katex-display')).not.toBeNull();
  });

  it('carries the source expression for assistive technology', () => {
    const container = renderMarkdown('The identity $E = mc^2$ still holds.');

    expect(container.querySelector('annotation')?.textContent).toBe('E = mc^2');
  });

  it('leaves a price alone rather than reading it as math', () => {
    const container = renderMarkdown('It costs $2,499 and ships in $3,000 cases.');

    expect(container.querySelector('.katex')).toBeNull();
    expect(container.textContent).toContain('$2,499');
  });
});

describe('code blocks', () => {
  const LANGUAGES: ReadonlyArray<readonly [string, string]> = [
    ['python', 'Python'],
    ['typescript', 'TypeScript'],
    ['tsx', 'TSX'],
    ['rust', 'Rust'],
    ['go', 'Go'],
    ['java', 'Java'],
    ['csharp', 'C#'],
    ['sql', 'SQL'],
    ['bash', 'Bash'],
    ['json', 'JSON'],
    ['yaml', 'YAML'],
    ['html', 'HTML'],
    ['css', 'CSS'],
    ['ruby', 'Ruby'],
    ['swift', 'Swift'],
    ['kotlin', 'Kotlin'],
    ['php', 'PHP'],
    ['diff', 'Diff'],
  ];

  it.each(LANGUAGES)(
    'labels a %s block %s and hands the language to the highlighter',
    (language, label) => {
      const container = renderMarkdown(`\`\`\`${language}\nline one\n\`\`\``);

      expect(container.querySelector('.code-block-lang-label')?.textContent).toBe(label);
      expect(screen.getByTestId('highlighted').getAttribute('data-language')).toBe(language);
    },
  );

  it('renders a one-line fence with no language as a code block, like a multi-line one', () => {
    const container = renderMarkdown('```\nline one\n```');

    expect(container.querySelector('.code-block-container')).not.toBeNull();
    expect(container.querySelector('.code-block-lang-label')?.textContent).toBe('Plain text');
    expect(container.querySelector('p code')).toBeNull();
    expect(container.textContent).toContain('line one');
  });

  it('keeps an inline span inline rather than opening a block', () => {
    const container = renderMarkdown('Call `useMenuKeyboard` before shipping.');
    const inline = container.querySelector('p code');

    expect(container.querySelector('.code-block-container')).toBeNull();
    expect(inline?.textContent).toBe('useMenuKeyboard');
    expect(inline?.className).toContain('bg-[var(--chat-surface-hover)]');
    expect(inline?.className).toContain('text-[var(--chat-text-primary)]');
  });

  it('names the code block for a screen reader that lands on the scroll region', () => {
    const container = renderMarkdown('```rust\nfn main() {}\n```');

    expect(container.querySelector('.code-block-body pre')?.getAttribute('aria-label')).toBe(
      'Rust code block',
    );
  });
});
