import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import { MERMAID_LABEL_FONT_SIZE } from '../mermaid-render';

const CHAT_CSS = readFileSync(
  createRequire(import.meta.url).resolve('@agiworkforce/design-tokens/chat.css'),
  'utf8',
);

function declarations(selector: string): string {
  const open = CHAT_CSS.indexOf(`${selector} {`);
  expect(open, `${selector} rule`).toBeGreaterThanOrEqual(0);
  return CHAT_CSS.slice(open, CHAT_CSS.indexOf('}', open));
}

describe('how an inline diagram fits its column', () => {
  const labelPx = Number.parseFloat(MERMAID_LABEL_FONT_SIZE);

  it('shrinks to the column by default for every diagram kind', () => {
    const rule = declarations('.mermaid-diagram svg');
    expect(rule).toMatch(/max-width:\s*100%/);
    expect(rule).not.toMatch(/min-width/);
  });

  it('stops shrinking when labels would drop below 12px and scrolls sideways instead', () => {
    const rule = declarations(".mermaid-diagram[data-interactive='true'] svg");
    const floor =
      /min-width:\s*calc\(var\(--mermaid-natural-width, 0px\) \* ([\d.]+) \/ ([\d.]+)\)/.exec(rule);
    expect(floor).toBeTruthy();
    const smallestLabelPx = (labelPx * Number(floor?.[1])) / Number(floor?.[2]);
    expect(smallestLabelPx).toBe(12);
  });

  it('draws the expanded diagram at its natural size', () => {
    const rule = declarations(".mermaid-diagram[data-size='natural'] svg");
    expect(rule).toMatch(/max-width:\s*none/);
    expect(rule).toMatch(/min-width:\s*0/);
  });
});
