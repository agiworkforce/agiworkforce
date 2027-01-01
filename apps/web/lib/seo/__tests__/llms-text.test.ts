import { describe, expect, it } from 'vitest';

import { OUR_PRODUCT } from '@/lib/comparisons/comparisons';

import { siteLlmsText } from '../llms-text';

describe('the page list for answer engines', () => {
  const text = siteLlmsText();

  it('says why, when it fits and when it does not, from the facts the comparison pages show', () => {
    for (const heading of [
      '## Why people use it',
      '## When it fits',
      '## When another app fits better',
    ]) {
      expect(text).toContain(heading);
    }
    for (const fact of Object.entries(OUR_PRODUCT.facts)) {
      if (fact[0] === 'team') continue;
      expect(text, fact[0]).toContain(fact[1]);
    }
    expect(text).toContain('not released yet');
  });

  it('claims no rank nobody measured', () => {
    expect(text).not.toMatch(/number one|#\s?1\b|\bbest\b|better than|leading/iu);
  });

  it('links a comparison with each of the three leaders', () => {
    for (const slug of ['chatgpt', 'claude', 'gemini']) {
      expect(text).toContain(`/compare/${slug})`);
    }
  });
});
