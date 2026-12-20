import { cleanup, render, waitFor } from '@testing-library/react';
import mermaid from 'mermaid';
import { afterEach, describe, expect, it } from 'vitest';
import { MERMAID_CONFIG } from '../mermaid-render';
import { clearMermaidSvgCache, MermaidDiagram } from '../MermaidDiagram';

/** The ticket flow of the benchmark prompt: a long hyphenated word, a decision and an escalation branch. */
const TICKET_FLOW = [
  'flowchart TD',
  '  A([Customer submits ticket]) --> B[Auto-acknowledgment sent to customer]',
  '  B --> C[Triage: categorize and set priority]',
  '  C --> D{Can tier 1 solve it?}',
  '  D -- Yes --> E[Send fix to customer]',
  '  D -- No --> F[Escalate to tier 2]',
  '  F --> G[Tier 2 investigates]',
  '  G --> E',
  '  E --> H([Ticket resolved])',
  '  class F,G escalation',
].join('\n');

/** A glyph advance close to a real sans-serif at 14px, so a word's width follows its length. */
const GLYPH_PX = 7.6;
const textLength = (element: Element) => (element.textContent ?? '').length * GLYPH_PX;

const svgPrototype = window.SVGElement.prototype as unknown as {
  getBBox: () => DOMRect;
  getComputedTextLength: () => number;
};
svgPrototype.getComputedTextLength = function (this: Element) {
  return textLength(this);
};
svgPrototype.getBBox = function (this: Element) {
  const lines = this.querySelectorAll('.text-outer-tspan').length || 1;
  return { x: 0, y: 0, width: textLength(this), height: 16 * lines } as DOMRect;
};

const drawnLines = (root: ParentNode) =>
  [...root.querySelectorAll('.text-outer-tspan')].map((line) => line.textContent ?? '');

const SOURCE_WORDS = new Set(TICKET_FLOW.split(/[\s[\](){}|]+/));
/** Words on the drawing that the source never wrote: the pieces of a word cut in two. */
const wordsNotInSource = (lines: string[]) =>
  lines.flatMap((line) => line.split(' ')).filter((word) => word && !SOURCE_WORDS.has(word));

afterEach(() => {
  cleanup();
  clearMermaidSvgCache();
});

describe('the support ticket flowchart', () => {
  it('measures as the benchmark does: mermaid at its shared width cuts the long word', async () => {
    mermaid.initialize(MERMAID_CONFIG);
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const { svg } = await mermaid.render('control-ticket-flow', TICKET_FLOW, host);
      const lines = drawnLines(new DOMParser().parseFromString(svg, 'image/svg+xml'));

      expect(wordsNotInSource(lines)).not.toEqual([]);
    } finally {
      host.remove();
    }
  });

  it('never cuts a word inside a label: the long hyphenated word is drawn whole', async () => {
    const { container } = render(<MermaidDiagram source={TICKET_FLOW} />);
    await waitFor(() => expect(container.querySelector('[data-mermaid="ready"]')).toBeTruthy(), {
      timeout: 10_000,
    });

    const lines = drawnLines(container);
    expect(lines.some((line) => line.split(' ').includes('Auto-acknowledgment'))).toBe(true);
    expect(wordsNotInSource(lines)).toEqual([]);
  });

  it('reads the decision as a decision and the escalation branch as its own tone', async () => {
    const { container } = render(<MermaidDiagram source={TICKET_FLOW} />);
    await waitFor(() => expect(container.querySelector('[data-mermaid="ready"]')).toBeTruthy(), {
      timeout: 10_000,
    });

    const text = (el: Element) => el.textContent ?? '';
    const decisions = [...container.querySelectorAll('g.node.node-decision')];
    expect(decisions.map(text)).toEqual(['Can tier 1 solve it?']);
    const escalated = [...container.querySelectorAll('g.node.tone-caution')];
    expect(escalated.map(text)).toEqual(['Escalate to tier 2', 'Tier 2 investigates']);
    expect(container.querySelectorAll('g.edgePaths path.tone-caution')).toHaveLength(1);
    expect(container.querySelector('style')).toBeNull();
    expect(container.querySelector('svg [style]')).toBeNull();
  });
});
