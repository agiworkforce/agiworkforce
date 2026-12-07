import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { resolveToolMetadata } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import { replyMayRepeatAChange } from '../reply-changes';

const READ = 'mcp__gmail__search_threads';
const SEND = 'mcp__gmail__send_draft';
const UNDECLARED = 'mcp__linear__create_issue';
const AUTH_REQUIRED = JSON.stringify({
  agi_connector_authorization_required: true,
  connectorId: 'linear',
  reason: 'not_connected',
});

describe('replyMayRepeatAChange', () => {
  it('reads the effect from the tool metadata, not the name', () => {
    expect(resolveToolMetadata(READ).actionClass).toBe('read');
    expect(resolveToolMetadata(SEND).actionClass).toBe('external_send');
    expect(resolveToolMetadata(UNDECLARED).actionClass).toBe('write');
  });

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
          { name: UNDECLARED, status: 'failed', result: AUTH_REQUIRED },
        ],
      }),
    ).toBe(true);
  });

  it('holds a reply whose earlier step recorded only in the activity log wrote something', () => {
    expect(
      replyMayRepeatAChange({
        agentActivity: {
          entries: [
            { kind: 'tool', name: SEND, status: 'completed' },
            { kind: 'tool', name: UNDECLARED, status: 'failed', error: AUTH_REQUIRED },
          ],
        },
      }),
    ).toBe(true);
  });

  it('does not count the call the connector refused for lack of authorization, which never ran', () => {
    expect(
      replyMayRepeatAChange({
        tools: [{ name: UNDECLARED, status: 'failed', result: AUTH_REQUIRED }],
      }),
    ).toBe(false);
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

  it('fails toward asking when the stored reply cannot be read', () => {
    expect(replyMayRepeatAChange(null)).toBe(true);
    expect(replyMayRepeatAChange({ tools: 'broken' })).toBe(true);
    expect(replyMayRepeatAChange({ tools: [{ status: 'completed' }] })).toBe(true);
    expect(replyMayRepeatAChange({ agentActivity: { entries: 'broken' } })).toBe(true);
  });
});
