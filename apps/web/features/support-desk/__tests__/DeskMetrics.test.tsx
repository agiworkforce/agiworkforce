import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupportMetricsView } from '@agiworkforce/cloud-contracts/support';

import { DeskMetrics } from '../components/DeskMetrics';

const METRICS: SupportMetricsView = {
  window: { from: '2026-12-12T12:00:00.000Z', to: '2026-12-13T12:00:00.000Z' },
  generatedAt: '2026-12-13T12:00:00.000Z',
  conversations: 148,
  casesOpened: 53,
  unassigned: 30,
  activeHuman: 20,
  overdue: 0,
  pendingRefunds: 5,
  aiResolved: 5,
  escalated: 49,
  reopened: 4,
  firstResponse: { count: 0, medianMinutes: null, p90Minutes: null },
  resolutionTime: { count: 11, medianMinutes: 90, p90Minutes: 120 },
  sla: { met: 3, breached: 1, complianceRate: 0.75 },
  csat: { responses: 0, average: null, distribution: [0, 0, 0, 0, 0] },
  topCategories: [{ category: 'billing', count: 21 }],
  unansweredQuestions: {
    count: 1,
    recent: [
      {
        conversationId: '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56',
        referenceId: 'AGI-20261213-ABCDEF12',
        question: 'Where is the export?',
        at: '2026-12-13T11:00:00.000Z',
      },
    ],
  },
};

function renderMetrics() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DeskMetrics />
    </QueryClientProvider>,
  );
}

function valueOf(label: string): string | null {
  const term = screen.getByText(label, { selector: 'dt, dt *' }).closest('dt');
  return term?.nextElementSibling?.textContent ?? null;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DeskMetrics', () => {
  it('shows the counts the route returns and says when there is no data', async () => {
    const fetchMock = vi.fn(
      async (_url: string) => new Response(JSON.stringify(METRICS), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderMetrics();
    expect(screen.getByText('Counting')).toBeTruthy();
    await screen.findByText('Conversations');
    expect(valueOf('Conversations')).toBe('148');
    expect(screen.getByTestId('desk-metric-conversations').textContent).toBe('148');
    expect(valueOf('Escalated to a person')).toBe('49');
    expect(valueOf('First response')).toBe('No data');
    expect(valueOf('Response deadlines met')).toBe('75% (3 met, 1 missed)');
    expect(valueOf('Satisfaction')).toBe('No ratings');
    expect(screen.getByText('Where is the export?')).toBeTruthy();
  });

  it('asks for the chosen window', async () => {
    const fetchMock = vi.fn(
      async (_url: string) => new Response(JSON.stringify(METRICS), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderMetrics();
    await screen.findByText('Conversations');
    fireEvent.change(screen.getByLabelText('Window'), { target: { value: '1' } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const url = new URL(String(fetchMock.mock.calls[1]?.[0]), 'http://localhost');
    const span =
      Date.parse(url.searchParams.get('to') ?? '') - Date.parse(url.searchParams.get('from') ?? '');
    expect(span).toBe(86_400_000);
  });

  it('says the metrics could not be loaded when the route fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: { code: 'X' } }), { status: 500 })),
    );
    renderMetrics();
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be loaded/i);
  });
});
