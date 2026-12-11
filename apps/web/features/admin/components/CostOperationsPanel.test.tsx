import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const http = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('@/shared/utils/request-json', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...http,
}));

import CostOperationsPanel from './CostOperationsPanel';

const ROW = {
  key: 'chat',
  events: 12,
  providerCostMicrousd: 2_500_000,
  customerValueMicrousd: 9_000_000,
  cacheHits: 3,
  cacheAvoidedMicrousd: 500_000,
  cacheSavingsMicrousd: 400_000,
  cacheSavingsShare: 0.25,
};

function report(row: Record<string, unknown>) {
  return {
    rollup: {
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-12-01T00:00:00.000Z',
      dimension: 'capability',
      rows: [row],
      totals: { ...row, key: 'total' },
    },
    loopSuspects: [
      {
        operationId: 'task_1',
        scope: 'task',
        events: 40,
        distinctMinutes: 4,
        spentMicrousd: 1_200_000,
        deliveredEvents: 0,
        firstSeen: '2026-11-30T10:00:00.000Z',
        lastSeen: '2026-11-30T10:04:00.000Z',
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CostOperationsPanel', () => {
  it('shows provider cost, billed value and cache savings for a role that may read revenue', async () => {
    http.requestJson.mockResolvedValue(report(ROW));
    render(<CostOperationsPanel />);

    expect(await screen.findByRole('columnheader', { name: 'Billed value' })).toBeVisible();
    const row = screen.getByText('chat').closest('tr')!;
    expect(row).toHaveTextContent('$2.50');
    expect(row).toHaveTextContent('$9.00');
    expect(row).toHaveTextContent('25.0%');
  });

  it('shows no billed value column when the server sent none', async () => {
    const { customerValueMicrousd: _revenue, ...costOnly } = ROW;
    http.requestJson.mockResolvedValue(report(costOnly));
    render(<CostOperationsPanel />);

    await screen.findByText('chat');
    expect(screen.queryByRole('columnheader', { name: 'Billed value' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Provider cost' })).toBeVisible();
  });

  it('lists the operations that look like a loop', async () => {
    http.requestJson.mockResolvedValue(report(ROW));
    render(<CostOperationsPanel />);

    expect(await screen.findByText('task task_1')).toBeVisible();
  });

  it('asks for the chosen grouping and window', async () => {
    http.requestJson.mockResolvedValue(report(ROW));
    render(<CostOperationsPanel />);
    await screen.findByText('chat');

    const url = String(http.requestJson.mock.calls[0]?.[0]);
    expect(url).toContain('/api/admin/cost-operations?');
    expect(url).toContain('group_by=capability');
  });

  it('says so when the report cannot be read', async () => {
    http.requestJson.mockResolvedValue({});
    render(<CostOperationsPanel />);

    expect(await screen.findByText('Could not read the cost report.')).toBeVisible();
  });
});
