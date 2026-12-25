import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import PolicyHistoryPage from '@/app/legal/archive/[policy]/page';
import { Clause, ClauseTitle, PaperBody, Terms } from '../Paper';
import { policySectionId } from '../sections';

vi.mock('../../components/SitePage', () => ({
  SitePage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

describe('policySectionId', () => {
  it('derives s-<number> for a numbered title', () => {
    expect(policySectionId('07 · Your rights, and how to use them')).toBe('s-07');
  });

  it('slugifies a title without a number', () => {
    expect(policySectionId('The short version')).toBe('s-the-short-version');
  });
});

function contents() {
  return within(screen.getByRole('navigation', { name: 'Contents' }));
}

describe('PaperBody', () => {
  it('links numbered titles and explicit sections to their addresses, in order', () => {
    render(
      <PaperBody sections={[{ label: 'Summary', id: 'summary' }, '01 · What this covers']}>
        <p>Text</p>
      </PaperBody>,
    );

    const links = contents().getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Summary', '01 · What this covers']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['#summary', '#s-01']);
  });

  it('takes its contents from its own clauses when none are given', () => {
    const plan = 'Team';
    render(
      <PaperBody>
        <Clause id="how" labelledBy="how-title">
          <ClauseTitle id="how-title">How to send a notice.</ClauseTitle>
        </Clause>
        {false}
        <Clause labelledBy="who-title">
          <div>
            <ClauseTitle id="who-title">Who {plan} covers.</ClauseTitle>
          </div>
        </Clause>
      </PaperBody>,
    );

    const links = contents().getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'How to send a notice',
      'Who Team covers',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['#how', '#who-title']);
  });

  it('leaves the contents out of a document with one section', () => {
    render(
      <PaperBody>
        <Clause id="only">
          <ClauseTitle>Versions</ClauseTitle>
        </Clause>
      </PaperBody>,
    );
    expect(screen.queryByRole('navigation', { name: 'Contents' })).toBeNull();
  });

  it('opens the contents from the bar and closes them with Escape or a choice', () => {
    render(
      <PaperBody sections={['01 · One', '02 · Two']}>
        <p>Text</p>
      </PaperBody>,
    );
    const bar = contents().getByRole('button', { name: /^Contents/ });

    fireEvent.click(bar);
    expect(bar).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(bar, { key: 'Escape' });
    expect(bar).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(bar);
    fireEvent.click(contents().getByRole('link', { name: '02 · Two' }));
    expect(bar).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('ClauseTitle', () => {
  it('keeps the section number in the heading text', () => {
    render(<ClauseTitle id="t">02 &middot; Eligibility and age</ClauseTitle>);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('02 · Eligibility and age');
  });
});

describe('Terms', () => {
  it('is a named list with one item for each row', () => {
    render(<Terms caption="Definitions" rows={[{ label: 'You', value: 'The person.' }]} />);
    const list = screen.getByRole('list', { name: 'Definitions' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('links on the sheet', () => {
  it('are underlined at rest, a version history row included, so colour is not the only cue', async () => {
    const css = readFileSync(join(__dirname, '..', 'paper.module.css'), 'utf8');
    expect(css).toMatch(
      /\.head a:not\(:global\(\.s-btn\)\),\s*\.sheet a:not\(:global\(\.s-btn\)\)\s*\{[^}]*text-decoration:\s*underline;/,
    );

    render(await PolicyHistoryPage({ params: Promise.resolve({ policy: 'terms' }) }));
    const links = [
      screen.getByRole('link', { name: 'Current version' }),
      ...screen.getAllByRole('link', { name: 'Read this version' }),
    ];
    for (const link of links) {
      expect(link).not.toHaveClass('s-btn');
      expect(link.closest('[class*="sheet"]')).not.toBeNull();
    }
  });
});
