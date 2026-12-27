import { beforeEach, describe, expect, it, vi } from 'vitest';

type ToolApprovalPolicyModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy');
type ConnectorCapabilityModule = typeof import('@/lib/connectors/connector-capability');
type ConnectorPolicyServiceModule = typeof import('@/lib/services/connector-policy-service');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  readKillSwitchGate: vi.fn(),
}));

vi.mock('@/lib/feature-flags/capability-gate', () => ({
  assertCapabilityAvailable: vi.fn(),
  readKillSwitchGate: mocks.readKillSwitchGate,
}));
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<ConnectorCapabilityModule>()),
  connectorsAllowedWithoutRequest: vi.fn(async () => false),
}));
vi.mock('@/lib/services/connector-policy-service', async (importOriginal) => ({
  ...(await importOriginal<ConnectorPolicyServiceModule>()),
  readWorkspaceWebDomainPolicy: vi.fn(async () => null),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy', async (importOriginal) => ({
  ...(await importOriginal<ToolApprovalPolicyModule>()),
  loadToolApprovalPolicy: vi.fn(async () => 'autonomous'),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { requireProviderDefaultModel } from '@agiworkforce/types';
import type { KillSwitchCapability } from '@/lib/feature-flags/kill-switches';
import { buildScheduledToolPlan, unattendedKillSwitchSubject } from '../scheduled-agent-executor';
type LoggerModule = typeof import('@/lib/logger');

const MODEL = requireProviderDefaultModel('anthropic');
const SUBJECT = unattendedKillSwitchSubject({
  userId: 'user-owner',
  organizationId: null,
  plan: 'premium',
});

function gate(closed: readonly KillSwitchCapability[], tenantLockedDown = false) {
  return {
    capabilityAllowed: (capability: KillSwitchCapability) => !closed.includes(capability),
    modelAllowed: () => true,
    providerAllowed: () => true,
    routeAllowed: () => true,
    tenantLockedDown,
    closedCapabilities: [...closed],
  };
}

type Settings = () => Promise<Array<{ settings: unknown }>>;

function plan(settings: Settings = async () => []) {
  return buildScheduledToolPlan({
    db: { query: settings } as never,
    userId: 'user-owner',
    organizationId: null,
    planTier: 'premium',
    provider: 'anthropic',
    model: MODEL,
    webAllowed: true,
    connectors: null,
    killSwitchSubject: SUBJECT,
  });
}

beforeEach(() => {
  mocks.readKillSwitchGate.mockReset().mockResolvedValue(gate([]));
});

describe('Lockdown mode of the account', () => {
  it('takes every tool away from a run nobody watches', async () => {
    const locked = await plan(async () => [{ settings: { lockdown: { enabled: true } } }]);
    expect(locked).toMatchObject({ tools: [], mcpTools: [] });
  });

  it('counts as on when it cannot be read', async () => {
    const unknown = await plan(async () => {
      throw new Error('The database is away');
    });
    expect(unknown.tools).toEqual([]);
  });
});

describe('the operator switches on a scheduled run’s provider-hosted tools (S-F57)', () => {
  it('offers web search and fetch while the switch is open', async () => {
    const result = await plan();

    expect(mocks.readKillSwitchGate).toHaveBeenCalledWith(SUBJECT);
    expect(result.webSearch).toBe(true);
    expect(result.webFetch).toBe(true);
    expect(result.codeExecution).toBe(true);
  });

  it('offers no search or fetch once web search is switched off', async () => {
    mocks.readKillSwitchGate.mockResolvedValue(gate(['canUseWebSearch']));

    const result = await plan();

    expect(result.webSearch).toBe(false);
    expect(result.webFetch).toBe(false);
    expect(result.withheldTools).toEqual([]);
  });

  it('offers no code once cloud execution is switched off', async () => {
    mocks.readKillSwitchGate.mockResolvedValue(gate(['canUseCloudExecution']));

    const result = await plan();

    expect(result.codeExecution).toBe(false);
    expect(result.webSearch).toBe(true);
  });

  it('offers neither while the workspace is locked down or the switches cannot be read', async () => {
    mocks.readKillSwitchGate.mockResolvedValue(gate([], true));
    const lockedDown = await plan();
    mocks.readKillSwitchGate.mockRejectedValue(new Error('flag store down'));
    const unreadable = await plan();

    for (const result of [lockedDown, unreadable]) {
      expect(result.webSearch).toBe(false);
      expect(result.webFetch).toBe(false);
      expect(result.codeExecution).toBe(false);
    }
  });
});
