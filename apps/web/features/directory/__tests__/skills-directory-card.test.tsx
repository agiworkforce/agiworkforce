// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ManagedSkillSummary } from '@agiworkforce/cloud-contracts';
import { DirectoryGrid } from '@agiworkforce/ui';

import { toSkillEntry } from '../services/skills-directory';

const MODEL_FACING =
  'When the user wants to plan, design, or implement an A/B test or experiment, or build a growth experimentation program. Use when they mention variants.';

function skill(overrides: Partial<ManagedSkillSummary>): ManagedSkillSummary {
  return {
    name: 'ab-testing',
    description: MODEL_FACING,
    source: 'bundled',
    lifecycle: 'included',
    downloadable: false,
    ...overrides,
  };
}

function renderCards(skills: readonly ManagedSkillSummary[]) {
  return render(
    <DirectoryGrid
      section="skills"
      entries={skills.map((entry) => toSkillEntry(entry, new Set()))}
      onOpen={vi.fn()}
    />,
  );
}

afterEach(cleanup);

describe('skill cards in the directory', () => {
  it('read as a title and a one-line summary for a person, not the slash name and the model instruction', () => {
    renderCards([skill({ title: 'A/B testing' })]);

    const title = screen.getByRole('button', { name: 'A/B testing' });
    expect(title.textContent).toBe('A/B testing');
    expect(title.className).not.toContain('font-mono');
    expect(
      screen.getByText(
        'Helps you plan, design, or implement an A/B test or experiment, or build a growth experimentation program.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('/ab-testing')).toBeNull();
    expect(document.body.textContent).not.toContain('When the user wants');
  });

  it('read a title from the slug when the skill has none, with a letter tile and no slash name', () => {
    renderCards([skill({ name: 'customer-escalation' })]);

    const title = screen.getByRole('button', { name: 'Customer escalation' });
    expect(title.className).not.toContain('font-mono');
    expect(screen.queryByText('/customer-escalation')).toBeNull();
    expect(screen.getByText('C')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('When the user wants');
  });

  it('read the title after a double hyphen, with the acronym kept', () => {
    renderCards([skill({ name: 'triage-nda', title: '/triage-nda -- NDA Pre-Screening' })]);

    expect(screen.getByRole('button', { name: 'NDA Pre-Screening' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('/triage-nda');
  });
});
