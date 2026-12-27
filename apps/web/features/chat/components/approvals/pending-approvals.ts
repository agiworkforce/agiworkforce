import type { ToolApprovalRequestContext, ToolApprovalReview } from '@agiworkforce/cloud-contracts';
import type { Message } from '@shared/stores/web-chat-store';
import { isAwaitingToolApproval } from '../../lib/pending-approval';
import { humanizeToolName } from '../messages/ToolTimeline';

export interface PendingApprovalItem {
  assistantMessageId: string;
  toolCallId: string;
  name: string;
  label: string;
  /** The call's arguments, shown in full where the request is asked. */
  parameters?: Record<string, unknown>;
  /** Absent when the server sent none; the question then says that the effect may be lasting. */
  review?: ToolApprovalReview;
  /** The agent and reason the server sent with the request. */
  request?: ToolApprovalRequestContext;
}

function approvalParameters(input: string | Record<string, unknown> | undefined): {
  parameters?: Record<string, unknown>;
} {
  if (input === undefined) return {};
  if (typeof input !== 'string') return Object.keys(input).length > 0 ? { parameters: input } : {};
  if (!input.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(input);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const parameters = parsed as Record<string, unknown>;
      return Object.keys(parameters).length > 0 ? { parameters } : {};
    }
    return { parameters: { input: parsed } };
  } catch {
    return { parameters: { input } };
  }
}

function reviewOf(review: ToolApprovalReview | undefined): { review?: ToolApprovalReview } {
  return review ? { review } : {};
}

export function collectPendingApprovals(messages: Message[]): PendingApprovalItem[] {
  const approvals: PendingApprovalItem[] = [];
  const seen = new Set<string>();

  for (const message of messages) {
    if (message.role !== 'assistant') continue;

    const projection = message.metadata?.cloudApproval;
    if (projection) {
      for (const call of projection.calls) {
        if (call.approvalDecision) continue;
        const key = `${message.id}:${call.toolCallId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const entry = message.metadata?.tools?.find((tool) => tool.toolCallId === call.toolCallId);
        approvals.push({
          assistantMessageId: message.id,
          toolCallId: call.toolCallId,
          name: call.name,
          label: humanizeToolName(call.name, call.input),
          ...approvalParameters(call.input),
          ...reviewOf(entry?.approvalReview),
          ...(entry?.approvalRequest ? { request: entry.approvalRequest } : {}),
        });
      }
      continue;
    }

    for (const tool of message.metadata?.tools ?? []) {
      if (!isAwaitingToolApproval(tool) || !tool.toolCallId) continue;
      const key = `${message.id}:${tool.toolCallId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      approvals.push({
        assistantMessageId: message.id,
        toolCallId: tool.toolCallId,
        name: tool.name,
        label: humanizeToolName(tool.name, tool.args, tool.parameters ?? tool.rawArgs),
        ...approvalParameters(tool.parameters ?? tool.rawArgs ?? tool.args),
        ...reviewOf(tool.approvalReview),
        ...(tool.approvalRequest ? { request: tool.approvalRequest } : {}),
      });
    }
  }

  return approvals;
}

export function approvalKey(item: Pick<PendingApprovalItem, 'assistantMessageId' | 'toolCallId'>) {
  return `${item.assistantMessageId}:${item.toolCallId}`;
}
