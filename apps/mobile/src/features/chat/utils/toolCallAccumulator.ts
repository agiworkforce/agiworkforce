import {
  isPhoneStepTool,
  isTerminalToolStatus,
  messageKindForAgentEvent,
  normalizeToolStatus,
  phoneStepNeedsConfirmation,
} from '@agiworkforce/types';
import { displaySourceSnippet } from '@agiworkforce/unified-chat/message-sources';
import type { ToolCall } from '@/types/chat';
import type { StreamDelta } from '@/services/streaming';
import { recordToolApprovalReview } from './toolApprovalReview';

const CODE_EXECUTION_RESULT_ERROR = 'code_execution_tool_result_error';

export function codeExecutionFailedMessage(errorCode: unknown): string {
  const code =
    typeof errorCode === 'string' && errorCode.trim() ? errorCode.trim() : 'unknown_error';
  return `Code execution failed: ${code.replace(/_/g, ' ')}`;
}

export interface ToolCallAccumulator {
  byKey: Map<string, ToolCall>;
  order: string[];
  indexToKey: Map<number, string>;
  nameToKey: Map<string, string>;
  idToKey: Map<string, string>;
  lastKey: string | null;
}

export function createToolCallAccumulator(): ToolCallAccumulator {
  return {
    byKey: new Map(),
    order: [],
    indexToKey: new Map(),
    nameToKey: new Map(),
    idToKey: new Map(),
    lastKey: null,
  };
}

export function seedToolCallAccumulator(existing: ToolCall[]): ToolCallAccumulator {
  const acc = createToolCallAccumulator();
  for (const tool of existing) {
    const key = tool.id;
    acc.byKey.set(key, { ...tool });
    acc.order.push(key);
    if (tool.toolCallId) acc.idToKey.set(tool.toolCallId, key);
    if (tool.name) acc.nameToKey.set(tool.name, key);
  }
  return acc;
}

/** An email read for a question is for that question only. */
export function dropApprovalReads(acc: ToolCallAccumulator, toolCallIds: ReadonlySet<string>) {
  for (const tool of acc.byKey.values()) {
    if (tool.toolCallId && toolCallIds.has(tool.toolCallId)) delete tool.approvalRead;
  }
}

function ensure(acc: ToolCallAccumulator, key: string, defaults: Partial<ToolCall>): ToolCall {
  let t = acc.byKey.get(key);
  if (!t) {
    t = { id: key, name: defaults.name ?? '', status: defaults.status ?? 'pending' };
    acc.byKey.set(key, t);
    acc.order.push(key);
  }
  return t;
}

function safeStringify(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function accumulateToolCallDelta(acc: ToolCallAccumulator, delta: StreamDelta): boolean {
  let changed = false;

  const st = delta.x_tool_status;
  if (st?.name) {
    // Parallel calls of one tool share a name, so a status that names its call
    // is keyed by the call, the key its result and agent events use too.
    const callId = st.tool_call_id || st.tool_use_id;
    let key = callId ? (acc.idToKey.get(callId) ?? `id:${callId}`) : acc.nameToKey.get(st.name);
    if (!key) key = `name:${st.name}`;
    if (callId) acc.idToKey.set(callId, key);
    acc.nameToKey.set(st.name, key);
    const t = ensure(acc, key, { name: st.name });
    t.name = st.name;
    t.status = normalizeToolStatus(st.status);
    if (st.args !== undefined && !t.input) t.input = safeStringify(st.args);
    t.requiresApproval = t.status === 'awaiting-approval';
    acc.lastKey = key;
    changed = true;
  }

  for (const frag of delta.tool_calls ?? []) {
    let key: string;
    if (frag.id) {
      key = `id:${frag.id}`;
      acc.idToKey.set(frag.id, key);
      acc.indexToKey.set(frag.index, key);
    } else {
      key = acc.indexToKey.get(frag.index) ?? acc.lastKey ?? `idx:${frag.index}`;
      acc.indexToKey.set(frag.index, key);
    }
    const t = ensure(acc, key, {});
    if (frag.function?.name) {
      t.name = frag.function.name;
      acc.nameToKey.set(frag.function.name, key);
    }
    if (frag.function?.arguments) {
      t.input = (t.input ?? '') + frag.function.arguments;
    }
    acc.lastKey = key;
    changed = true;
  }

  const resultBlock = delta.x_search_results ?? delta.x_code_result;
  if (resultBlock !== undefined && resultBlock !== null) {
    const tuid =
      typeof resultBlock === 'object'
        ? (resultBlock as { tool_use_id?: string }).tool_use_id
        : undefined;
    const key =
      (tuid ? acc.idToKey.get(tuid) : undefined) ?? acc.lastKey ?? `result:${acc.order.length}`;
    const t = ensure(acc, key, { name: delta.x_search_results ? 'web_search' : 'code_execution' });
    t.output = safeStringify(resultBlock);
    t.status = 'succeeded';

    if (delta.x_code_result) {
      const inner = (
        delta.x_code_result as {
          content?: {
            type?: string;
            error_code?: string;
            stdout?: string;
            stderr?: string;
            return_code?: number;
          };
        }
      ).content;
      if (inner?.type === CODE_EXECUTION_RESULT_ERROR) {
        t.status = 'failed';
        t.output = codeExecutionFailedMessage(inner.error_code);
      } else if (inner && (typeof inner.stdout === 'string' || typeof inner.stderr === 'string')) {
        if (inner.stdout) t.output = inner.stdout;
        else delete t.output;
        if (inner.stderr) t.stderr = inner.stderr;
        if (typeof inner.return_code === 'number') {
          t.exitCode = inner.return_code;
          if (inner.return_code !== 0) t.status = 'failed';
        }
      }
    }

    if (delta.x_search_results) {
      const content = (delta.x_search_results as { content?: unknown }).content;
      if (Array.isArray(content)) {
        const results = (content as Record<string, unknown>[])
          .filter((r) => r['type'] === 'web_search_result' && typeof r['url'] === 'string')
          .map((r) => {
            const snippet = displaySourceSnippet(r['snippet']);
            return {
              url: r['url'] as string,
              title: (r['title'] as string) || (r['url'] as string),
              ...(snippet ? { snippet } : {}),
              ...(typeof r['page_age'] === 'string' && r['page_age']
                ? { publishedDate: r['page_age'] }
                : {}),
              ...(typeof r['position'] === 'number' ? { position: r['position'] } : {}),
            };
          });
        if (results.length > 0) t.searchResults = results;
      }
    }

    changed = true;
  }

  const r = delta.x_tool_result;
  if (r?.tool_call_id) {
    const key = acc.idToKey.get(r.tool_call_id) ?? `id:${r.tool_call_id}`;
    acc.idToKey.set(r.tool_call_id, key);
    const t = ensure(acc, key, { name: r.name ?? '' });
    if (r.name) t.name = r.name;
    t.output = safeStringify(r.content);
    t.status = r.is_error ? 'failed' : 'succeeded';
    t.requiresApproval = false;
    changed = true;
  }

  const appr = delta.x_tool_approval_request;
  if (appr?.tool_call_id) {
    const key = acc.idToKey.get(appr.tool_call_id) ?? `id:${appr.tool_call_id}`;
    acc.idToKey.set(appr.tool_call_id, key);
    const t = ensure(acc, key, { name: appr.name });
    const askedAgain =
      t.approvalDecision !== undefined ||
      t.output !== undefined ||
      t.status === 'succeeded' ||
      t.status === 'failed';
    if (askedAgain) {
      delete t.approvalDecision;
      delete t.approvalScope;
      delete t.approvalGuidance;
      delete t.approvalReview;
      delete t.approvalActionHash;
      delete t.approvalRead;
      delete t.output;
      delete t.stderr;
      delete t.exitCode;
    }
    if (appr.name) t.name = appr.name;
    if (appr.args !== undefined && (askedAgain || !t.input)) t.input = safeStringify(appr.args);
    t.status = 'awaiting-approval';
    t.requiresApproval = true;
    t.toolCallId = appr.tool_call_id;
    recordToolApprovalReview(t, appr);
    changed = true;
  }

  const agentEvent = delta.x_agent_event?.event;
  const agentEventKind = agentEvent ? messageKindForAgentEvent(agentEvent.type) : null;
  if (
    agentEventKind === 'approval' &&
    agentEvent?.type === 'approval-requested' &&
    agentEvent.riskLevel
  ) {
    const key = acc.idToKey.get(agentEvent.toolCallId) ?? `id:${agentEvent.toolCallId}`;
    acc.idToKey.set(agentEvent.toolCallId, key);
    const t = ensure(acc, key, { name: agentEvent.name });
    t.approvalRiskLevel = agentEvent.riskLevel;
    changed = true;
  }

  if (agentEventKind === 'tool_result' && agentEvent?.type === 'tool-execution-end') {
    const idKey = `id:${agentEvent.toolCallId}`;
    const key =
      acc.idToKey.get(agentEvent.toolCallId) ?? (acc.byKey.has(idKey) ? idKey : undefined);
    const t = key ? acc.byKey.get(key) : undefined;
    const awaitingDecision =
      (t?.status === 'awaiting-approval' || t?.requiresApproval === true) && !t?.approvalDecision;
    if (t && !awaitingDecision) {
      if (!isTerminalToolStatus(t.status)) {
        t.output = safeStringify(agentEvent.output);
        t.status = agentEvent.isError ? 'failed' : 'succeeded';
        t.requiresApproval = false;
        changed = true;
      } else if (t.output === undefined && t.stderr === undefined && t.exitCode === undefined) {
        t.output = safeStringify(agentEvent.output);
        changed = true;
      }
    }
  }

  if (
    agentEventKind === 'computer_action' &&
    agentEvent?.type === 'device-step-requested' &&
    isPhoneStepTool(agentEvent.toolName)
  ) {
    const key = acc.idToKey.get(agentEvent.toolCallId) ?? `id:${agentEvent.toolCallId}`;
    acc.idToKey.set(agentEvent.toolCallId, key);
    const t = ensure(acc, key, { name: agentEvent.toolName });
    t.name = agentEvent.toolName;
    t.toolCallId = agentEvent.toolCallId;
    if (!t.input) t.input = safeStringify(agentEvent.input);
    if (t.status === 'pending' && !t.approvalDecision) {
      t.requiresApproval = phoneStepNeedsConfirmation(agentEvent.toolName, agentEvent.input);
    }
    changed = true;
  }

  return changed;
}

export function toolCallList(acc: ToolCallAccumulator): ToolCall[] {
  return acc.order
    .map((k) => acc.byKey.get(k))
    .filter((t): t is ToolCall => t !== undefined && t.name.length > 0)
    .map((t) => ({ ...t }));
}
