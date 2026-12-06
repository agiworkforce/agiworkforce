import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'features/code/CloudCodePage.module.css'), 'utf8');

function ruleBody(selectorPattern: RegExp): string {
  const match = selectorPattern.exec(css);
  if (!match) throw new Error(`no rule matches ${selectorPattern}`);
  const open = css.indexOf('{', match.index);
  return css.slice(open + 1, css.indexOf('}', open));
}

const WINDOW_CONTROLS = String.raw`:global\(html\[data-desktop-host\^='electron-darwin'\]\[data-host-navigation\]\)`;

describe('Code rail header layout', () => {
  it('keeps the title on one line however narrow the rail row is', () => {
    const body = ruleBody(/^\.railTitle \{/m);

    expect(body).toContain('white-space: nowrap');
    expect(body).toContain('text-overflow: ellipsis');
  });

  it('keeps the first row an empty strip beside the window controls and moves the title below it', () => {
    const row = ruleBody(new RegExp(`${WINDOW_CONTROLS}\\s+\\.railTop\\[[^\\]]+\\] \\{`));
    const title = ruleBody(new RegExp(`${WINDOW_CONTROLS}[^{]*\\.railTitle \\{`));

    expect(row).toContain('display: grid');
    expect(row).toContain('var(--agi-window-title-strip)');
    expect(title).toContain('grid-row: 2');
  });

  // Regression for desktop VQ-5: the switch was two unlabelled icons squeezed into
  // the strip beside the history controls, where a labelled one cannot fit.
  it('draws the labelled Home and Code switch as a full-width group, never inside the strip', () => {
    const group = ruleBody(/^\.surfaceSwitch \{/m);
    const segment = ruleBody(/^\.surfaceSegment \{/m);

    expect(group).toContain('grid-template-columns: 1fr 1fr');
    expect(segment).toContain('font-size: 14px');
    expect(css).not.toMatch(/\.segmented\b/);
    expect(css).not.toMatch(/\.railTopActions\b/);
  });
});
