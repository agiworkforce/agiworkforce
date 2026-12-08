import 'server-only';

import { readConnectorConnectRequest, type ToolActionClass } from '@agiworkforce/types';

import { resolveToolMetadata } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';

/**
 * Whether re-running a reply could repeat something it already did. Read
 * before a reply continues on its own after a connector is connected: a call
 * that wrote, deleted, ran code or a command, or sent something outward,
 * possibly under a "this chat" or "always" grant, would run again without
 * anyone pressing anything, so such a reply waits for the person's own Retry.
 *
 * The effect comes from the tool metadata's own classification, never from
 * the name: every action class but `read` has a side effect, so a class the
 * contract adds later counts as a change until someone decides otherwise. A
 * tool with no declared metadata resolves to an irreversible write. Metadata
 * that cannot be read, and a reply that recorded tool use without the calls,
 * count as a change: both fail toward asking.
 */

const SIDE_EFFECT_FREE_ACTIONS: ReadonlySet<ToolActionClass> = new Set<ToolActionClass>(['read']);

export function actionClassHasSideEffect(actionClass: ToolActionClass): boolean {
  return !SIDE_EFFECT_FREE_ACTIONS.has(actionClass);
}

interface StoredToolCall {
  name: string;
  /** Proven never to have run: rejected, never runnable, or refused for authorization. */
  neverRan: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Only the server's own authorization envelope proves a call never ran: a
 * failed result whose JSON is that envelope for this very tool, read by the
 * same strict parser the Connect card uses. A tool's output is untrusted and
 * can echo the marker, so a string that merely contains it proves nothing.
 */
function refusedForAuthorization(name: string, result: unknown, failed: boolean): boolean {
  return (
    typeof result === 'string' &&
    readConnectorConnectRequest({ qualifiedToolName: name, result, isError: failed }) !== null
  );
}

function storedToolCalls(metadata: Record<string, unknown>): StoredToolCall[] | null {
  const calls: StoredToolCall[] = [];
  const tools = metadata['tools'];
  if (tools !== undefined) {
    if (!Array.isArray(tools)) return null;
    for (const tool of tools) {
      if (!isRecord(tool) || typeof tool['name'] !== 'string') return null;
      const name = tool['name'];
      calls.push({
        name,
        neverRan:
          tool['approved'] === false ||
          refusedForAuthorization(name, tool['result'], tool['status'] === 'failed'),
      });
    }
  }
  const activity = metadata['agentActivity'];
  if (activity !== undefined) {
    if (!isRecord(activity) || !Array.isArray(activity['entries'])) return null;
    for (const entry of activity['entries']) {
      if (!isRecord(entry) || entry['kind'] !== 'tool') continue;
      if (typeof entry['name'] !== 'string') return null;
      const name = entry['name'];
      calls.push({
        name,
        neverRan:
          entry['unavailable'] === true ||
          refusedForAuthorization(name, entry['output'], entry['status'] === 'failed'),
      });
    }
  }
  return calls;
}

/** The server's record that this turn ran tools, kept even when the call list is not. */
function toolUseObserved(metadata: Record<string, unknown>): boolean {
  const invocations = metadata['toolInvocations'];
  if (!isRecord(invocations)) return false;
  const evidenced = invocations['evidenced'];
  return invocations['observed'] === true || (Array.isArray(evidenced) && evidenced.length > 0);
}

export function replyMayRepeatAChange(metadata: unknown): boolean {
  if (!isRecord(metadata)) return true;
  const calls = storedToolCalls(metadata);
  if (calls === null) return true;
  if (calls.length === 0) return toolUseObserved(metadata);
  return calls.some(
    (call) =>
      !call.neverRan && actionClassHasSideEffect(resolveToolMetadata(call.name).actionClass),
  );
}
