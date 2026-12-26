import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { ResearchActivityView, topDomains } from './ResearchActivityView';

describe('ResearchActivityView', () => {
  it('ranks where the sources come from and counts the rest', () => {
    const sources = [
      { url: 'https://www.wrap.ngo/a' },
      { url: 'https://wrap.ngo/b' },
      { url: 'https://refed.org/c' },
      { url: 'not a url' },
    ];
    expect(topDomains(sources, 1)).toEqual({
      domains: [{ domain: 'wrap.ngo', count: 2 }],
      others: 2,
    });
  });

  it('lists the live steps with plain marks and the gathered sources', () => {
    render(
      <ResearchActivityView
        live={false}
        research={{
          phase: 'complete',
          elapsedMs: 61_000,
          sourcesForRetry: [{ url: 'https://refed.org/a' }],
          steps: [
            { id: 'plan-1', type: 'search', description: 'Find trials', status: 'completed' },
            { id: 'plan-2', type: 'search', description: 'Read reviews', status: 'running' },
          ],
        }}
      />,
    );
    expect(screen.getByText('1 source · 1m 1s')).toBeInTheDocument();
    expect(
      screen.getAllByTestId('research-activity-step').map((step) => step.dataset['status']),
    ).toEqual(['completed', 'running']);
    expect(screen.getByText('refed.org')).toBeInTheDocument();
    expect(screen.queryByText(/RUNNING|COMPLETED/)).toBeNull();
  });

  it('gives a reason only for a step that has ended', () => {
    const note = 'The search failed, so this was not researched';
    const step = (id: string, status: 'running' | 'pending' | 'failed') => ({
      id,
      type: 'search' as const,
      description: id,
      status,
      note,
    });
    render(
      <ResearchActivityView
        live
        research={{
          phase: 'searching',
          steps: [step('plan-1', 'running'), step('plan-2', 'pending'), step('plan-3', 'failed')],
        }}
      />,
    );
    const [running, pending, failed] = screen.getAllByTestId('research-activity-step');
    expect(running).not.toHaveTextContent(note);
    expect(pending).not.toHaveTextContent(note);
    expect(failed).toHaveTextContent(note);
  });
});
