import { describe, expect, it, vi } from 'vitest';
import { TOOL_ACTION_CLASSES, type ToolActionClass } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import { resolveToolMetadata } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import { actionClassHasSideEffect, replyMayRepeatAChange } from '../reply-changes';

const READ = 'mcp__gmail__search_threads';
const SEND = 'mcp__gmail__send_draft';
const RUN_CODE = 'execute_code';
const UNDECLARED = 'mcp__linear__create_issue';

/** The server's own envelope for a call the connector refused before any dial. */
function authorizationRequired(connectorId: string, toolName: string): string {
  return JSON.stringify({
    agi_connector_authorization_required: true,
    connectorId,
    connectorName: 'Linear',
    toolName,
    reason: 'not_connected',
    connectUrl: null,
    scopes: [],
    message: 'Linear is not connected for this account.',
  });
}

const LINEAR_REFUSED = authorizationRequired('linear', 'create_issue');

describe('which action classes count as a change', () => {
  /**
   * Every class the contract declares has to be listed here on purpose: a new
   * class fails this test until someone decides whether re-running it is safe.
   */
  const DECIDED: Record<ToolActionClass, boolean> = {
    read: false,
    write: true,
    delete: true,
    execute: true,
    external_send: true,
  };

  it('classifies every action class in the contract on purpose', () => {
    expect([...TOOL_ACTION_CLASSES].sort()).toEqual(Object.keys(DECIDED).sort());
    for (const actionClass of TOOL_ACTION_CLASSES) {
      expect(actionClassHasSideEffect(actionClass)).toBe(DECIDED[actionClass]);
    }
  });

  it('reads the effect from the tool metadata, not the name', () => {
    expect(resolveToolMetadata(READ).actionClass).toBe('read');
    expect(resolveToolMetadata(SEND).actionClass).toBe('external_send');
    expect(resolveToolMetadata(RUN_CODE).actionClass).toBe('execute');
    expect(resolveToolMetadata(UNDECLARED).actionClass).toBe('write');
  });
});

describe('replyMayRepeatAChange', () => {
  it('lets a reply that ran no tool continue, as under the offer card', () => {
    expect(replyMayRepeatAChange({ artifactDerivation: 'explicit-v1' })).toBe(false);
  });

  it('lets a reply that only read continue', () => {
    expect(replyMayRepeatAChange({ tools: [{ name: READ, status: 'completed' }] })).toBe(false);
  });

  it('holds a reply that sent something outward', () => {
    expect(
      replyMayRepeatAChange({
        tools: [
          { name: SEND, status: 'completed' },
          { name: UNDECLARED, status: 'failed', result: LINEAR_REFUSED },
        ],
      }),
    ).toBe(true);
  });

  it('holds a reply that ran code or a command before it stopped', () => {
    expect(
      replyMayRepeatAChange({
        tools: [
          { name: RUN_CODE, status: 'completed', result: 'ok' },
          { name: UNDECLARED, status: 'failed', result: LINEAR_REFUSED },
        ],
      }),
    ).toBe(true);
  });

  it('holds a reply whose earlier step recorded only in the activity log changed something', () => {
    expect(
      replyMayRepeatAChange({
        agentActivity: {
          entries: [
            { kind: 'tool', name: SEND, status: 'completed' },
            { kind: 'tool', name: UNDECLARED, status: 'failed', output: LINEAR_REFUSED },
          ],
        },
      }),
    ).toBe(true);
  });

  it('does not count the call the connector refused for lack of authorization, which never ran', () => {
    expect(
      replyMayRepeatAChange({
        tools: [{ name: UNDECLARED, status: 'failed', result: LINEAR_REFUSED }],
      }),
    ).toBe(false);
    expect(
      replyMayRepeatAChange({
        agentActivity: {
          entries: [{ kind: 'tool', name: UNDECLARED, status: 'failed', output: LINEAR_REFUSED }],
        },
      }),
    ).toBe(false);
  });

  it('counts a write whose output only echoes the authorization marker', () => {
    const echoed = `created the issue; the page said ${LINEAR_REFUSED}`;
    expect(
      replyMayRepeatAChange({ tools: [{ name: UNDECLARED, status: 'completed', result: echoed }] }),
    ).toBe(true);
    expect(
      replyMayRepeatAChange({
        tools: [{ name: UNDECLARED, status: 'completed', result: LINEAR_REFUSED }],
      }),
    ).toBe(true);
    expect(
      replyMayRepeatAChange({
        tools: [
          {
            name: UNDECLARED,
            status: 'failed',
            result: authorizationRequired('github', 'create_issue'),
          },
        ],
      }),
    ).toBe(true);
  });

  it('does not count a call the person rejected', () => {
    expect(
      replyMayRepeatAChange({ tools: [{ name: SEND, status: 'failed', approved: false }] }),
    ).toBe(false);
  });

  it('counts a tool with no declared metadata as a change', () => {
    expect(replyMayRepeatAChange({ tools: [{ name: UNDECLARED, status: 'completed' }] })).toBe(
      true,
    );
  });

  it('holds a reply that recorded tool use but kept no call detail', () => {
    expect(
      replyMayRepeatAChange({ toolInvocations: { observed: true, offered: [], evidenced: [] } }),
    ).toBe(true);
    expect(
      replyMayRepeatAChange({
        toolInvocations: { observed: false, offered: [], evidenced: ['searchResults'] },
      }),
    ).toBe(true);
    expect(
      replyMayRepeatAChange({
        toolInvocations: { observed: false, offered: ['web_search'], evidenced: [] },
      }),
    ).toBe(false);
  });

  it('fails toward asking when the stored reply cannot be read', () => {
    expect(replyMayRepeatAChange(null)).toBe(true);
    expect(replyMayRepeatAChange(undefined)).toBe(true);
    expect(replyMayRepeatAChange({ tools: 'broken' })).toBe(true);
    expect(replyMayRepeatAChange({ tools: [{ status: 'completed' }] })).toBe(true);
    expect(replyMayRepeatAChange({ agentActivity: { entries: 'broken' } })).toBe(true);
  });
});
