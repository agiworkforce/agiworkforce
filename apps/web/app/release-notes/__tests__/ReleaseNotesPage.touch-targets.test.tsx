import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));

import { ReleaseNotesPage } from '../ReleaseNotesPage';

const STYLESHEET = readFileSync(
  resolve(__dirname, '../../../features/site/company/release-notes.module.css'),
  'utf8',
);
const LINK_RULE = /^\.headline a(::before)?,\s*\.policyList a(::before)?$/u;

/** The declarations the stylesheet gives the two lists' links under a coarse pointer. */
function coarsePointerRules(): Record<string, Record<string, string>> {
  const sheet = document.createElement('style');
  sheet.textContent = STYLESHEET;
  document.head.append(sheet);
  const found: Record<string, Record<string, string>> = {};
  for (const rule of Array.from(sheet.sheet?.cssRules ?? [])) {
    if (!(rule instanceof CSSMediaRule) || !/\(pointer:\s*coarse\)/.test(rule.media.mediaText)) {
      continue;
    }
    for (const inner of Array.from(rule.cssRules)) {
      if (!(inner instanceof CSSStyleRule)) continue;
      const match = LINK_RULE.exec(inner.selectorText);
      if (!match) continue;
      found[match[1] ? 'before' : 'link'] = Object.fromEntries(
        Array.from(inner.style).map((name) => [name, inner.style.getPropertyValue(name)]),
      );
    }
  }
  sheet.remove();
  return found;
}

describe('/release-notes on a touch screen', () => {
  it('widens the tap area of every release and policy change link to 44px without growing the link', () => {
    expect(coarsePointerRules()).toEqual({
      link: { position: 'relative' },
      before: { content: '""', position: 'absolute', inset: '-11px 0' },
    });
  });

  it('gives that area to each release headline and each policy change, and to no link inside a sentence', () => {
    render(<ReleaseNotesPage titleId="changelog-title" />);

    const releases = within(
      screen.getByRole('region', { name: 'Releases, newest first.' }),
    ).getAllByRole('link');
    const policies = screen
      .getAllByRole('link', { hidden: true })
      .filter((link) => link.closest('details li') && !releases.includes(link));
    expect(releases.length).toBeGreaterThan(0);
    expect(policies.length).toBeGreaterThan(0);
    for (const link of releases) {
      expect(link.parentElement?.className, link.textContent ?? '').toContain('headline');
    }
    for (const link of policies) {
      expect(link.closest('ul')?.className, link.textContent ?? '').toContain('policyList');
    }
    for (const name of [
      'Subscribe with the Atom feed',
      'section 05 of our data processing addendum',
    ]) {
      const link = screen.getByRole('link', { name });
      expect(link.closest('h4, [class*="policyList"]'), name).toBeNull();
    }
  });
});
