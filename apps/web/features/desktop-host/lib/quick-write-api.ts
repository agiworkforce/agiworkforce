import {
  QUICK_WRITE_PATH,
  QuickWriteResponseSchema,
  type QuickWriteRequest,
  type QuickWriteResponse,
} from '@agiworkforce/cloud-contracts';
import type { RequestAuthority } from '@/lib/identity/request-authority';

const ANSWER_DEADLINE_MS = 30_000;

export const QUICK_WRITE_OFFLINE = 'AGI could not be reached. Check your connection.';
const FAILED = 'AGI could not write that just now.';

export class QuickWriteFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuickWriteFailure';
  }
}

async function failureMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    const message = body.error?.message;
    return typeof message === 'string' && message !== '' ? message : FAILED;
  } catch {
    return FAILED;
  }
}

/** Asks the server to clean up a dictation or to write, and says why when it cannot. */
export async function askQuickWrite(
  authority: RequestAuthority,
  request: QuickWriteRequest,
): Promise<QuickWriteResponse> {
  let response: Response;
  try {
    response = await authority.fetch(QUICK_WRITE_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(ANSWER_DEADLINE_MS),
    });
  } catch (error) {
    if (!authority.isCurrent()) throw error;
    throw new QuickWriteFailure(QUICK_WRITE_OFFLINE);
  }
  if (!response.ok) throw new QuickWriteFailure(await failureMessage(response));
  const answer = QuickWriteResponseSchema.safeParse(await response.json().catch(() => null));
  if (!answer.success) throw new QuickWriteFailure(FAILED);
  return answer.data;
}
