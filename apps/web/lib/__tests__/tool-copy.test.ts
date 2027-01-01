import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { PLATFORM_TOOL_APPROVAL_SOURCE } from '../tool-approval-view';
import { humanizeToolName } from '@/features/chat/components/messages/ToolTimeline';
import { TOOL_COPY, readableToolName } from '../tool-copy';

const INTERNAL_NAME = /_/u;

describe('the name of a tool as people read it', () => {
  it('is written for every built-in tool', () => {
    expect(PLATFORM_TOOL_APPROVAL_SOURCE.toolNames.filter((name) => !TOOL_COPY[name])).toEqual([]);
  });

  it.each(PLATFORM_TOOL_APPROVAL_SOURCE.toolNames)('%s never shows its internal name', (name) => {
    expect(readableToolName(name)).not.toMatch(INTERNAL_NAME);
    expect(humanizeToolName(name)).not.toMatch(INTERNAL_NAME);
  });

  it('is the wording of the approval card', () => {
    expect(humanizeToolName('save_memory')).toBe('Save a memory');
    expect(humanizeToolName('forget_memory')).toBe('Forget memories');
  });

  it('keeps the live phrase of a running step', () => {
    expect(humanizeToolName('save_memory', undefined, undefined, 'Saving to memory')).toBe(
      'Saving to memory',
    );
  });

  it('names a connected app and what it was asked to do', () => {
    expect(readableToolName('mcp__github__create_issue')).toBe('Create Issue in GitHub');
  });

  it('offers a reconnect by the name of the app', () => {
    const name = 'mcp__google-calendar__agi_reconnect';
    expect(readableToolName(name)).toBe('Reconnect Google Calendar');
    expect(humanizeToolName(name)).toBe('Reconnect Google Calendar');
  });

  it('spells out a tool nobody wrote a name for', () => {
    expect(readableToolName('retired_tool')).toBe('Retired Tool');
  });
});
