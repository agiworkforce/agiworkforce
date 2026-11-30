import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Sidebar } from '../Sidebar';

function renderSidebar(budgetPercent: number) {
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
});
