import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  decisionTimeConnectorLevel,
  type ConnectorToolPermissions,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { resolveToolCallGate } from '@/app/api/llm/v1/chat/completions/lib/tool-call-gate';
import { toolRiskTier } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import { withRunTaskToolGrants } from '../cloud-agent-run-task-grants';

const SEND = 'mcp__gmail__send_email';
const WRITE = 'write_file';
const UNDECLARED = 'mcp__fixtureserver__mutate_fixture_record';

function saved(levels: Record<string, 'allow' | 'ask' | 'deny'>): ConnectorToolPermissions {
  return {
    ...EMPTY_CONNECTOR_TOOL_PERMISSIONS,
    levelFor: (name) => levels[name],
    isDenied: (name) => levels[name] === 'deny',
  };
}

function verdict(
  permissions: ConnectorToolPermissions,
  qualifiedName: string,
  toolApprovalPolicy: ToolApprovalPolicy,
  trust: { untrusted: boolean; sensitive: boolean } = { untrusted: false, sensitive: false },
) {
  return resolveToolCallGate(
    {
      qualifiedName,
      savedLevel: decisionTimeConnectorLevel(
        permissions,
        qualifiedName,
        toolRiskTier(qualifiedName),
      ),
      batchIntroducesUntrustedContent: false,
    },
    {
      approvalMode: 'manual',
      toolApprovalPolicy,
      unattended: false,
      deviceHostPresent: false,
      cloudHostPresent: false,
      untrustedContentInContext: trust.untrusted,
      sensitiveSourceAvailable: trust.sensitive,
    },
  ).verdict;
}

describe('Allow for this task', () => {
  it('lets a later call of the granted tool in the run go ahead', () => {
    const permissions = withRunTaskToolGrants(
      EMPTY_CONNECTOR_TOOL_PERMISSIONS,
      new Set([WRITE]),
      'auto_approve_read_only',
    );
    expect(verdict(EMPTY_CONNECTOR_TOOL_PERMISSIONS, WRITE, 'auto_approve_read_only')).toBe('ask');
    expect(verdict(permissions, WRITE, 'auto_approve_read_only')).toBe('allow');
  });

  it('covers only the granted tool', () => {
    const permissions = withRunTaskToolGrants(
      EMPTY_CONNECTOR_TOOL_PERMISSIONS,
      new Set([WRITE]),
      'auto_approve_read_only',
    );
    expect(verdict(permissions, 'edit_file', 'auto_approve_read_only')).toBe('ask');
  });

  it('never widens past Ask every time', () => {
    const permissions = withRunTaskToolGrants(
      EMPTY_CONNECTOR_TOOL_PERMISSIONS,
      new Set([WRITE]),
      'ask_every_time',
    );
    expect(verdict(permissions, WRITE, 'ask_every_time')).toBe('ask');
  });

  it('never covers a critical tool', () => {
    const permissions = withRunTaskToolGrants(
      EMPTY_CONNECTOR_TOOL_PERMISSIONS,
      new Set(['delete_file']),
      'autonomous',
    );
    expect(verdict(permissions, 'delete_file', 'autonomous')).toBe('ask');
  });

  it('never covers a step on the person’s own computer', () => {
    const permissions = withRunTaskToolGrants(
      EMPTY_CONNECTOR_TOOL_PERMISSIONS,
      new Set(['device_click']),
      'autonomous',
    );
    expect(permissions.levelFor('device_click')).toBeUndefined();
  });

  it('leaves a saved Block, a saved Ask and an injection escalation in force', () => {
    const permissions = withRunTaskToolGrants(
      saved({ [SEND]: 'ask', [WRITE]: 'deny' }),
      new Set([SEND, WRITE, UNDECLARED]),
      'autonomous',
    );
    expect(verdict(permissions, WRITE, 'autonomous')).toBe('deny');
    expect(verdict(permissions, SEND, 'autonomous')).toBe('ask');
    expect(
      verdict(permissions, UNDECLARED, 'autonomous', { untrusted: true, sensitive: true }),
    ).toBe('ask');
    expect(verdict(permissions, UNDECLARED, 'autonomous')).toBe('allow');
  });
});
