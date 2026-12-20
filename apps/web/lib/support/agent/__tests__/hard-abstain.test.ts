import { SITE_URL } from '@/lib/seo/site';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';
import { authoritativeCitations } from '../policy/authoritative-links';
import { classifyHardAbstain, SUPPORT_ABSTAIN_CATEGORIES } from '../policy/hard-abstain';
import type { HardAbstainCategory } from '../types';

interface Case {
  category: HardAbstainCategory;
  question: string;
  reason: string;
  expectedPaths: string[];
}

const CASES: Case[] = [
  {
    category: 'billing',
    question: `why was I charged twice on my last invoice for the ${BILLING_PLAN_PRICING.premium.label} plan`,
    reason: 'hard_abstain_billing',
    expectedPaths: ['/pricing', '/settings/billing', '/refund-policy'],
  },
  {
    category: 'data_deletion',
    question: 'how long do you keep my conversations after I delete my account',
    reason: 'hard_abstain_data_deletion',
    expectedPaths: ['/privacy', '/settings/privacy'],
  },
  {
    category: 'security',
    question: 'are my provider keys encrypted and have you had a breach',
    reason: 'hard_abstain_security',
    expectedPaths: ['/security', '/trust'],
  },
  {
    category: 'legal',
    question: 'do the terms of service let me resell access to my team',
    reason: 'hard_abstain_legal',
    expectedPaths: ['/terms', '/dpa', '/legal'],
  },
];

describe('hard-abstain categories', () => {
  it('covers every category', () => {
    expect(new Set(CASES.map((item) => item.category))).toEqual(
      new Set(SUPPORT_ABSTAIN_CATEGORIES),
    );
  });

  it.each(CASES.map((item) => [item.category, item] as const))(
    'classifies a %s question and names its authoritative pages',
    (_category, { category, question, expectedPaths }) => {
      expect(classifyHardAbstain(question)).toBe(category);
      expect(authoritativeCitations(category).map((link) => link.url)).toEqual(
        expectedPaths.map((path) => `${SITE_URL}${path}`),
      );
    },
  );

  it('classifies obvious phrasings but is honest about being pattern-based', () => {
    expect(classifyHardAbstain('can I get a refund')).toBe('billing');
    expect(classifyHardAbstain('delete my data please')).toBe('data_deletion');
    expect(classifyHardAbstain('are you SOC 2 compliant')).toBe('security');
    expect(classifyHardAbstain('what does the DPA cover')).toBe('legal');
    expect(classifyHardAbstain('how do I switch models mid conversation')).toBeNull();
  });
});
