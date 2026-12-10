import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Sidebar } from '../Sidebar';

function renderSidebar(
  budgetPercent: number,
  window: {
    budgetWindowLabel?: string;
    budgetWindow?: 'session' | 'weekly' | 'weeklyFlagship' | 'period';
    budgetResetLabel?: string | null;
  } = {},
) {
  render(
    <Sidebar
      sessions={[]}
      projects={[]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onTogglePin={vi.fn()}
      showUsageWidget
      budgetPercent={budgetPercent}
      {...window}
      onOpenUsage={vi.fn()}
    />,
  );
}

describe('Sidebar usage widget', () => {
  it('says in words what the percentage measures, beside the bar', () => {
    renderSidebar(54.4);

    expect(screen.getByTestId('sidebar-usage-label').textContent).toBe(
      '54% of your usage limit used',
    );
    expect(screen.getByRole('button', { name: '54% of your usage limit used' })).not.toBeNull();
  });

  it('names the plan window and its reset when the host knows them', () => {
    renderSidebar(30.2, {
      budgetWindowLabel: 'Current session',
      budgetResetLabel: 'Resets in 3 hr 5 min',
    });

    expect(screen.getByTestId('sidebar-usage-label').textContent).toBe('Current session: 30% used');
    const button = screen.getByRole('button', {
      name: 'Current session: 30% used. Resets in 3 hr 5 min',
    });
    expect(button.getAttribute('title')).toBe('Current session: 30% used. Resets in 3 hr 5 min');
  });

  it('falls back to the host wording for a window it was not told the kind of', () => {
    renderSidebar(10, { budgetWindowLabel: 'Team window' });

    expect(screen.getByTestId('sidebar-usage-label').textContent).toBe('Team window: 10% used');
  });
});
