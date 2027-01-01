import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { creditCostHint } from '@/features/billing/lib/credit-cost';
import { managedUsageBucketLabel } from '@agiworkforce/types';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Progress: ({
    value,
    indicatorClassName,
    style,
  }: {
    value: number;
    indicatorClassName?: string;
    style?: React.CSSProperties;
  }) =>
    React.createElement('div', {
      'data-testid': 'progress',
      'data-track': style?.background,
      'data-value': value,
      'data-indicator': indicatorClassName,
    }),
}));

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string> = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-test',
  })),
}));

import { __resetManagedUsageSummaryForTest } from '@/lib/hooks/useManagedUsageSummary';
import { UsageSection } from '../UsageSection';
import { SettingsSectionNavigationProvider } from '../../components/SettingsSectionLink';

const originalFetch = global.fetch;
const DAY_MS = 24 * 60 * 60_000;

function inDays(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

function freeSummary() {
  return {
    plan_tier: 'free',
    usage_percentage: 50,
    usage_reset_at: inDays(5),
    has_usage_remaining: true,
    period_start: null,
    period_end: null,
    subscription_status: 'none',
    session_usage_percentage: 60,
    session_reset_at: inDays(0.125),
    weekly_usage_percentage: 40,
    weekly_reset_at: inDays(2),
    flagship_weekly_usage_percentage: 0,
    flagship_weekly_reset_at: null,
    credit_balance_cents: 0,
    overage_enabled: false,
    usage_windows: ['session', 'weekly', 'period'],
    prepaid_credits: {
      purchased: { remaining: 0, overage_enabled: false },
      bonus: { remaining: 0, next_expiry_at: null },
      purchase_expiry: { expiring_credits: 0, next_expiry_at: null },
    },
  };
}

function proSummary(prepaid: Record<string, unknown> = {}) {
  return {
    plan_tier: 'premium',
    usage_percentage: 20,
    usage_reset_at: inDays(5),
    has_usage_remaining: true,
    period_start: inDays(-25),
    period_end: inDays(5),
    subscription_status: 'active',
    session_usage_percentage: 60,
    session_reset_at: inDays(0.125),
    weekly_usage_percentage: 40,
    weekly_reset_at: inDays(2),
    flagship_weekly_usage_percentage: 10,
    flagship_weekly_reset_at: inDays(3),
    credit_balance_cents: 0,
    overage_enabled: true,
    usage_allocation: 'provisioned',
    usage_windows: ['session', 'weekly', 'weeklyFlagship', 'period'],
    prepaid_credits: {
      purchased: { remaining: 423.7, overage_enabled: true },
      bonus: { remaining: 60, next_expiry_at: '2026-10-15T12:00:00.000Z' },
      purchase_expiry: { expiring_credits: 0, next_expiry_at: null },
      ...prepaid,
    },
  };
}

function monthlyLimits(over: Record<string, unknown> = {}) {
  return {
    planTier: 'premium',
    periodStart: inDays(-25),
    resetAt: '2026-10-01T00:00:00.000Z',
    units: [
      { unit: 'voice_minutes', consumed: 12, hardLimit: 60, softLimit: null },
      { unit: 'video_seconds', consumed: 0, hardLimit: null, softLimit: null },
      { unit: 'computer_use_requests', consumed: 3, hardLimit: null, softLimit: null },
    ],
    images: { images: 4, requests: 2, credits: 12 },
    responses: { limit: 3, active: 1 },
    ...over,
  };
}

const QUIET_MONTH = {
  units: [{ unit: 'voice_minutes', consumed: 0, hardLimit: null, softLimit: null }],
  images: { images: 0, requests: 0, credits: 0 },
  responses: null,
};

interface Answer {
  ok: boolean;
  body: unknown;
}

function answer(body: unknown): Answer {
  return { ok: true, body };
}

const FAILED: Answer = { ok: false, body: {} };

function spendState(over: Record<string, unknown> = {}) {
  return {
    state: {
      configured: false,
      monthlyCapCredits: null,
      spentCredits: 0,
      remainingCredits: null,
      overCap: false,
      resetsAt: '2026-11-01T00:00:00.000Z',
      ...over,
    },
  };
}

function autoReloadSettings(enabled: boolean) {
  return {
    enabled,
    thresholdCredits: 500,
    amountUsd: 50,
    paymentMethod: null,
    lastFailure: null,
    consent: null,
  };
}

interface Write {
  method: string;
  body: unknown;
}

interface UsageApi {
  summary: () => Answer;
  limits?: () => Answer;
  history?: () => Answer;
  spendLimit?: () => Answer;
  spendLimitWrite?: (write: Write) => Answer;
  autoReload?: () => Answer;
  resetWrite?: (write: Write & { headers: Record<string, string> }) => Answer;
}

const writes: Write[] = [];

function stubUsageApi(api: UsageApi): string[] {
  const requested: string[] = [];
  writes.length = 0;
  const spendLimit = api.spendLimit ?? (() => answer(spendState()));
  const autoReload = api.autoReload ?? (() => answer(autoReloadSettings(false)));
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const path = url.split('?')[0];
    if (method === 'POST' && path === '/api/usage/limit-resets' && api.resetWrite) {
      const write = {
        method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        headers: (init?.headers ?? {}) as Record<string, string>,
      };
      writes.push({ method: write.method, body: write.body });
      const { ok, body } = api.resetWrite(write);
      return { ok, json: async () => body } as Response;
    }
    if (method !== 'GET') {
      if (path !== '/api/settings/spend-limit' || !api.spendLimitWrite) {
        throw new Error(`UsageSection sent an unexpected ${method} to ${url}`);
      }
      const write = {
        method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      };
      writes.push(write);
      const { ok, body } = api.spendLimitWrite(write);
      return { ok, json: async () => body } as Response;
    }
    requested.push(url);
    const route =
      path === '/api/usage'
        ? api.summary
        : path === '/api/usage/limits'
          ? api.limits
          : path === '/api/usage/history'
            ? api.history
            : path === '/api/settings/spend-limit'
              ? spendLimit
              : path === '/api/billing/auto-reload'
                ? autoReload
                : undefined;
    if (!route) throw new Error(`UsageSection requested an unexpected url: ${url}`);
    const { ok, body } = route();
    return { ok, json: async () => body } as Response;
  }) as unknown as typeof fetch;
  return requested;
}

function renderSection(onExit = vi.fn(), onNavigate = vi.fn()) {
  return render(
    <SettingsSectionNavigationProvider onNavigate={onNavigate} onExit={onExit}>
      <UsageSection />
    </SettingsSectionNavigationProvider>,
  );
}

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

// The usage reading is shared by every component that shows it, so it outlives a
// test unless it is cleared: without this a later case renders the previous
// case's numbers and the failure looks like a bug in the pane.
beforeEach(() => {
  __resetManagedUsageSummaryForTest();
});

describe('UsageSection', () => {
  it('shows a free account an upgrade prompt and no usage meters', async () => {
    const requested = stubUsageApi({
      summary: () => answer(freeSummary()),
      limits: () => answer(monthlyLimits({ voiceMinuteCredits: 13.05 })),
    });
    renderSection();

    expect(
      await screen.findByRole('heading', { name: 'Upgrade for more models and features' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upgrade' })).toBeTruthy();
    expect(screen.queryAllByTestId('progress')).toHaveLength(0);
    expect(screen.queryByText('Plan usage limits')).toBeNull();
    expect(screen.queryByText(/Your limits, when they reset/)).toBeNull();
    expect(screen.queryByText('Learn more about usage limits')).toBeNull();
    expect(screen.queryByText(/credits\/month/)).toBeNull();
    expect(screen.queryByText(/Used \d/)).toBeNull();
    expect(screen.queryByText(managedUsageBucketLabel('session'))).toBeNull();
    expect(screen.queryByText(managedUsageBucketLabel('weekly'))).toBeNull();
    expect(screen.queryByText(managedUsageBucketLabel('period'))).toBeNull();
    expect(screen.queryByTestId('usage-voice-estimate')).toBeNull();
    expect(screen.queryByText('Responses running now')).toBeNull();
    expect(screen.queryByText('Credit balances')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Refresh usage data' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Buy credits' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Billing history' })).toBeNull();
    expect(screen.queryByTestId('usage-status')).toBeNull();
    expect(requested).not.toContain('/api/usage/limits');
    expect(screen.queryByText('Monthly spend limit')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    expect(requested).not.toContain('/api/settings/spend-limit');
    expect(requested).not.toContain('/api/billing/auto-reload');
  });

  it.each([
    [
      'while Free can spend them',
      { self_serve: true, overage_enabled: true, pays_on_free: true },
      /Credits pay for what Free does not include/,
      'Buy credits',
    ],
    [
      'turned off by the person',
      { self_serve: true, overage_enabled: false },
      /Your credits are turned off/,
      'Buy credits',
    ],
    [
      'once they are off sale on Free',
      { self_serve: false, overage_enabled: true },
      /Free cannot spend credits right now/,
      'Open Billing',
    ],
    [
      'while a purchase is checked',
      { self_serve: false, overage_enabled: true, on_hold: true },
      /on hold while we check a purchase/,
      'Open Billing',
    ],
  ])('shows a Free account the credits it bought %s', async (_when, purchased, note, pill) => {
    const summary = freeSummary();
    stubUsageApi({
      summary: () =>
        answer({
          ...summary,
          prepaid_credits: {
            ...summary.prepaid_credits,
            purchased: { remaining: 640, ...purchased },
          },
        }),
    });
    renderSection();

    const card = within(await screen.findByRole('region', { name: 'Credit balances' }));
    expect(card.getByText('640 credits')).toBeTruthy();
    expect(card.getByText(note)).toBeTruthy();
    expect(card.getByText(pill)).toBeTruthy();
    expect(screen.getByText('Billing history')).toBeTruthy();
    expect(screen.queryAllByTestId('progress')).toHaveLength(0);
  });

  it('says the billing period lapsed instead of showing a full allowance it will not honour', async () => {
    stubUsageApi({
      summary: () =>
        answer({
          ...proSummary(),
          usage_percentage: 0,
          usage_allocation: 'pending',
          has_usage_remaining: false,
          period_end: inDays(-0.1),
          usage_reset_at: inDays(-0.1),
        }),
      limits: () => answer(monthlyLimits()),
    });
    renderSection();

    expect(
      await screen.findByText("Your billing period ended and hasn't renewed. Check Billing."),
    ).toBeTruthy();
    expect(screen.queryByText(/2,000 left|0 of 2,000/)).toBeNull();
  });

  it('reports a reading that never loaded instead of inventing one', async () => {
    stubUsageApi({ summary: () => FAILED });
    renderSection();

    expect(await screen.findByText('Could not load usage')).toBeTruthy();
    expect(screen.queryAllByTestId('progress')).toHaveLength(0);
    expect(screen.queryByText(/Not loaded/)).toBeNull();
    expect(screen.queryByText('Credit balances')).toBeNull();
  });

  it('marks the reading stale when a refresh fails rather than blanking it', async () => {
    let summary: Answer = answer(proSummary());
    stubUsageApi({ summary: () => summary, limits: () => answer(monthlyLimits()) });
    renderSection();
    await screen.findAllByText(/^40% left\. Resets in/);

    summary = FAILED;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh usage data' }));

    expect(await screen.findByText(/\(refresh failed\)/)).toBeTruthy();
    expect(screen.getAllByText(/^40% left\. Resets in/).length).toBeGreaterThan(0);
  });

  it('refreshes this month’s allowances along with the plan windows', async () => {
    const requested = stubUsageApi({
      summary: () => answer(proSummary()),
      limits: () => answer(monthlyLimits()),
      history: () => FAILED,
    });
    renderSection();
    await screen.findByText('1 of 3 at a time');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh usage data' }));

    await waitFor(() => {
      expect(requested.filter((url) => url === '/api/usage')).toHaveLength(2);
      expect(requested.filter((url) => url === '/api/usage/limits')).toHaveLength(2);
    });
  });

  it('never renders dollars, tokens, or internal ledger operands', async () => {
    stubUsageApi({
      summary: () => answer(proSummary()),
      limits: () => answer(monthlyLimits()),
      history: () => FAILED,
    });
    renderSection();
    await screen.findByText('Credit balances');
    expect(screen.queryByText(/monthly credit allowance/i)).toBeNull();
    expect(screen.queryByText(/\$\d/)).toBeNull();
    expect(screen.queryByText(/tokens/i)).toBeNull();
    expect(screen.queryByText(/microusd|cents/i)).toBeNull();
  });

  it('drops the plan chip, already shown on Billing', async () => {
    stubUsageApi({ summary: () => answer(freeSummary()), limits: () => answer(QUIET_MONTH) });
    renderSection();
    await screen.findByRole('heading', { name: 'Upgrade for more models and features' });
    expect(screen.queryByText('Free')).toBeNull();
    expect(screen.queryByText('Pro')).toBeNull();
    expect(screen.queryByText('Premium')).toBeNull();
  });
});

describe('UsageSection: the plan as a share, credits only for packs (owner decision 2026-12-02)', () => {
  function stubPro(prepaid: Record<string, unknown> = {}) {
    return stubUsageApi({
      summary: () => answer(proSummary(prepaid)),
      limits: () => answer(monthlyLimits()),
      history: () => FAILED,
    });
  }

  it('states no plan allowance in credits', async () => {
    stubPro();
    renderSection();
    await screen.findByText(managedUsageBucketLabel('session'));
    expect(screen.queryByText(/credits\/(month|week)|credits per 5 hours/)).toBeNull();
    expect(screen.queryByText(/Used [\d,.]+ of [\d,.]+ credits/)).toBeNull();
  });

  it('shows Ultra’s weekly and monthly allowances without a session meter', async () => {
    const summary = {
      ...proSummary(),
      plan_tier: 'ultra',
      session_usage_percentage: 0,
      session_reset_at: null,
      usage_windows: ['weekly', 'weeklyFlagship', 'period'],
    };
    stubUsageApi({
      summary: () => answer(summary),
      limits: () => answer(monthlyLimits()),
      history: () => FAILED,
    });
    renderSection();
    expect(await screen.findByText(managedUsageBucketLabel('weekly'))).toBeVisible();
    expect(screen.queryByText(managedUsageBucketLabel('session'))).toBeNull();
    expect(screen.getByText(managedUsageBucketLabel('weekly'))).toBeVisible();
  });

  it('labels every bar with the share left and when it resets', async () => {
    stubPro();
    renderSection();
    await screen.findByText(managedUsageBucketLabel('session'));
    expect(screen.getAllByText(/^40% left\. Resets in/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^60% left\. Resets in/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^90% left\. Resets in/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^80% left\. Resets in/).length).toBeGreaterThan(0);
  });

  it('keeps the bar fill on the percentage the server sends', async () => {
    stubPro();
    renderSection();
    const limits = within(await screen.findByRole('region', { name: 'Plan usage limits' }));
    expect(limits.getAllByTestId('progress').map((bar) => bar.getAttribute('data-value'))).toEqual([
      '60',
      '40',
      '10',
      '20',
    ]);
  });

  it('fills a bar below the warning level with the neutral ink, never the accent', async () => {
    stubPro();
    renderSection();
    await screen.findByText(managedUsageBucketLabel('session'));
    const indicators = screen
      .getAllByTestId('progress')
      .map((bar) => bar.getAttribute('data-indicator'));
    expect(indicators.length).toBeGreaterThan(0);
    for (const indicator of indicators) {
      expect(indicator).toBe('bg-[var(--chat-text-primary)]');
    }
  });

  it('shows bonus and purchased balances in the order they are spent, and no currency anywhere', async () => {
    stubPro();
    renderSection();

    expect(await screen.findByText('Credit balances')).toBeTruthy();
    expect(
      screen.getByText('Past your plan limit, bonus credits are used first, then bought credits.'),
    ).toBeTruthy();
    expect(screen.getByText('60 credits')).toBeTruthy();
    expect(screen.getByText(/^Next expiry /)).toBeTruthy();
    expect(screen.getByText('423.70 credits')).toBeTruthy();
    expect(
      screen.getByText('Purchased credits expire 12 months after purchase, or 6 months in Japan.'),
    ).toBeTruthy();
    expect(screen.queryByText(/\$\d/)).toBeNull();
  });

  it('dates the web credits that expire and says credits bought in the app do not', async () => {
    stubPro({
      purchase_expiry: { expiring_credits: 100, next_expiry_at: '2027-03-01T00:00:00.000Z' },
    });
    renderSection();

    expect(
      await screen.findByText(
        /^100 credits bought on the web expire, the next on .+\. Credits bought in the app don’t expire\.$/,
      ),
    ).toBeTruthy();
  });

  it('says None for an empty balance', async () => {
    stubPro({
      bonus: { remaining: 0, next_expiry_at: null },
      purchased: { remaining: 0, overage_enabled: false },
    });
    renderSection();

    await screen.findByText('Credit balances');
    expect(screen.getAllByText('None')).toHaveLength(2);
    expect(screen.getByText('Referral and promotion credits appear here.')).toBeTruthy();
  });

  it('admits a balance it could not read rather than reporting none', async () => {
    stubPro({ bonus: null, purchased: { remaining: null, overage_enabled: true } });
    renderSection();

    expect(
      await screen.findByText('Could not read your bonus credits. Refresh to retry.'),
    ).toBeTruthy();
    expect(
      screen.getByText('Could not read your purchased credits. Refresh to retry.'),
    ).toBeTruthy();
    expect(screen.getAllByText('Unavailable')).toHaveLength(2);
    expect(screen.queryByText('None')).toBeNull();
  });
});

describe('UsageSection this month', () => {
  it('counts this month’s metered units, images and the responses running now', async () => {
    stubUsageApi({
      summary: () => answer(proSummary()),
      limits: () => answer(monthlyLimits()),
      history: () => FAILED,
    });
    renderSection();

    expect(await screen.findByText('12 of 60 minutes used')).toBeTruthy();
    expect(screen.getByText('This month')).toBeTruthy();
    expect(screen.getByText('3 requests, no monthly cap')).toBeTruthy();
    expect(screen.queryByText('Video')).toBeNull();
    expect(screen.getByText('4 images, 12 credits from your credits')).toBeTruthy();
    expect(screen.getByText('Responses running now')).toBeTruthy();
    expect(screen.getByText('1 of 3 at a time')).toBeTruthy();
  });

  it('leaves the card out for a month with nothing metered', async () => {
    stubUsageApi({
      summary: () => answer(proSummary()),
      limits: () => answer({ ...monthlyLimits(), ...QUIET_MONTH }),
      history: () => FAILED,
    });
    renderSection();

    await screen.findByText('Credit balances');
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByText('This month')).toBeNull();
    expect(screen.queryByText('Responses running now')).toBeNull();
  });

  it('admits it could not read this month’s usage and loads it on retry', async () => {
    let limits: Answer = FAILED;
    stubUsageApi({
      summary: () => answer(proSummary()),
      limits: () => limits,
      history: () => FAILED,
    });
    renderSection();

    const failure = await screen.findByText('Could not load this month’s usage.');
    limits = answer(monthlyLimits());
    fireEvent.click(
      within(failure.closest('section') as HTMLElement).getByRole('button', { name: 'Try again' }),
    );

    expect(await screen.findByText('12 of 60 minutes used')).toBeTruthy();
    expect(screen.queryByText('Could not load this month’s usage.')).toBeNull();
  });
});

describe('UsageSection bars', () => {
  it('draws an empty bar in the line color, so it does not look full', async () => {
    stubUsageApi({ summary: () => answer(proSummary()), history: () => FAILED });
    renderSection();

    await screen.findByText(managedUsageBucketLabel('session'));
    const tracks = screen.getAllByTestId('progress').map((bar) => bar.dataset['track']);
    expect(new Set(tracks)).toEqual(new Set(['var(--chat-border)']));
  });
});

describe('UsageSection voice', () => {
  it('shows no voice estimate, which only a plan allowance in credits could give', async () => {
    stubUsageApi({
      summary: () => answer(proSummary()),
      limits: () => answer(monthlyLimits({ voiceMinuteCredits: 13.05 })),
      history: () => FAILED,
    });
    renderSection();

    await screen.findByText(managedUsageBucketLabel('session'));
    expect(screen.queryByTestId('usage-voice-estimate')).toBeNull();
  });
});

describe('UsageSection contract-priced plans', () => {
  it('directs Enterprise members to workspace usage without inventing a remaining percentage', async () => {
    const requested = stubUsageApi({
      summary: () => answer({ ...proSummary(), plan_tier: 'enterprise', credits: undefined }),
    });
    const onExit = vi.fn();
    renderSection(onExit);
    expect(await screen.findByText('Set by your workspace contract.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View workspace usage' }).getAttribute('href')).toBe(
      '/workspace/usage',
    );
    expect(screen.queryByText('100% left')).toBeNull();
    expect(screen.getByText(managedUsageBucketLabel('weekly'))).toBeTruthy();
    expect(screen.getByText(managedUsageBucketLabel('period'))).toBeTruthy();
    expect(screen.queryAllByTestId('progress').length).toBeGreaterThan(0);
    expect(screen.queryByText('Credit balances')).toBeNull();
    expect(requested).toEqual(['/api/usage']);
    fireEvent.click(screen.getByRole('link', { name: 'View workspace usage' }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('keeps Enterprise’s capped week on screen through a quiet week, at 0% with no reset', async () => {
    stubUsageApi({
      summary: () =>
        answer({
          ...proSummary(),
          plan_tier: 'enterprise',
          credits: undefined,
          weekly_usage_percentage: 0,
          weekly_reset_at: null,
        }),
    });
    renderSection(vi.fn());

    expect(await screen.findByText(managedUsageBucketLabel('session'))).toBeTruthy();
    expect(screen.getByText('60% used')).toBeTruthy();
    expect(screen.getByText(managedUsageBucketLabel('period'))).toBeTruthy();
    expect(screen.getByText(managedUsageBucketLabel('weekly'))).toBeTruthy();
  });

  it('leaves out a weekly window only when the server does not list one', async () => {
    stubUsageApi({
      summary: () =>
        answer({
          ...proSummary(),
          plan_tier: 'enterprise',
          credits: undefined,
          usage_windows: ['session', 'period'],
        }),
    });
    renderSection(vi.fn());

    expect(await screen.findByText(managedUsageBucketLabel('session'))).toBeTruthy();
    expect(screen.queryByText(managedUsageBucketLabel('weekly'))).toBeNull();
  });
});

describe('UsageSection status, buy credits and billing links', () => {
  function stubWith(summary: Record<string, unknown>) {
    stubUsageApi({
      summary: () => answer(summary),
      limits: () => answer(monthlyLimits()),
      history: () => FAILED,
    });
  }

  it('says the account is on track while usage is below the warning level', async () => {
    stubWith(proSummary());
    renderSection();
    expect((await screen.findByTestId('usage-status')).textContent).toMatch(/^On track\./);
  });

  it('says there is no usage yet when every limit is untouched', async () => {
    stubWith({
      ...proSummary(),
      usage_percentage: 0,
      session_usage_percentage: 0,
      weekly_usage_percentage: 0,
      flagship_weekly_usage_percentage: 0,
    });
    renderSection();
    expect((await screen.findByTestId('usage-status')).textContent).toMatch(/^No usage yet\./);
  });

  it('warns near a limit and reports a reached one', async () => {
    stubWith({ ...proSummary(), weekly_usage_percentage: 92 });
    const first = renderSection();
    expect((await screen.findByTestId('usage-status')).textContent).toMatch(/^Getting close\./);
    first.unmount();
    __resetManagedUsageSummaryForTest();

    stubWith({ ...proSummary(), session_usage_percentage: 100 });
    renderSection();
    expect((await screen.findByTestId('usage-status')).textContent).toMatch(/^Limit reached\./);
  });

  it('shows a full session as red text with the reset time', async () => {
    stubWith({ ...proSummary(), session_usage_percentage: 100 });
    renderSection();
    const label = (await screen.findAllByText('100% used'))[0]!;
    expect(label.getAttribute('style')).toContain('var(--chat-destructive-text)');
    expect(screen.getAllByText(/^Resets at /).length).toBeGreaterThan(0);
  });

  it('names the date, not just a weekday, when a spent limit resets weeks away', async () => {
    const reset = inDays(20);
    stubWith({ ...proSummary(), usage_percentage: 100, usage_reset_at: reset });
    renderSection();
    const expected = new Date(reset).toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    expect(await screen.findByText(`Resets at ${expected}`)).toBeTruthy();
  });

  it('opens Billing from the Buy credits pill and the billing history link', async () => {
    stubWith(proSummary());
    const onNavigate = vi.fn();
    renderSection(vi.fn(), onNavigate);
    fireEvent.click(await screen.findByRole('button', { name: 'Buy credits' }));
    fireEvent.click(screen.getByRole('button', { name: 'Billing history' }));
    expect(onNavigate).toHaveBeenNthCalledWith(1, 'billing');
    expect(onNavigate).toHaveBeenNthCalledWith(2, 'billing');
    expect(screen.getByText('Learn more about usage limits')).toBeTruthy();
  });
});

describe('UsageSection monthly spend limit', () => {
  function stubSpend(api: Partial<UsageApi> = {}) {
    return stubUsageApi({
      summary: () => answer(proSummary()),
      limits: () => answer(monthlyLimits()),
      history: () => FAILED,
      ...api,
    });
  }

  function spendCard(): HTMLElement {
    return screen.getByRole('heading', { name: 'Monthly spend limit' }).closest('section')!;
  }

  it('shows no limit and the auto-reload state as a link to Billing', async () => {
    stubSpend();
    const onNavigate = vi.fn();
    renderSection(vi.fn(), onNavigate);

    const status = await screen.findByTestId('usage-spend-limit-status');
    expect(status.textContent).toBe('No limit set, Auto-reload off');
    expect(within(spendCard()).getByRole('button', { name: 'Manage' })).toBeTruthy();
    fireEvent.click(within(status).getByRole('button', { name: 'Auto-reload off' }));
    expect(onNavigate).toHaveBeenCalledWith('billing');
  });

  it('shows credits used against the limit, in credits only, and a reached limit in red', async () => {
    stubSpend({
      spendLimit: () =>
        answer(
          spendState({
            configured: true,
            monthlyCapCredits: 2_000,
            spentCredits: 2_000,
            remainingCredits: 0,
            overCap: true,
          }),
        ),
      autoReload: () => answer(autoReloadSettings(true)),
    });
    renderSection();

    const status = await screen.findByTestId('usage-spend-limit-status');
    expect(status.textContent).toMatch(/^2,000 credits of 2,000 credits used this month, /);
    expect(status.textContent).toContain('Auto-reload on');
    const reached = within(spendCard()).getByText(/^Limit reached\./);
    expect(reached.getAttribute('style')).toContain('var(--chat-destructive-text)');
    expect(spendCard().textContent).not.toMatch(/\$|USD|dollar/i);
  });

  it('saves a new limit through Manage and shows what the server saved', async () => {
    let current = spendState();
    stubSpend({
      spendLimit: () => answer(current),
      spendLimitWrite: (write) => {
        current = spendState({
          configured: true,
          monthlyCapCredits: (write.body as { monthlyCapCredits: number }).monthlyCapCredits,
          spentCredits: 120,
          remainingCredits: 1_380,
        });
        return answer(current);
      },
    });
    renderSection();

    fireEvent.click(await within(await waitForCard()).findByRole('button', { name: 'Manage' }));
    fireEvent.change(screen.getByLabelText('Monthly limit in credits'), {
      target: { value: '1500' },
    });
    expect(screen.getByLabelText('Monthly limit in credits')).toHaveAccessibleDescription(
      creditCostHint(1500)!,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));

    await waitFor(() =>
      expect(screen.getByTestId('usage-spend-limit-status').textContent).toMatch(
        /^120 credits of 1,500 credits used this month/,
      ),
    );
    expect(writes).toEqual([{ method: 'PUT', body: { monthlyCapCredits: 1500 } }]);
  });

  it('shows the saved limit at once, not the one it replaced while it reads again', async () => {
    const before = spendState({ configured: true, monthlyCapCredits: 25, remainingCredits: 25 });
    const after = spendState({ configured: true, monthlyCapCredits: 60, remainingCredits: 60 });
    stubSpend({ spendLimit: () => answer(before), spendLimitWrite: () => answer(after) });
    renderSection();

    fireEvent.click(await within(await waitForCard()).findByRole('button', { name: 'Manage' }));
    const stubbed = global.fetch;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === '/api/settings/spend-limit' && (init?.method ?? 'GET') === 'GET'
        ? new Promise<Response>(() => undefined)
        : stubbed(input, init),
    ) as unknown as typeof fetch;
    fireEvent.change(screen.getByLabelText('Monthly limit in credits'), {
      target: { value: '60' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));

    expect((await screen.findByTestId('usage-spend-limit-status')).textContent).toMatch(
      /^0 credits of 60 credits used this month/,
    );
  });

  it('waits for a fresh reading when the save answers without one', async () => {
    const before = spendState({ configured: true, monthlyCapCredits: 25, remainingCredits: 25 });
    stubSpend({ spendLimit: () => answer(before), spendLimitWrite: () => answer({}) });
    renderSection();

    fireEvent.click(await within(await waitForCard()).findByRole('button', { name: 'Manage' }));
    const stubbed = global.fetch;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === '/api/settings/spend-limit' && (init?.method ?? 'GET') === 'GET'
        ? new Promise<Response>(() => undefined)
        : stubbed(input, init),
    ) as unknown as typeof fetch;
    fireEvent.change(screen.getByLabelText('Monthly limit in credits'), {
      target: { value: '60' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));

    expect(await screen.findByText('Loading spend limit…')).toBeTruthy();
    expect(screen.queryByTestId('usage-spend-limit-status')).toBeNull();
  });

  it('refuses a limit that is not a whole number of credits without sending it', async () => {
    stubSpend({ spendLimitWrite: () => answer(spendState()) });
    renderSection();

    fireEvent.click(await within(await waitForCard()).findByRole('button', { name: 'Manage' }));
    fireEvent.change(screen.getByLabelText('Monthly limit in credits'), {
      target: { value: '12.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));

    expect(await screen.findByText('Enter a whole number of credits, 1 or more.')).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it('keeps the editor open and says why when the server refuses the limit', async () => {
    stubSpend({
      spendLimitWrite: () => ({
        ok: false,
        body: { error: { message: 'Enter a whole number of credits up to 1,000,000.' } },
      }),
    });
    renderSection();

    fireEvent.click(await within(await waitForCard()).findByRole('button', { name: 'Manage' }));
    fireEvent.change(screen.getByLabelText('Monthly limit in credits'), {
      target: { value: '5000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));

    expect(
      await screen.findByText('Enter a whole number of credits up to 1,000,000.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Monthly limit in credits')).toBeTruthy();
  });

  it('removes a saved limit', async () => {
    let current = spendState({ configured: true, monthlyCapCredits: 800, remainingCredits: 800 });
    stubSpend({
      spendLimit: () => answer(current),
      spendLimitWrite: () => {
        current = spendState();
        return answer(current);
      },
    });
    renderSection();

    fireEvent.click(await within(await waitForCard()).findByRole('button', { name: 'Manage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove limit' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(
        /Credits past your plan limits will no longer stop at 800 a month\./,
      ),
    ).toBeTruthy();
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove limit' }));

    await waitFor(() =>
      expect(screen.getByTestId('usage-spend-limit-status').textContent).toMatch(/^No limit set/),
    );
    expect(writes).toEqual([{ method: 'DELETE', body: undefined }]);
  });

  it('keeps a saved limit when the removal is declined', async () => {
    stubSpend({
      spendLimit: () =>
        answer(spendState({ configured: true, monthlyCapCredits: 800, remainingCredits: 800 })),
      spendLimitWrite: () => answer(spendState()),
    });
    renderSection();

    fireEvent.click(await within(await waitForCard()).findByRole('button', { name: 'Manage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove limit' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(writes).toEqual([]);
    expect(screen.getByRole('button', { name: 'Remove limit' })).toBeTruthy();
  });

  it('admits it could not read the limit and offers a retry instead of showing none', async () => {
    let spend: Answer = FAILED;
    stubSpend({ spendLimit: () => spend });
    renderSection();

    const failure = await screen.findByText('Could not load your monthly spend limit.');
    expect(screen.queryByText(/No limit set/)).toBeNull();
    spend = answer(spendState());
    fireEvent.click(
      within(failure.closest('section') as HTMLElement).getByRole('button', { name: 'Try again' }),
    );
    expect((await screen.findByTestId('usage-spend-limit-status')).textContent).toMatch(
      /^No limit set/,
    );
  });

  async function waitForCard(): Promise<HTMLElement> {
    await screen.findByTestId('usage-spend-limit-status');
    return spendCard();
  }
});

describe('UsageSection resets and limit uplifts', () => {
  const GRANT = '6f1c2a54-1b8a-4c3e-9d0f-2a7b8c9d0e1f';

  function promotions(over: Record<string, unknown> = {}) {
    return {
      resets: {
        available: 1,
        grants: [{ grant_id: GRANT, expires_at: inDays(20) }],
        can_apply: true,
        last_applied_at: null,
        ...over,
      },
      uplifts: [],
    };
  }

  function withPromotions(state: unknown) {
    return { ...proSummary(), limit_promotions: state };
  }

  async function resetsCard() {
    const heading = await screen.findByRole('heading', { name: 'Resets' });
    return heading.closest('section') as HTMLElement;
  }

  it('shows no resets card while promotions are switched off', async () => {
    stubUsageApi({ summary: () => answer(proSummary()), limits: () => answer(QUIET_MONTH) });
    renderSection();
    await screen.findByRole('heading', { name: 'Plan usage limits' });
    expect(screen.queryByRole('heading', { name: 'Resets' })).toBeNull();
    expect(screen.queryByTestId('usage-uplift')).toBeNull();
  });

  it('says when there is no reset and offers nothing to press', async () => {
    stubUsageApi({
      summary: () =>
        answer(withPromotions(promotions({ available: 0, grants: [], can_apply: false }))),
      limits: () => answer(QUIET_MONTH),
    });
    renderSection();
    const card = await resetsCard();
    expect(within(card).getByTestId('usage-resets-status').textContent).toBe('No resets right now');
    expect(within(card).getByText(/Your resets appear here with their expiry date\./)).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Use reset' })).toBeNull();
  });

  it('uses a reset only after the confirmation, once, with an idempotency key', async () => {
    let summary = withPromotions(promotions());
    stubUsageApi({
      summary: () => answer(summary),
      limits: () => answer(QUIET_MONTH),
      resetWrite: (write) => {
        expect(write.headers['idempotency-key']).toMatch(/^agi\.usage\.reset\./);
        summary = withPromotions(promotions({ available: 0, grants: [], can_apply: false }));
        return answer({ status: 'applied', grant_id: GRANT, applied_at: inDays(0) });
      },
    });
    renderSection();
    const card = await resetsCard();
    expect(within(card).getByTestId('usage-resets-status').textContent).toBe('1 reset available');

    fireEvent.click(within(card).getByRole('button', { name: 'Use reset' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Use your reset?')).toBeTruthy();
    expect(within(dialog).getByText(/can['’]t be undone/)).toBeTruthy();
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use reset' }));

    await waitFor(() =>
      expect(screen.getByTestId('usage-resets-status').textContent).toBe('No resets right now'),
    );
    expect(writes).toEqual([{ method: 'POST', body: { grantId: GRANT } }]);
  });

  it('keeps the reset when the confirmation is declined', async () => {
    stubUsageApi({
      summary: () => answer(withPromotions(promotions())),
      limits: () => answer(QUIET_MONTH),
      resetWrite: () => answer({}),
    });
    renderSection();
    fireEvent.click(within(await resetsCard()).getByRole('button', { name: 'Use reset' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(writes).toEqual([]);
  });

  it('holds the reset until a limit is close', async () => {
    stubUsageApi({
      summary: () => answer(withPromotions(promotions({ can_apply: false }))),
      limits: () => answer(QUIET_MONTH),
    });
    renderSection();
    const card = await resetsCard();
    const button = within(card).getByRole('button', { name: 'Use reset' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(within(card).getByText(/Best used close to a limit\. Expires/)).toBeTruthy();
  });

  it('says why the server refused the reset', async () => {
    stubUsageApi({
      summary: () => answer(withPromotions(promotions())),
      limits: () => answer(QUIET_MONTH),
      resetWrite: () => ({
        ok: false,
        body: { error: { message: 'Resets are not available right now. Try again later.' } },
      }),
    });
    renderSection();
    fireEvent.click(within(await resetsCard()).getByRole('button', { name: 'Use reset' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Use reset' }),
    );
    expect(
      await within(await resetsCard()).findByText(
        'Resets are not available right now. Try again later.',
      ),
    ).toBeTruthy();
    expect(writes).toHaveLength(1);
  });

  it('states a limit uplift with its workload and end date', async () => {
    stubUsageApi({
      summary: () =>
        answer(
          withPromotions({
            ...promotions(),
            uplifts: [
              {
                promotion_id: 'code-week',
                percent: 50,
                windows: ['weekly'],
                workloads: ['code'],
                ends_at: '2026-10-31T12:00:00.000Z',
              },
            ],
          }),
        ),
      limits: () => answer(QUIET_MONTH),
    });
    renderSection();
    expect((await screen.findByTestId('usage-uplift')).textContent).toMatch(
      /^Weekly limit \+50% for AGI Code until /,
    );
  });

  it('shows a free account neither resets nor uplifts', async () => {
    stubUsageApi({
      summary: () => answer({ ...freeSummary(), limit_promotions: promotions() }),
      limits: () => answer(monthlyLimits()),
    });
    renderSection();
    await screen.findByRole('heading', { name: 'Upgrade for more models and features' });
    expect(screen.queryByRole('heading', { name: 'Resets' })).toBeNull();
    expect(screen.queryByTestId('usage-uplift')).toBeNull();
  });
});
