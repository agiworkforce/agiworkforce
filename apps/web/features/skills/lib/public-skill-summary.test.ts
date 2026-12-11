import { describe, expect, it } from 'vitest';

import { publicSkillSummary, skillCard } from './public-skill-summary';

describe('publicSkillSummary', () => {
  it('turns model routing text into one line a buyer can read', () => {
    expect(
      publicSkillSummary(
        "When the user wants to optimize content for AI search engines, get cited by LLMs, or appear in AI-generated answers. Also use when the user mentions 'AI SEO,' 'AEO,' 'GEO.'",
      ),
    ).toBe(
      'Helps you optimize content for AI search engines, get cited by LLMs, or appear in AI-generated answers.',
    );
    expect(
      publicSkillSummary(
        'When the user wants help with pricing decisions, packaging, or monetization strategy. Also use when the user mentions pricing tiers.',
      ),
    ).toBe('Helps you with pricing decisions, packaging, or monetization strategy.');
    expect(
      publicSkillSummary(
        'When the user needs marketing ideas, inspiration, or strategies for their SaaS. Also use when they ask for ideas.',
      ),
    ).toBe('For when you want marketing ideas, inspiration, or strategies for their SaaS.');
  });

  it('keeps a description that already reads as an outcome and drops its trigger tail', () => {
    expect(
      publicSkillSummary(
        'Build and leverage online communities to drive product growth and brand loyalty. Use when the user wants to grow a community.',
      ),
    ).toBe('Build and leverage online communities to drive product growth and brand loyalty.');
  });

  it('never starts with system-style routing text', () => {
    for (const description of [
      'When the user needs marketing ideas, inspiration, or strategies for their SaaS. Also use when they ask for ideas.',
      'When the user wants to plan a product launch, feature announcement, or release strategy.',
    ]) {
      expect(publicSkillSummary(description)).not.toMatch(/^when the user/i);
    }
  });
});

describe('skillCard', () => {
  const DESCRIPTION = 'When the user wants to run an A/B test. Use when they mention variants.';
  const card = (name: string, title?: string) =>
    skillCard({ name, title, description: DESCRIPTION });

  it('uses the title and a summary, and says it has a title', () => {
    expect(card('ab-testing', ' A/B testing ')).toEqual({
      title: 'A/B testing',
      summary: 'Helps you run an A/B test.',
      command: 'ab-testing',
      hasTitle: true,
    });
  });

  it('reads a title from the slug when the skill has none: hyphens to spaces, sentence case', () => {
    expect(card('customer-escalation').title).toBe('Customer escalation');
    expect(card('draft-response').title).toBe('Draft response');
    expect(card('ticket-triage').title).toBe('Ticket triage');
    expect(card('seo').title).toBe('Seo');
    expect(card('customer-escalation').hasTitle).toBe(false);
    expect(card('customer-escalation').command).toBe('customer-escalation');
    expect(card('customer-escalation').summary).toBe('Helps you run an A/B test.');
  });

  it('reads the title after a double hyphen, as the skill wrote it, and the command before it', () => {
    expect(
      card('review-contract', '/review-contract -- Contract Review Against Playbook'),
    ).toMatchObject({
      title: 'Contract Review Against Playbook',
      command: 'review-contract',
      hasTitle: true,
    });
    expect(card('triage-nda', '/triage-nda -- NDA Pre-Screening')).toMatchObject({
      title: 'NDA Pre-Screening',
      command: 'triage-nda',
    });
    expect(card('x', 'review-contract -- Contract review')).toMatchObject({
      title: 'Contract review',
      command: 'review-contract',
    });
  });

  it('treats a heading that is only a command as no title, and leaves an ordinary title alone', () => {
    expect(card('triage-nda', '/triage-nda')).toMatchObject({
      title: 'Triage nda',
      hasTitle: false,
    });
    expect(card('a', 'Plan -- do -- check').title).toBe('do -- check');
    expect(card('a', 'A/B Test Setup').title).toBe('A/B Test Setup');
  });
});
