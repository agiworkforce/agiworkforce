import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/client/csrf');
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  addCsrfHeaders: () => ({}),
}));

import { OperatorDashboardPage } from './OperatorDashboardPage';

const EMPTY = { state: 'empty' };
const KPIS = {
  windowDays: 30,
  generatedAt: '2026-12-08T12:00:00.000Z',
  signups: { state: 'value', value: { total: 12, last7: 3, last30: 9 } },
  activeAccounts: EMPTY,
  paying: EMPTY,
  money: {
    state: 'value',
    value: { revenueUsd: 40, creditsUsed: 5, providerCostUsd: 10, grossMargin: 0.75 },
  },
  toolErrors: EMPTY,
  queues: EMPTY,
  waitlist: EMPTY,
};
const OVERVIEW = {
  users: { total: 12, last7: 3, last30: 9 },
  subscriptions: { byTier: [] },
  feedback: { total: 4, last7: 1 },
  beta: { pending: 0, approved: 0, rejected: 0 },
  growth: [],
};
const STATS = {
  generatedAt: '2026-12-08T12:00:00.000Z',
  windowDays: 30,
  sections: ['people', 'usage', 'money', 'broken'],
  people: {
    accounts: { state: 'value', value: { free: 9, paid: 3 } },
    active: EMPTY,
    retention: EMPTY,
  },
  usage: {
    model: {
      state: 'value',
      value: {
        dimension: 'model',
        rows: [{ key: 'model-a', users: 2, requests: 7 }],
        totalUsers: 2,
        totalRequests: 7,
        truncated: false,
      },
    },
    provider: EMPTY,
    surface: { state: 'unavailable' },
  },
  clientUsage: {
    deviceClass: {
      state: 'value',
      value: {
        dimension: 'deviceClass',
        rows: [
          { key: 'mobile', users: 2, events: 8 },
          { key: 'unknown', users: 1, events: 3 },
        ],
        totalUsers: 3,
        totalEvents: 11,
      },
    },
    os: EMPTY,
  },
  money: {
    state: 'value',
    value: { revenueUsd: 40, grossMargin: 0.75, providerCostUsd: 10, creditsUsed: 5 },
  },
  moneyView: { revenue: true, providerCost: true },
  broken: {
    generatedAt: '2026-12-08T12:00:00.000Z',
    tools: EMPTY,
    routing: {
      state: 'value',
      value: { providers: 3, open: ['alpha'], halfOpen: [], degraded: [], unfunded: [] },
    },
    jobs: {
      state: 'value',
      value: { queued: 1, running: 0, dead: 2, stuck: 0, oldestQueuedAgeMs: 0 },
    },
    security: {
      state: 'value',
      value: { triggeredAlerts: 1, criticalEvents24h: 0, highSeverityEvents24h: 0 },
    },
  },
};

const ATTENTION = [
  {
    kind: 'support',
    level: 'critical',
    title: '2 support cases are past the reply deadline',
    detail: 'A customer is waiting for a person.',
    count: 2,
    href: '/admin/support?view=overdue',
  },
];

beforeEach(() => {
  window.history.replaceState(null, '', '/admin');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes('/api/admin/overview')
        ? STATS
        : url.includes('view=kpis')
          ? { kpis: KPIS }
          : url.includes('/api/admin/improvement')
            ? { attention: ATTENTION }
            : { overview: OVERVIEW, users: [] };
      return { ok: true, status: 200, json: async () => body } as unknown as Response;
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('the CEO overview on the founder console', () => {
  it('starts the day with what needs the founder, above every number', async () => {
    render(<OperatorDashboardPage />);
    const needsYou = await screen.findByRole('region', { name: 'Needs you' });
    const item = await screen.findByRole('link', { name: /past the reply deadline/ });
    expect(needsYou.contains(item)).toBe(true);
    expect(item.getAttribute('href')).toBe('/admin/support?view=overdue');
    const keyNumbers = await screen.findByRole('region', { name: 'Key numbers' });
    expect(
      needsYou.compareDocumentPosition(keyNumbers) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('answers who uses it, what they use and what is broken on the first tab, beneath the key numbers', async () => {
    render(<OperatorDashboardPage />);

    const keyNumbers = await screen.findByRole('region', { name: 'Key numbers' });
    const overview = await screen.findByRole('region', { name: 'Overview statistics' });
    expect(
      keyNumbers.compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Who uses it' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What they use' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What is broken' })).toBeTruthy();
    expect(screen.getByText('9 free, 3 paid')).toBeTruthy();
    expect(screen.getByText('model-a')).toBeTruthy();
    expect(screen.getByText('1 not closed')).toBeTruthy();
    expect(screen.getByText(/open: alpha/)).toBeTruthy();
  });

  it('shows the money once, in the key numbers, and not again in the overview', async () => {
    render(<OperatorDashboardPage />);
    await screen.findByRole('region', { name: 'Overview statistics' });
    expect(screen.queryByRole('heading', { name: 'What it earns and costs' })).toBeNull();
    expect(screen.getAllByText('Estimated revenue, 30 days')).toHaveLength(1);
  });

  it('says nothing to measure for an empty population and could not be read for a failed read', async () => {
    render(<OperatorDashboardPage />);
    await screen.findByRole('region', { name: 'Overview statistics' });
    const failures = screen.getByRole('group', { name: 'Tool failures, 24 hours' });
    expect(failures.textContent).toContain('Nothing to measure');
    const surface = screen.getByRole('heading', { name: 'By surface' }).parentElement;
    expect(surface?.textContent).toContain('Could not be read');
    const provider = screen.getByRole('heading', { name: 'By provider' }).parentElement;
    expect(provider?.textContent).toContain('Nothing to measure');
  });

  it('draws the security tile for the CEO, whose answer carries it', async () => {
    render(<OperatorDashboardPage />);
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'Security, 24 hours' })).toBeTruthy(),
    );
  });

  it('shows people and events by device class, says they are advisory and counts older rows as unknown', async () => {
    render(<OperatorDashboardPage />);
    await screen.findByRole('region', { name: 'Overview statistics' });
    const device = screen.getByRole('heading', { name: 'By device class' }).parentElement;
    expect(device?.textContent).toContain('Mobile');
    expect(device?.textContent).toContain('Unknown');
    expect(device?.textContent).toContain('Events');
    const os = screen.getByRole('heading', { name: 'By operating system' }).parentElement;
    expect(os?.textContent).toContain('Nothing to measure');
    expect(
      screen.getByText(
        /Device and system come from the request and can be faked\. Only accounts that allow product analytics count\. Older events read as Unknown\./,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Device and system come from the request and can be faked\. Only accounts that allow product analytics count\. Older events read as Unknown\./,
      ),
    ).toBeTruthy();
  });
});
