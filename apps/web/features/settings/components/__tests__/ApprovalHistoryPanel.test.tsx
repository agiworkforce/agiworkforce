import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const history = vi.hoisted(() => ({ approvals: [] as unknown[] }));

vi.mock('../../hooks/use-settings-queries', () => ({
  useApprovalHistory: () => ({
    data: { approvals: history.approvals, hasMore: false, nextCursor: null },
    isLoading: false,
    isError: false,
    isFetching: false,
  }),
}));

import { ApprovalHistoryPanel } from '../ApprovalHistoryPanel';

function entry(id: string, toolName: string) {
  return {
    id,
    toolName,
    decision: 'approved',
    conversationId: null,
    createdAt: '2026-12-26T10:00:00.000Z',
  };
}

describe('ApprovalHistoryPanel', () => {
  it('names each tool as people read it, never by its internal name', () => {
    history.approvals = [
      entry('1', 'save_memory'),
      entry('2', 'create_schedule'),
      entry('3', 'mcp__github__create_issue'),
    ];
    render(<ApprovalHistoryPanel />);

    const rows = within(screen.getByRole('list', { name: 'Approval history entries' }));
    expect(rows.getByText(/Save a memory/)).toBeInTheDocument();
    expect(rows.getByText(/Create a scheduled task/)).toBeInTheDocument();
    expect(rows.getByText(/Create Issue in GitHub/)).toBeInTheDocument();
    expect(screen.queryByText(/_/)).toBeNull();
  });
});
