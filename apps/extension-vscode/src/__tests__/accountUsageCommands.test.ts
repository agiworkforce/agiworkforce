import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  BILLING_PLAN_PRICING,
  creditsFromCents,
  formatCredits,
  usageWorkloadLabel,
} from '@agiworkforce/types';
import { setupCommands, type CommandDeps } from '../core/commandSetup';
import { signIn } from '../features/surfaces/accountAccess';
import * as accountAccess from '../features/surfaces/accountAccess';
import { cachedAccountTier } from '../integrations/tierResolver';
import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';
import { getTokenCounter } from '../data/tokenCounter';
import { modelDisplayLabel } from '../features/model-picker/modelConstants';
import {
  fetchAccountIdentity,
  fetchTierInfo,
  fetchUsageHistory,
  getAccountToken,
  getCloudWebOrigin,
  type AccountIdentity,
  type TierInfo,
} from '../utils/api';
import type { UsageHistory } from '../protocol/apiResponses';
import { requireCatalogModel } from './catalogModelFixtures';
import { ExtensionContext } from './__mocks__/vscode';
type ScanModule0 = typeof import('../utils/api');
type AccountAccessModule = typeof import('../features/surfaces/accountAccess');

vi.mock('../features/surfaces/accountAccess', async (importOriginal) => ({
  ...(await importOriginal<AccountAccessModule>()),
  signIn: vi.fn(),
}));

vi.mock('../utils/api', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getAccountToken: vi.fn(),
  fetchTierInfo: vi.fn(),
  fetchAccountIdentity: vi.fn(),
  fetchUsageHistory: vi.fn(),
}));

type Handler = (...args: unknown[]) => unknown;
type Item = vscode.QuickPickItem & { action?: string };

const DOLLAR_AMOUNT = /\$\s?\d/u;
const MODEL = requireCatalogModel();

const IDENTITY: AccountIdentity = {
  displayName: 'Ada Lovelace',
  email: 'ada@example.com',
  accountType: 'Personal account',
  planName: 'Ultra',
  tier: 'ultra',
  subscriptionStatus: 'active',
  subscriptionSource: 'stripe',
};

const TIER_INFO: TierInfo = {
  tier: 'ultra',
  subscriptionStatus: 'active',
  creditBalanceCents: 1234,
  overageEnabled: true,
  usageBuckets: [
    { bucket: 'session', percentRemaining: 99, resetAt: null },
    { bucket: 'weekly', percentRemaining: 75, resetAt: null },
    { bucket: 'weeklyFlagship', percentRemaining: 0, resetAt: null },
    { bucket: 'period', percentRemaining: 80, resetAt: null },
  ],
};

const HISTORY: UsageHistory = {
  from: '2026-08-28T00:00:00.000Z',
  to: '2026-09-27T00:00:00.000Z',
  granularity: 'day',
  totals: { requests: 42, credits: 812.5 },
  periods: [
    { start: '2026-09-25T00:00:00.000Z', requests: 12, credits: 300 },
    { start: '2026-09-26T00:00:00.000Z', requests: 30, credits: 512.5 },
  ],
  byWorkload: [
    { key: 'chat', label: null, requests: 30, credits: 500 },
    { key: 'code', label: null, requests: 12, credits: 312.5 },
  ],
  byModel: [{ key: MODEL.id, label: null, requests: 42, credits: 812.5 }],
  freshness: { unsettledRequests: 2 },
};

function registerHandlers(context: ExtensionContext): Map<string, Handler> {
  const handlers = new Map<string, Handler>();
  vi.mocked(vscode.commands.registerCommand).mockImplementation(((id: string, handler: Handler) => {
    handlers.set(id, handler);
    return new vscode.Disposable(() => undefined);
  }) as never);
  const unused = new Proxy({}, { get: () => vi.fn() });
  setupCommands(
    context as unknown as vscode.ExtensionContext,
    {
      sidebarProvider: unused,
      conversationTreeProvider: unused,
      projectsTreeProvider: unused,
      localRuntimes: unused,
      contextPanelProvider: unused,
      memoryTreeProvider: unused,
      diffDecorationProvider: unused,
      diagnosticsProvider: unused,
      artifactsTreeProvider: unused,
      artifactContentProvider: unused,
    } as unknown as CommandDeps,
  );
  return handlers;
}

function lastQuickPickItems(): Item[] {
  const call = vi.mocked(vscode.window.showQuickPick).mock.calls.at(-1);
  if (call === undefined) throw new Error('no quick pick was shown');
  return call[0] as Item[];
}

function descriptionOf(items: Item[], label: string): string | undefined {
  return items.find((item) => item.label === label)?.description;
}

describe('account usage in the editor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetSubsystemHealthForTests();
    getTokenCounter().reset();
    vi.mocked(getAccountToken).mockResolvedValue('account-token');
    vi.mocked(fetchAccountIdentity).mockResolvedValue(IDENTITY);
    vi.mocked(fetchTierInfo).mockResolvedValue(TIER_INFO);
    vi.mocked(fetchUsageHistory).mockResolvedValue({ kind: 'ready', history: HISTORY });
  });

  it('states every plan window as a share used, and only the bought balance in credits', async () => {
    const handlers = registerHandlers(new ExtensionContext());

    await handlers.get('agi-workforce.showAccountUsage')?.();

    const items = lastQuickPickItems();
    const labels = items.map((item) => item.label);
    expect(labels).toContain('Ultra plan usage');
    expect(labels).toContain('$(pulse) Current session: 1% used');
    expect(labels).toContain('$(pulse) Proprietary models: 100% used');
    expect(labels.filter((label) => label.startsWith('$(pulse)'))).not.toContainEqual(
      expect.stringMatching(/credit/i),
    );
    expect(labels).toContain(
      `$(credit-card) Credits: ${formatCredits(creditsFromCents(TIER_INFO.creditBalanceCents!))}`,
    );
    expect(descriptionOf(items, '$(graph) Total: 812.5 credits')).toBe('42 requests');
    expect(labels).toContain('$(sync) 2 turns are still settling and not counted yet');
    for (const item of items) {
      expect(`${item.label} ${item.description ?? ''}`).not.toMatch(DOLLAR_AMOUNT);
    }
  });

  it('shows request counts, never "null", when nothing was billed in credits', async () => {
    vi.mocked(fetchUsageHistory).mockResolvedValue({
      kind: 'ready',
      history: {
        ...HISTORY,
        totals: { requests: 2, credits: 0 },
        periods: [{ start: '2026-09-26T00:00:00.000Z', requests: 2, credits: 0 }],
        byWorkload: [{ key: 'chat', label: null, requests: 2, credits: 0 }],
        byModel: [{ key: MODEL.id, label: null, requests: 2, credits: 0 }],
        freshness: { unsettledRequests: 0 },
      },
    });
    const handlers = registerHandlers(new ExtensionContext());

    await handlers.get('agi-workforce.showAccountUsage')?.();

    const items = lastQuickPickItems();
    expect(items.map((item) => item.label)).toContain('$(graph) 2 requests');
    for (const item of items) {
      expect(`${item.label} ${item.description ?? ''}`).not.toContain('null');
    }
  });

  it("shows the agent's account, not the editor's, when the two disagree (VSCODE-EDITOR-CLI-ACCOUNT-MISMATCH-01)", async () => {
    const presence = vi.spyOn(accountAccess, 'resolveAccountPresence').mockResolvedValue({
      signedIn: true,
      source: 'cli',
      cli: { signedIn: true, email: 'b@example.test', tier: 'premium' },
      mismatch: { editor: 'ada@example.com', cli: 'b@example.test' },
    } as never);
    try {
      const handlers = registerHandlers(new ExtensionContext());

      await handlers.get('agi-workforce.showAccountUsage')?.();

      const items = lastQuickPickItems();
      const text = items.map((item) => `${item.label} ${item.description ?? ''}`).join('\n');
      expect(text).toContain('b@example.test');
      expect(text).not.toContain('ada@example.com');
      expect(text).not.toContain('Ada Lovelace');
      expect(descriptionOf(items, '$(verified-filled) AGI Cloud connected')).toContain(
        'b@example.test',
      );
    } finally {
      presence.mockRestore();
    }
  });

  it('shows a signed-out person no BYOK quota rows, only the sign-in', async () => {
    vi.mocked(getAccountToken).mockResolvedValue(undefined);
    vi.mocked(fetchTierInfo).mockResolvedValue(null as never);
    const handlers = registerHandlers(new ExtensionContext());

    await handlers.get('agi-workforce.showAccountUsage')?.();

    const calls = vi.mocked(vscode.window.showQuickPick).mock.calls;
    const items = (calls.at(-1)?.[0] ?? []) as Item[];
    for (const item of items) {
      expect(`${item.label} ${item.description ?? ''}`).not.toMatch(
        /BYOK|your key|Your provider bills/i,
      );
    }
    expect((calls.at(-1)?.[1] as vscode.QuickPickOptions | undefined)?.title).toBe(
      'AGI Code, Account & Usage',
    );
  });

  it('keeps the billed credits row for a plan account whose turns all ran on the plan', async () => {
    const counter = getTokenCounter();
    counter.addMeasuredUsage(500_000, 100_000, true);
    counter.recordBilledRequest(12);
    const handlers = registerHandlers(new ExtensionContext());

    await handlers.get('agi-workforce.showAccountUsage')?.();

    const labels = lastQuickPickItems().map((item) => item.label);
    expect(labels).toContain('Session usage');
    expect(labels).toContain('$(credit-card) Billed this session');
    expect(labels).not.toContain('$(graph) Total tokens');
    expect(labels).not.toContain('$(request-changes) Requests this session');
  });

  it('breaks settled credits down by product area before the model breakdown', async () => {
    const handlers = registerHandlers(new ExtensionContext());

    await handlers.get('agi-workforce.showAccountUsage')?.();

    const items = lastQuickPickItems();
    const labels = items.map((item) => item.label);
    const productArea = labels.indexOf('By product area');
    const byModel = labels.indexOf('By model');
    expect(productArea).toBeGreaterThan(-1);
    expect(byModel).toBeGreaterThan(productArea);
    expect(labels.slice(productArea + 1, byModel)).toEqual([
      `$(briefcase) ${usageWorkloadLabel('chat')}`,
      `$(briefcase) ${usageWorkloadLabel('code')}`,
    ]);
    expect(descriptionOf(items, `$(briefcase) ${usageWorkloadLabel('code')}`)).toBe(
      '312.5 credits · 12 requests',
    );
    expect(descriptionOf(items, `$(symbol-namespace) ${modelDisplayLabel(MODEL.id)}`)).toBe(
      '812.5 credits · 42 requests',
    );
  });

  it('says why the history is missing instead of showing an empty breakdown', async () => {
    vi.mocked(fetchUsageHistory).mockResolvedValue({
      kind: 'unavailable',
      reason: 'AGI Cloud returned usage history this editor cannot read.',
    });
    const handlers = registerHandlers(new ExtensionContext());

    await handlers.get('agi-workforce.showAccountUsage')?.();

    const items = lastQuickPickItems();
    expect(descriptionOf(items, '$(warning) Usage history unavailable')).toBe(
      'AGI Cloud returned usage history this editor cannot read.',
    );
    expect(items.map((item) => item.label)).not.toContain('By product area');
  });

  it('opens the plan comparison from the account menu', async () => {
    const handlers = registerHandlers(new ExtensionContext());
    vi.mocked(vscode.window.showQuickPick).mockImplementationOnce((async (items: Item[]) =>
      items.find((item) => item.action === 'compare-plans')) as never);

    await handlers.get('agi-workforce.showAccountUsage')?.();

    expect(vscode.commands.executeCommand).toHaveBeenCalledWith('agi-workforce.comparePlans');
  });

  it('offers a Free account only the upgrade, with no meters, credits or history', async () => {
    vi.mocked(fetchAccountIdentity).mockResolvedValue({
      ...IDENTITY,
      planName: 'Free',
      tier: 'free',
      subscriptionSource: 'none',
    });
    vi.mocked(fetchTierInfo).mockResolvedValue({ ...TIER_INFO, tier: 'free' });
    const handlers = registerHandlers(new ExtensionContext());
    vi.mocked(vscode.window.showQuickPick).mockImplementationOnce((async (items: Item[]) =>
      items.find((item) => item.action === 'upgrade')) as never);

    await handlers.get('agi-workforce.showAccountUsage')?.();

    const labels = lastQuickPickItems().map((item) => item.label);
    expect(labels).toContain('$(rocket) Upgrade for more models and features');
    for (const label of labels) {
      expect(label).not.toMatch(/credits|Credits|tokens|Requests this session|plan usage/u);
    }
    expect(labels).not.toContain('$(add) Add credits');
    expect(labels).not.toContain('$(list-unordered) Compare plans');
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith('agi-workforce.openUpgrade');
  });
});

describe('compare plans command', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetSubsystemHealthForTests();
    vi.mocked(fetchAccountIdentity).mockResolvedValue(IDENTITY);
  });

  it("titles the picker with the account's plan and offers only plans above it", async () => {
    const handlers = registerHandlers(new ExtensionContext());

    await handlers.get('agi-workforce.comparePlans')?.();

    const items = lastQuickPickItems();
    expect(items.some((item) => item.label.startsWith('$(check)'))).toBe(false);
    expect(items.find((item) => item.label === 'Enterprise')?.detail).toBe(
      `${BILLING_PLAN_CAPABILITY_LABELS.team_admin}, ${BILLING_PLAN_CAPABILITY_LABELS.enterprise_controls}`,
    );
    for (const plan of ['free', 'premium', 'max', 'ultra'] as const) {
      expect(items.some((item) => item.label === BILLING_PLAN_PRICING[plan].label)).toBe(false);
    }
  });

  it('falls back to the cached plan when the account cannot be read', async () => {
    vi.mocked(fetchAccountIdentity).mockResolvedValue(undefined);
    const context = new ExtensionContext();
    await context.globalState.update('tierStatus.cachedTier', 'premium');
    const handlers = registerHandlers(context);

    await handlers.get('agi-workforce.comparePlans')?.();

    const labels = lastQuickPickItems().map((item) => item.label);
    expect(labels).toContain(BILLING_PLAN_PRICING.max.label);
    expect(labels).not.toContain(BILLING_PLAN_PRICING.premium.label);
    expect(labels).not.toContain(BILLING_PLAN_PRICING.free.label);
    expect(vi.mocked(vscode.window.showQuickPick).mock.lastCall?.[1]).toMatchObject({
      title: expect.stringContaining(BILLING_PLAN_PRICING.premium.label),
    });
  });

  it('opens web pricing for prices and checkout', async () => {
    const handlers = registerHandlers(new ExtensionContext());
    vi.mocked(vscode.window.showQuickPick).mockImplementationOnce((async (items: Item[]) =>
      items.find((item) => item.label.endsWith('Compare prices and upgrade on Web'))) as never);

    await handlers.get('agi-workforce.comparePlans')?.();

    expect(vi.mocked(vscode.env.openExternal).mock.calls[0]?.[0].toString()).toBe(
      `${getCloudWebOrigin()}/pricing?from=vscode-extension-plans`,
    );
  });
});

describe('signing in as another account', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetSubsystemHealthForTests();
  });

  it("never shows the previous account's plan when the first plan read fails", async () => {
    const context = new ExtensionContext();
    await context.globalState.update('tierStatus.cachedTier', 'max');
    await context.globalState.update('tierStatus.cachedAtMs', Date.now());
    await context.secrets.store('agiWorkforce.accountToken', 'second-account-token');
    vi.mocked(signIn).mockResolvedValue(true);
    vi.mocked(fetchTierInfo).mockResolvedValue(undefined);
    const handlers = registerHandlers(context);

    await handlers.get('agi-workforce.signIn')?.();

    expect(fetchTierInfo).toHaveBeenCalled();
    expect(cachedAccountTier(context as unknown as vscode.ExtensionContext)).toBeUndefined();
  });
});
