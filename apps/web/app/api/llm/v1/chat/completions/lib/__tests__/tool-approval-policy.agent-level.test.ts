import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const organizations = vi.hoisted(() => ({
  resolveGoverningOrganizationIds: vi.fn(),
  readOrganizationPolicy: vi.fn(),
}));

vi.mock('@/lib/services/governing-organizations', () => ({
  resolveGoverningOrganizationIds: organizations.resolveGoverningOrganizationIds,
}));
vi.mock('@/lib/services/organization-policy-service', async (importOriginal) => ({
  ...(await importOriginal<OrganizationPolicyServiceModule>()),
  readOrganizationPolicy: organizations.readOrganizationPolicy,
}));

import { resolveToolCallGate } from '../tool-call-gate';
import {
  agentToolApprovalContext,
  loadToolApprovalPolicy,
  strictestToolApprovalPolicy,
  withAgentToolApprovalLevel,
} from '../tool-approval-policy';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';

type LoggerModule = typeof import('@/lib/logger');
type OrganizationPolicyServiceModule = typeof import('@/lib/services/organization-policy-service');

function dbWithStoredPolicy(defaultPolicy: ToolApprovalPolicy): DatabaseAdapter {
  const query = vi.fn(async (sql: string) =>
    sql.includes('user_settings') ? [{ settings: { 'tool-approvals': { defaultPolicy } } }] : [],
  );
  return { query } as unknown as DatabaseAdapter;
}

function permitAutonomy(permitted: boolean): void {
  organizations.resolveGoverningOrganizationIds.mockResolvedValue(['org_1']);
  organizations.readOrganizationPolicy.mockResolvedValue({
    metadata: permitted ? {} : { allowAutonomousToolApprovals: false },
  });
}

function asksFor(
  qualifiedName: string,
  toolApprovalPolicy: ToolApprovalPolicy,
  unattended: boolean,
): boolean {
  return (
    resolveToolCallGate(
      { qualifiedName, savedLevel: undefined, batchIntroducesUntrustedContent: false },
      {
        approvalMode: 'manual',
        toolApprovalPolicy,
        unattended,
        deviceHostPresent: false,
        cloudHostPresent: false,
        untrustedContentInContext: false,
        sensitiveSourceAvailable: false,
      },
    ).verdict !== 'allow'
  );
}

describe('strictestToolApprovalPolicy', () => {
  it('orders Ask every time over Ask before changes over Act within limits', () => {
    expect(strictestToolApprovalPolicy('autonomous', 'ask_every_time')).toBe('ask_every_time');
    expect(strictestToolApprovalPolicy('autonomous', 'auto_approve_read_only')).toBe(
      'auto_approve_read_only',
    );
    expect(strictestToolApprovalPolicy('auto_approve_read_only', 'ask_every_time')).toBe(
      'ask_every_time',
    );
    expect(strictestToolApprovalPolicy('autonomous', 'autonomous')).toBe('autonomous');
  });
});

describe('the agent level only tightens the account level', () => {
  beforeEach(() => {
    organizations.resolveGoverningOrganizationIds.mockReset();
    organizations.readOrganizationPolicy.mockReset();
    permitAutonomy(true);
  });

  it('asks for a tool the account would run when the agent is at Ask every time', async () => {
    const account = await loadToolApprovalPolicy(dbWithStoredPolicy('autonomous'), 'user_1');
    const effective = await loadToolApprovalPolicy(dbWithStoredPolicy('autonomous'), 'user_1', {
      agentPolicy: 'ask_every_time',
      attendance: 'attended',
    });

    expect(asksFor('web_search', account, false)).toBe(false);
    expect(effective).toBe('ask_every_time');
    expect(asksFor('web_search', effective, false)).toBe(true);
  });

  it('asks a member at Ask every time before every tool of a shared agent at Act within limits', async () => {
    const effective = await loadToolApprovalPolicy(
      dbWithStoredPolicy('ask_every_time'),
      'member_1',
      { agentPolicy: 'autonomous', attendance: 'attended' },
    );

    expect(effective).toBe('ask_every_time');
    for (const tool of ['web_search', 'search_maps', 'write_file', 'save_memory']) {
      expect(asksFor(tool, effective, false)).toBe(true);
    }
  });

  it('asks before a change in an unattended run when the agent level is unset', async () => {
    const effective = await loadToolApprovalPolicy(dbWithStoredPolicy('autonomous'), 'user_1', {
      agentPolicy: null,
      attendance: 'unattended',
    });

    expect(effective).toBe('auto_approve_read_only');
    expect(asksFor('write_file', effective, true)).toBe(true);
    expect(asksFor('save_memory', effective, true)).toBe(true);
  });

  it('runs an allowed action in an unattended run without a prompt', async () => {
    const effective = await loadToolApprovalPolicy(dbWithStoredPolicy('autonomous'), 'user_1', {
      agentPolicy: undefined,
      attendance: 'unattended',
    });

    expect(asksFor('web_search', effective, true)).toBe(false);
  });

  it('does not ask in an attended turn when the agent level is unset', async () => {
    const effective = await loadToolApprovalPolicy(dbWithStoredPolicy('autonomous'), 'user_1', {
      agentPolicy: null,
      attendance: 'attended',
    });

    expect(effective).toBe('autonomous');
    expect(asksFor('write_file', effective, false)).toBe(false);
  });

  it('lets unattended work act on changes only at an explicit Act within limits', async () => {
    const effective = await loadToolApprovalPolicy(dbWithStoredPolicy('autonomous'), 'user_1', {
      agentPolicy: 'autonomous',
      attendance: 'unattended',
    });

    expect(effective).toBe('autonomous');
    expect(asksFor('write_file', effective, true)).toBe(false);
  });

  it('keeps an explicit Act within limits under the workspace ceiling', async () => {
    permitAutonomy(false);

    const effective = await loadToolApprovalPolicy(dbWithStoredPolicy('autonomous'), 'user_1', {
      agentPolicy: 'autonomous',
      attendance: 'unattended',
    });

    expect(effective).toBe('ask_every_time');
  });

  it('fails closed when the account level cannot be read', async () => {
    const db = {
      query: vi.fn(async () => {
        throw new Error('database unavailable');
      }),
    } as unknown as DatabaseAdapter;

    await expect(
      loadToolApprovalPolicy(db, 'user_1', { agentPolicy: 'autonomous', attendance: 'attended' }),
    ).resolves.toBe('ask_every_time');
  });
});

describe('a policy the turn already loaded', () => {
  it('is capped by the agent bound to the turn', () => {
    const agentTurn = { approvalPolicy: 'ask_every_time' as const };

    expect(
      withAgentToolApprovalLevel('autonomous', agentToolApprovalContext(agentTurn, 'attended')),
    ).toBe('ask_every_time');
  });

  it('is left at the account level on a turn with no agent', () => {
    expect(
      withAgentToolApprovalLevel('autonomous', agentToolApprovalContext(null, 'attended')),
    ).toBe('autonomous');
  });

  it('reads an agent with no level as unset', () => {
    expect(
      withAgentToolApprovalLevel(
        'autonomous',
        agentToolApprovalContext({ approvalPolicy: null }, 'unattended'),
      ),
    ).toBe('auto_approve_read_only');
  });
});
