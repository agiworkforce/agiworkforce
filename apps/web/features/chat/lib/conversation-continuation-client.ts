import {
  MANAGED_CLOUD_MAX_DRAFT_LENGTH,
  ManagedCloudCreateConversationContinuationRequestSchema,
  ManagedCloudCreateConversationContinuationResponseSchema,
  managedCloudConversationContinuationsPath,
  type ManagedCloudConversationWire,
} from '@agiworkforce/cloud-contracts';

export const CONTINUATION_SUMMARY_FAILED_CODE = 'continuation_summary_failed';
export const CONTINUATION_NOT_CREATED_CODE = 'continuation_not_created';

export type ContinuationRequestResult =
  | { kind: 'created'; conversation: ManagedCloudConversationWire }
  | {
      kind: 'refused';
      status: number;
      code: string | undefined;
      message: string;
      resetAt: string | undefined;
    }
  /** No answer arrived; the same id may be sent again. */
  | { kind: 'unanswered'; error: unknown };

export interface ContinuationRequestInput {
  sourceConversationId: string;
  /** Minted once per click; reused only after an unanswered request. */
  continuationId: string;
  /** The message the full chat refused; it becomes the new chat's draft, unsent. */
  draft: string | null;
  headers: () => Promise<HeadersInit>;
  fetchImpl?: typeof fetch;
}

function readRefusal(
  status: number,
  body: unknown,
): Extract<ContinuationRequestResult, { kind: 'refused' }> {
  const error =
    body && typeof body === 'object' ? (body as Record<string, unknown>)['error'] : undefined;
  const record = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const code = typeof record['code'] === 'string' ? record['code'] : undefined;
  const message = typeof record['message'] === 'string' ? record['message'].trim() : '';
  const resetsAt = record['resets_at'];
  return {
    kind: 'refused',
    status,
    code,
    message,
    resetAt:
      typeof resetsAt === 'string' && !Number.isNaN(Date.parse(resetsAt))
        ? new Date(resetsAt).toISOString()
        : undefined,
  };
}

/**
 * One POST to the continuation route (spec plan-context-window R4). A 200 is a
 * replay of a chat that already exists and is as good as a 201.
 */
export async function requestConversationContinuation(
  input: ContinuationRequestInput,
): Promise<ContinuationRequestResult> {
  const draft = input.draft?.trim() ? input.draft.slice(0, MANAGED_CLOUD_MAX_DRAFT_LENGTH) : null;
  const body = ManagedCloudCreateConversationContinuationRequestSchema.parse({
    id: input.continuationId,
    ...(draft ? { draft } : {}),
  });
  let response: Response;
  try {
    response = await (input.fetchImpl ?? fetch)(
      managedCloudConversationContinuationsPath(input.sourceConversationId),
      { method: 'POST', headers: await input.headers(), body: JSON.stringify(body) },
    );
  } catch (error) {
    return { kind: 'unanswered', error };
  }
  const payload: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const parsed = ManagedCloudCreateConversationContinuationResponseSchema.safeParse(payload);
    if (parsed.success) return { kind: 'created', conversation: parsed.data.conversation };
    // The chat may exist: resending the same id replays it rather than creating a second.
    return { kind: 'unanswered', error: null };
  }
  return readRefusal(response.status, payload);
}
