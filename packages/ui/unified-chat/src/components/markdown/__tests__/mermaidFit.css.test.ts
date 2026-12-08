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

  it('limits the inline height of a diagram with controls to a screen, and scrolls inside it instead of growing', () => {
    expect(declarations('.mermaid-diagram')).toMatch(/overflow:\s*auto/);
    expect(declarations('.mermaid-diagram')).toMatch(
      /--mermaid-inline-max-height:\s*min\(70vh,\s*34rem\)/,
    );
    expect(declarations(".mermaid-diagram[data-size='fit'][data-interactive='true']")).toMatch(
      /max-height:\s*var\(--mermaid-inline-max-height\)/,
    );
  });

  it('draws the whole diagram inside the expanded window, with its proportions, and nothing else', () => {
    const rule = declarations(".mermaid-diagram[data-size='window'] svg");
    expect(rule).toMatch(/max-width:\s*100%/);
    expect(rule).toMatch(/max-height:\s*calc\(100dvh - 9rem\)/);
  });

  it('colours an escalation, an error and a resolution from the theme tokens', () => {
    for (const tone of ['caution', 'danger', 'success']) {
      const rule = declarations(`.mermaid-diagram svg .cluster.tone-${tone} rect`);
      expect(rule).toMatch(/fill:\s*var\(--mermaid-/);
      expect(rule).toMatch(/stroke:\s*var\(--mermaid-/);
    }
    expect(declarations('.mermaid-diagram')).toMatch(
      /--mermaid-caution-fill:\s*color-mix\(in srgb, var\(--chat-warning\)/,
    );
    expect(declarations('.mermaid-diagram')).toMatch(
      /--mermaid-danger-fill:\s*color-mix\(in srgb, var\(--chat-destructive\)/,
    );
  });

  it('colours a mind map by level from the theme tokens, in both themes', () => {
    const root = declarations('.mermaid-diagram');
    expect(root).toMatch(/--mermaid-root-fill:\s*color-mix\(in srgb, var\(--chat-text-primary\)/);
    expect(root).toMatch(
      /--mermaid-branch-fill:\s*color-mix\(in srgb, var\(--chat-accent-primary\)/,
    );
    expect(
      declarations('.mermaid-diagram svg .node.mindmap-node.level-branch path.node-bkg'),
    ).toMatch(/fill:\s*var\(--mermaid-branch-fill\)/);
    expect(
      declarations('.mermaid-diagram svg .node.mindmap-node.level-leaf path.node-bkg'),
    ).toMatch(/fill:\s*var\(--mermaid-end-fill\)/);
    expect(
      declarations('.mermaid-diagram svg .node.mindmap-node.section-root path.node-bkg'),
    ).toMatch(/fill:\s*var\(--mermaid-root-fill\)/);
  });

  describe('the width a diagram is drawn at in a column', () => {
    const floor =
      /min-width:\s*calc\(var\(--mermaid-natural-width, 0px\) \* ([\d.]+) \/ ([\d.]+)\)/.exec(
        declarations(".mermaid-diagram[data-interactive='true'] svg"),
      );
    const scale = Number(floor?.[1]) / Number(floor?.[2]);
    /** max-width: 100% bounds the natural width, then min-width lifts it to the label floor. */
    const drawnWidth = (natural: number, column: number) =>
      Math.max(Math.min(natural, column), natural * scale);

    it('fits the column whenever that keeps labels at or above the floor', () => {
      expect(drawnWidth(833, 736)).toBe(736);
      expect(drawnWidth(858, 736)).toBe(736);
      expect(drawnWidth(500, 736)).toBe(500);
    });

    it('scrolls sideways only when fitting would put labels below the floor', () => {
      const wide = drawnWidth(972, 736);
      expect(wide).toBeCloseTo(833.1, 0);
      expect(wide).toBeGreaterThan(736);
      expect((wide / 972) * labelPx).toBeGreaterThanOrEqual(12);
    });
  });
});
