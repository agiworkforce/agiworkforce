import type { QuickWriteAppKind } from '@agiworkforce/local-runtime-contract';
import type { RequestAuthority } from '@/lib/identity/request-authority';

const ENDPOINT = '/api/quick-write';
const ANSWER_DEADLINE_MS = 30_000;

export interface QuickWriteRequest {
  task: 'clean' | 'write';
  text: string;
  selection: string;
  previous: string;
  windowText: string;
  mayAskForWindow: boolean;
  appKind: QuickWriteAppKind;
  words: string[];
  language: string;
  model: string;
}

export type QuickWriteAnswer =
  | { outcome: 'text'; use: 'insert' | 'replace' | 'answer'; text: string }
  | { outcome: 'needs-window' };

export const QUICK_WRITE_OFFLINE = 'AGI could not be reached. Check your connection.';
const FAILED = 'AGI could not write that just now.';

export class QuickWriteFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuickWriteFailure';
  }
}

function readAnswer(body: unknown): QuickWriteAnswer | null {
  if (typeof body !== 'object' || body === null) return null;
  const { outcome, use, text } = body as Record<string, unknown>;
  if (outcome === 'needs-window') return { outcome };
  if (outcome !== 'text' || typeof text !== 'string' || text.trim() === '') return null;
  if (use !== 'insert' && use !== 'replace' && use !== 'answer') return null;
  return { outcome, use, text };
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
): Promise<QuickWriteAnswer> {
  let response: Response;
  try {
    response = await authority.fetch(ENDPOINT, {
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
  const answer = readAnswer(await response.json().catch(() => null));
  if (!answer) throw new QuickWriteFailure(FAILED);
  return answer;
}
