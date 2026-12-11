import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Sidebar, type SidebarBudgetReset } from '../Sidebar';

function renderSidebar(
  budgetPercent: number,
  window: {
    budgetWindowLabel?: string;
    budgetWindow?: 'session' | 'weekly' | 'weeklyFlagship' | 'period';
    budgetResetLabel?: SidebarBudgetReset | null;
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
      budgetResetLabel: { unit: 'hoursMinutes', hours: 3, minutes: 5 },
    });

    expect(screen.getByTestId('sidebar-usage-label').textContent).toBe('Current session: 30% used');
    const button = screen.getByRole('button', {
      name: 'Current session: 30% used. Resets in 3 hr 5 min',
    });
    expect(button.getAttribute('title')).toBe('Current session: 30% used. Resets in 3 hr 5 min');
  });

  it('words each reset unit in English when no catalogue is loaded', () => {
    const cases: Array<[SidebarBudgetReset, string]> = [
      [{ unit: 'minutes', minutes: 1 }, 'Resets in 1 min'],
      [{ unit: 'hours', hours: 1 }, 'Resets in 1 hour'],
      [{ unit: 'hours', hours: 3 }, 'Resets in 3 hours'],
      [{ unit: 'days', days: 1 }, 'Resets in 1 day'],
      [{ unit: 'days', days: 4 }, 'Resets in 4 days'],
    ];
    for (const [reset, words] of cases) {
      cleanup();
      renderSidebar(30, { budgetWindowLabel: 'Current session', budgetResetLabel: reset });
      expect(
        screen.getByRole('button', { name: `Current session: 30% used. ${words}` }),
      ).not.toBeNull();
    }
  });

  it('falls back to the host wording for a window it was not told the kind of', () => {
    renderSidebar(10, { budgetWindowLabel: 'Team window' });

    expect(screen.getByTestId('sidebar-usage-label').textContent).toBe('Team window: 10% used');
  });
});
