import { beforeEach, describe, expect, it, vi } from 'vitest';

type ToolApprovalPolicyModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy');
type ConnectorCapabilityModule = typeof import('@/lib/connectors/connector-capability');
type ConnectorPolicyServiceModule = typeof import('@/lib/services/connector-policy-service');

vi.mock('server-only', () => ({}));

// The operator switches are open here; their effect on the plan has its own suite.
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  readKillSwitchGate: vi.fn(async () => ({
    capabilityAllowed: () => true,
    modelAllowed: () => true,
    providerAllowed: () => true,
    routeAllowed: () => true,
    tenantLockedDown: false,
    closedCapabilities: [],
  })),
}));

const mocks = vi.hoisted(() => ({
  approvalPolicy: vi.fn(async () => 'autonomous'),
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
  loadToolApprovalPolicy: mocks.approvalPolicy,
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { requireProviderDefaultModel } from '@agiworkforce/types';
import { buildScheduledToolPlan, unattendedKillSwitchSubject } from '../scheduled-agent-executor';
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const MODEL = requireProviderDefaultModel('anthropic');

function plan(untrustedContent: boolean) {
  return buildScheduledToolPlan({
    db: { query: async () => [] } as never,
    userId: 'user-owner',
    organizationId: null,
    planTier: 'premium',
    provider: 'anthropic',
    model: MODEL,
    webAllowed: true,
    connectors: null,
    untrustedContent,
    killSwitchSubject: unattendedKillSwitchSubject({
      userId: 'user-owner',
      organizationId: null,
      plan: 'premium',
    }),
  });
}

function toolNames(tools: readonly unknown[]): string[] {
  return tools.map((tool) => {
    const record = tool as { name?: string; function?: { name?: string } };
    return record.function?.name ?? record.name ?? '';
  });
}

beforeEach(() => {
  mocks.approvalPolicy.mockResolvedValue('autonomous');
});

describe('page fetch in a run started by an outside event', () => {
  it.each(['autonomous', 'auto_approve_read_only'] as const)(
    'gives a scheduled run under %s the provider page fetch',
    async (policy) => {
      mocks.approvalPolicy.mockResolvedValue(policy);
      const names = toolNames((await plan(false)).tools);
      expect(names).toContain('web_fetch');
      expect(names).not.toContain('url_fetch');
    },
  );

  it.each(['autonomous', 'auto_approve_read_only'] as const)(
    'gives a triggered run under %s the gated url_fetch instead',
    async (policy) => {
      mocks.approvalPolicy.mockResolvedValue(policy);
      const result = await plan(true);
      const names = toolNames(result.tools);
      expect(names).not.toContain('web_fetch');
      expect(names).toContain('url_fetch');
      expect(result.webFetch).toBe(true);
    },
  );
});
