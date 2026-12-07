import 'server-only';

import { CONNECTOR_AUTHORIZATION_REQUIRED_KEY } from '@agiworkforce/types';

import { resolveToolMetadata } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';

/**
 * Whether re-running a reply could repeat something it already changed. Read
 * before a reply continues on its own after a connector is connected: a call
 * that wrote, deleted or sent something outward, possibly under a "this chat"
 * or "always" grant, would run again without anyone pressing anything, so such
 * a reply waits for the person's own Retry instead.
 *
 * The effect comes from the tool metadata's own classification, never from
 * the name. A tool with no declared metadata resolves to an irreversible
 * write, and metadata that cannot be read counts as a change: both fail
 * toward asking.
 */

const CHANGING_ACTIONS: ReadonlySet<string> = new Set(['write', 'delete', 'external_send']);

interface StoredToolCall {
  name: string;
  /** Proven never to have run: the connector refused before any dial. */
  neverRan: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function carriesAuthorizationRequired(value: unknown): boolean {
  if (typeof value === 'string') return value.includes(CONNECTOR_AUTHORIZATION_REQUIRED_KEY);
  if (isRecord(value)) return value[CONNECTOR_AUTHORIZATION_REQUIRED_KEY] === true;
  return false;
}

function storedToolCalls(metadata: Record<string, unknown>): StoredToolCall[] | null {
  const calls: StoredToolCall[] = [];
  const tools = metadata['tools'];
  if (tools !== undefined) {
    if (!Array.isArray(tools)) return null;
    for (const tool of tools) {
      if (!isRecord(tool) || typeof tool['name'] !== 'string') return null;
      calls.push({
        name: tool['name'],
        neverRan:
          tool['approved'] === false ||
          carriesAuthorizationRequired(tool['result']) ||
          carriesAuthorizationRequired(tool['error']),
      });
    }
  }
  const activity = metadata['agentActivity'];
  if (activity !== undefined) {
    if (!isRecord(activity) || !Array.isArray(activity['entries'])) return null;
    for (const entry of activity['entries']) {
      if (!isRecord(entry) || entry['kind'] !== 'tool') continue;
      if (typeof entry['name'] !== 'string') return null;
      calls.push({
        name: entry['name'],
        neverRan:
          entry['unavailable'] === true ||
          carriesAuthorizationRequired(entry['output']) ||
          carriesAuthorizationRequired(entry['error']),
      });
    }
  }
  return calls;
}

export function replyMayRepeatAChange(metadata: unknown): boolean {
  if (!isRecord(metadata)) return true;
  const calls = storedToolCalls(metadata);
  if (calls === null) return true;
  return calls.some(
    (call) => !call.neverRan && CHANGING_ACTIONS.has(resolveToolMetadata(call.name).actionClass),
  );
}
