import { describe, expect, it } from 'vitest';

import { SUBSCRIPTION_GUIDE } from '@/lib/blog-posts';

import {
  COMPARISONS,
  COMPARISON_CRITERIA,
  OFFICIAL_PLAN_LIMITS,
  OUR_PRODUCT,
} from '../comparisons';
import { reviewedYear } from '../reviewed-label';

describe('comparison pages', () => {
  it('answers every question for every product', () => {
    for (const product of [OUR_PRODUCT, ...COMPARISONS.map((entry) => entry.product)]) {
      for (const criterion of COMPARISON_CRITERIA) {
        expect(product.facts[criterion.id], `${product.name}, ${criterion.id}`).toMatch(/\S/);
      }
    }
  });

  it("cites each product's own site and never a third party", () => {
    const owners: Record<string, RegExp> = {
      chatgpt: /^https:\/\/(?:(?:learn\.)?chatgpt|help\.openai)\.com\//,
      claude: /^https:\/\/(?:support\.)?claude\.com\//,
      gemini:
        /^https:\/\/(?:gemini\.google|(?:one|workspace|support)\.google\.com|github\.com\/google-gemini)\//,
      typingmind: /^https:\/\/(?:www|docs)\.typingmind\.com\//,
      'open-webui': /^https:\/\/(?:docs\.)?openwebui\.com\//,
    };
    for (const comparison of COMPARISONS) {
      expect(comparison.product.sources.length).toBeGreaterThan(0);
      for (const source of comparison.product.sources) {
        expect(source.href, comparison.slug).toMatch(owners[comparison.slug]!);
      }
    }
  });

  it('takes a plan limit from the maker who sets it', () => {
    const owners: Record<string, string> = {
      ChatGPT: 'help.openai.com',
      Claude: 'claude.com',
      Gemini: 'support.google.com',
    };
    expect(
      Object.fromEntries(
        OFFICIAL_PLAN_LIMITS.map((plan) => [plan.product, new URL(plan.source.href).hostname]),
      ),
    ).toEqual(owners);
  });

  it('gives both sides reasons and claims no win nobody measured', () => {
    for (const comparison of COMPARISONS) {
      expect(comparison.pickThem.length).toBeGreaterThanOrEqual(3);
      expect(comparison.pickUs.length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(comparison)).not.toMatch(/\bbetter than\b|\bthe best\b|\bsuperior\b/i);
    }
  });

  it('names in a title only the year its facts were read', () => {
    const dated = [
      ...COMPARISONS.map((entry) => ({ title: entry.title, read: entry.reviewed })),
      { title: SUBSCRIPTION_GUIDE.title, read: SUBSCRIPTION_GUIDE.updated },
    ];
    for (const { title, read } of dated) {
      expect(title.match(/\b20\d{2}\b/gu), title).toEqual([String(reviewedYear(read))]);
    }
  });

  it('does not repeat an answer, a reason or a question across pages', () => {
    const lines = COMPARISONS.flatMap((entry) => [
      entry.answer,
      entry.description,
      ...entry.questions.map((question) => question.question),
      ...entry.questions.map((question) => question.answer),
    ]);
    expect(new Set(lines).size).toBe(lines.length);
  });
});
