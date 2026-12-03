import type { AgentActivityReasoning } from '@agiworkforce/unified-chat';
import { reasoningBlockSeconds } from '@agiworkforce/unified-chat/thinking-duration';
import type { ThinkingSegmentLike } from './mergeThinkingSegments';

interface ReasoningMetadata {
  thinkingSegments?: readonly ThinkingSegmentLike[];
  thinkingContent?: string;
  isThinkingStreaming?: boolean;
  thinkingStartedAt?: string;
  thinkingCompletedAt?: string;
  thinkingDurationSeconds?: number;
}

/** The turn's shown reasoning, in the shape the activity row folds in. */
export function timelineReasoning(
  messageId: string,
  metadata: ReasoningMetadata | undefined,
): AgentActivityReasoning[] {
  const segments: readonly ThinkingSegmentLike[] =
    metadata?.thinkingSegments && metadata.thinkingSegments.length > 0
      ? metadata.thinkingSegments
      : metadata?.thinkingContent
        ? [
            {
              id: `${messageId}-thinking`,
              content: metadata.thinkingContent,
              isStreaming: metadata.isThinkingStreaming ?? false,
              startedAt: metadata.thinkingStartedAt ?? '',
              completedAt: metadata.thinkingCompletedAt ?? null,
              ...(metadata.thinkingDurationSeconds === undefined
                ? {}
                : { durationSeconds: metadata.thinkingDurationSeconds }),
            },
          ]
        : [];
  return segments.map((segment) => {
    const startedAtMs = Date.parse(segment.startedAt);
    const durationSeconds = reasoningBlockSeconds(segment);
    return {
      id: segment.id,
      content: segment.content,
      isStreaming: segment.isStreaming,
      startedAtMs: Number.isFinite(startedAtMs) ? startedAtMs : 0,
      ...(durationSeconds === undefined ? {} : { durationSeconds }),
    };
  });
}
