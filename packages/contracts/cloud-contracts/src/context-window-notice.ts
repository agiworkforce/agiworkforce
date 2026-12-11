import { z } from 'zod';

/**
 * Sent on an admitted turn when the chat has passed the share of its plan
 * budget at which a new chat is offered. Header-encoded because it is decided
 * at admission, before the first stream frame, and applies to the whole turn.
 * A full chat is refused instead and carries `error.context_window`.
 */
export const CONTEXT_WINDOW_NOTICE_HEADER = 'X-AGI-Context-Window';

export const ContextWindowNoticeSchema = z.object({
  stage: z.literal('almost_full'),
  /** False for a temporary chat: a new chat opens blank, with no summary. */
  continue_with_summary: z.boolean(),
  /** True only when a self-serve plan above the caller's has a larger cap. */
  show_upgrade_cta: z.boolean(),
});
export type ContextWindowNotice = z.infer<typeof ContextWindowNoticeSchema>;

export function addContextWindowNoticeHeader(
  headers: Record<string, string>,
  source: { contextWindowNotice?: ContextWindowNotice | undefined },
): void {
  if (source.contextWindowNotice) {
    headers[CONTEXT_WINDOW_NOTICE_HEADER] = JSON.stringify(source.contextWindowNotice);
  }
}

/** The notice a response carries, or null when the header is absent or malformed. */
export function readContextWindowNoticeHeader(
  value: string | null | undefined,
): ContextWindowNotice | null {
  if (!value) return null;
  try {
    const parsed = ContextWindowNoticeSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
