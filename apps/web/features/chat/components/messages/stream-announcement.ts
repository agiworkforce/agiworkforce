import { normalizeToolStatus, type ToolStatus } from '@agiworkforce/types';
import {
  hasStreamError,
  settledActivityStatus,
  type StreamErrorMessageLike,
} from '@agiworkforce/unified-chat';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

export interface AnnouncedMessage {
  role: string;
  error?: unknown;
  metadata?: unknown;
}

function metadataField(message: AnnouncedMessage, key: string): unknown {
  const metadata = message.metadata;
  return metadata && typeof metadata === 'object'
    ? (metadata as Record<string, unknown>)[key]
    : undefined;
}

export function readAgentActivityStatus(message: AnnouncedMessage | undefined | null): unknown {
  const activity = message ? metadataField(message, 'agentActivity') : undefined;
  if (!activity || typeof activity !== 'object' || !('status' in activity)) return undefined;
  const state = activity as Pick<
    AgentActivityState,
    'entries' | 'status' | 'stopReason' | 'taskState'
  >;
  return Array.isArray(state.entries) ? settledActivityStatus(state) : state.status;
}

export const RESPONSE_STOPPED_MESSAGE = 'Response stopped.';

/**
 * The reply has stopped streaming but has not recorded how its turn ended: a
 * Stop with no server run hands the composer back before the aborted request
 * stamps the turn stopped. An outcome read in that gap says "Response
 * complete", so the announcement waits for the activity to settle.
 */
export function awaitsTurnOutcome(message: AnnouncedMessage | undefined | null): boolean {
  return message?.role === 'assistant' && readAgentActivityStatus(message) === 'running';
}
export const NO_RESPONSE_MESSAGE = 'No response was generated';

export function buildStreamAnnouncement(message: AnnouncedMessage | undefined): string {
  // Reached when a turn ends without ever producing an assistant message - a
  // rate limit, a rejected request, a dropped connection. Announcing the
  // default here told a screen-reader user the response was complete when
  // nothing had been written at all.
  if (!message || message.role !== 'assistant') return NO_RESPONSE_MESSAGE;
  const activityStatus = readAgentActivityStatus(message);
  if (activityStatus === 'paused' || activityStatus === 'awaiting-device') {
    return 'Response paused';
  }
  const status: ToolStatus | undefined =
    typeof activityStatus === 'string' ? normalizeToolStatus(activityStatus) : undefined;
  if (status === 'awaiting-approval') {
    return 'Response paused, waiting for your approval';
  }
  if (status === 'canceled') return RESPONSE_STOPPED_MESSAGE;
  if (status === 'failed' || message.error) {
    return 'Response failed';
  }
  if (status === 'partial') {
    return 'Response finished with errors';
  }
  if (metadataField(message, 'finishReason') === 'stopped') return RESPONSE_STOPPED_MESSAGE;
  // Same order as the transcript: a Stop outranks a failure that reached it first.
  if (hasStreamError({ metadata: message.metadata } as StreamErrorMessageLike)) {
    return 'Response failed';
  }
  return 'Response complete';
}
