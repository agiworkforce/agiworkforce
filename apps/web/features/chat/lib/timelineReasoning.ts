import type { AgentActivityReasoning } from '@agiworkforce/unified-chat';
import type { ThinkingSegmentLike } from './mergeThinkingSegments';

interface ReasoningMetadata {
  thinkingSegments?: readonly ThinkingSegmentLike[];
  thinkingContent?: string;
  isThinkingStreaming?: boolean;
  thinkingStartedAt?: string;
  thinkingCompletedAt?: string;
  thinkingDurationSeconds?: number;
}

const MS_PER_SECOND = 1_000;

function measuredSeconds(segment: ThinkingSegmentLike): number | undefined {
  if (segment.durationSeconds !== undefined) return Math.max(1, segment.durationSeconds);
  if (segment.isStreaming || !segment.completedAt) return undefined;
  const elapsedMs = Date.parse(segment.completedAt) - Date.parse(segment.startedAt);
  return Number.isFinite(elapsedMs)
    ? Math.max(1, Math.round(elapsedMs / MS_PER_SECOND))
    : undefined;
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
    const durationSeconds = measuredSeconds(segment);
    return {
      id: segment.id,
      content: segment.content,
      isStreaming: segment.isStreaming,
      startedAtMs: Number.isFinite(startedAtMs) ? startedAtMs : 0,
      ...(durationSeconds === undefined ? {} : { durationSeconds }),
    };
  });
}
