import { cleanup, render, waitFor, within } from '@testing-library/react';
import mermaid from 'mermaid';
import { afterEach, describe, expect, it } from 'vitest';
import { MarkdownContent } from '../MarkdownContent';
import { clearMermaidSvgCache } from '../MermaidDiagram';

const PULL_REQUEST_FLOWCHART = [
  'flowchart TD',
  '  A([Pull request opened]) --> B[Automated CI checks]',
  '  B --> C{Checks passed?}',
  '  C -- No --> D[Developer fixes issues]',
  '  D --> B',
  '  C -- Yes --> E[Code review]',
  '  E --> F{Changes requested?}',
  '  F -- Yes --> D',
  '  F -- No --> G{Required approvals received?}',
  '  G -- No --> E',
  '  G -- Yes --> H{Merge conflicts?}',
  '  H -- Yes --> I[Resolve conflicts]',
  '  I --> B',
  '  H -- No --> L([Pull request merged])',
].join('\n');

const BROKEN_FLOWCHART =
  'flowchart TD\n  A[Pull request opened --> B{Checks passed?\n  B -- Yes -->';

const svgPrototype = window.SVGElement.prototype as unknown as {
  getBBox?: () => DOMRect;
  getComputedTextLength?: () => number;
};
svgPrototype.getBBox ??= () => ({ x: 0, y: 0, width: 120, height: 24 }) as DOMRect;
svgPrototype.getComputedTextLength ??= () => 120;

afterEach(() => {
  cleanup();
  clearMermaidSvgCache();
});

describe('the pull request flowchart through the real mermaid parser', () => {
  it('parses the flowchart a model is asked to emit', async () => {
    await expect(mermaid.parse(PULL_REQUEST_FLOWCHART)).resolves.toBeTruthy();
  });

  it('rejects the broken source', async () => {
    await expect(mermaid.parse(BROKEN_FLOWCHART)).rejects.toThrow();
  });

  it('draws a finished mermaid fence as a diagram with expand and source controls', async () => {
    const { container } = render(
      <MarkdownContent
        content={`Here is the flow:\n\n\`\`\`mermaid\n${PULL_REQUEST_FLOWCHART}\n\`\`\``}
      />,
    );
    const figure = await waitFor(() => {
      const node = container.querySelector<HTMLElement>('figure[data-mermaid]');
      expect(node).toBeTruthy();
      return node!;
    });
    await waitFor(() => expect(figure.dataset['mermaid']).toBe('ready'), { timeout: 10_000 });
    expect(figure.className).toContain('mermaid-block');
    const svg = figure.querySelector('.mermaid-diagram svg');
    expect(svg?.textContent).toContain('Pull request merged');
    expect(svg?.querySelector('style')).toBeNull();
    expect(within(figure).getByRole('button', { name: 'Expand diagram' })).toBeTruthy();
    expect(within(figure).getByRole('button', { name: 'Show source' })).toBeTruthy();
    expect(container.querySelector('[data-code-block], .code-block-header')).toBeNull();
  });

  it('falls back to the source with a one-line notice when the diagram does not parse', async () => {
    const { container } = render(
      <MarkdownContent content={`\`\`\`mermaid\n${BROKEN_FLOWCHART}\n\`\`\``} />,
    );
    const figure = await waitFor(
      () => {
        const node = container.querySelector<HTMLElement>('figure[data-mermaid="failed"]');
        expect(node).toBeTruthy();
        return node!;
      },
      { timeout: 10_000 },
    );
    expect(within(figure).getByRole('status').textContent).toMatch(/could not be drawn/);
    expect(figure.querySelector('pre.mermaid-source')?.textContent).toBe(BROKEN_FLOWCHART);
    expect(within(figure).getByRole('button', { name: 'Copy diagram source' })).toBeTruthy();
  });
});
