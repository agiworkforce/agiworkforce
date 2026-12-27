import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SIDEBAR_WINDOW_MIN_WIDTH } from '@agiworkforce/ui';
import { SHELL_LIST_MIN_WIDTH } from '@shared/components/layout/app-shell-layout';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'features/code/CloudCodePage.module.css'), 'utf8');

function ruleBody(selectorPattern: RegExp): string {
  const match = selectorPattern.exec(css);
  if (!match) throw new Error(`no rule matches ${selectorPattern}`);
  const open = css.indexOf('{', match.index);
  return css.slice(open + 1, css.indexOf('}', open));
}

describe('Code rail layout', () => {
  it('is as wide as the chat list and leaves its width to the same setting', () => {
    expect(ruleBody(/^\.rail \{/m)).not.toMatch(/\bwidth:/);
    expect(ruleBody(/^\.railDocked \{/m)).not.toMatch(/\bwidth:/);
    const page = readFileSync(join(process.cwd(), 'features/code/CloudCodePage.tsx'), 'utf8');
    expect(page).toContain('const sidebarWidth = useUIStore((state) => state.sidebarWidth);');
    expect(page).toContain('style={{ width: sidebarWidth }}');
    expect(page).toContain('style={{ width: MOBILE_NAV_DRAWER_WIDTH }}');
  });

  it('keeps room beside the window buttons for fold, back, forward, Home and Code', () => {
    expect(ruleBody(/data-desktop-host\]\) \.railDocked \{/)).toContain(
      `min-width: ${SIDEBAR_WINDOW_MIN_WIDTH}px`,
    );
  });

  it('hides the docked list exactly where the shell opens it over the page', () => {
    const hidden = /@media ([^{]+)\{\s*\.railDocked \{\s*display: none;/.exec(css)?.[1]?.trim();
    expect(hidden).toBe(`(width < ${SHELL_LIST_MIN_WIDTH}px)`);
  });

  it('never squeezes the sign of a notice', () => {
    expect(ruleBody(/^\.notice > svg \{/m)).toContain('flex: none');
  });
});
