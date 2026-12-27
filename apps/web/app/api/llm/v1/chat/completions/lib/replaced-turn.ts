import 'server-only';

import { parseAgentEventDelta } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { recordAnsweringRun } from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import { persistConversationMessage } from '@/app/api/chat/conversations/[id]/messages/lib/persist-message';
import { logger } from '@/lib/logger';
import type { ProcessedRequest } from './request-processor';
import { QUESTION_NOT_SAVED_CODE } from './turn-charge';
import type { TurnRefusalReply } from './turn-refusal-reply';

/** The question of a turn that replaces an earlier one, held until that turn may be given up. */
export interface ReplacingQuestion {
  id: string;
  content: string;
  metadata: Record<string, unknown>;
  parentId?: string | null;
  continues?: true;
  replacesMessageIds: string[];
}

export interface EndedTurn {
  code: string;
  message: string;
  retryable: boolean;
}

const QUESTION_NOT_SAVED: EndedTurn = {
  code: QUESTION_NOT_SAVED_CODE,
  message: 'Your message could not be saved, so the earlier one was kept. Try again.',
  retryable: true,
};

/** The question is saved and nothing it replaces is left. A step that runs again reads this. */
const EARLIER_TURN_GIVEN_UP_SQL = `select
    exists (
      select 1 from web_messages question
       where question.id = $1 and question.conversation_id = $2
         and question.role = 'user' and question.deleted_at is null
    )
    and not exists (
      select 1 from web_messages replaced
       where replaced.conversation_id = $2 and replaced.id = any($3::uuid[])
         and replaced.id <> $1 and replaced.deleted_at is null
    ) as given_up`;

type Replacing = Pick<ProcessedRequest, 'conversationId' | 'replacingQuestion'>;

/** The turn ended before anything of it was shown, so the one it was to replace stands. */
export async function earlierTurnStands(
  db: DatabaseAdapter,
  { conversationId, replacingQuestion: question }: Replacing,
): Promise<boolean> {
  if (!conversationId || !question) return false;
  const [row] = await db.query<{ given_up: boolean }>(EARLIER_TURN_GIVEN_UP_SQL, [
    question.id,
    conversationId,
    question.replacesMessageIds,
  ]);
  return row?.given_up !== true;
}

/**
 * Saves the question and deletes the turn it replaces, for good, in one write. Run once the new
 * answer has begun: until then a Stop, a refusal or a failure leaves the earlier turn as it was.
 */
export async function giveUpEarlierTurn(input: {
  db: DatabaseAdapter;
  userId: string;
  runId: string;
  processed: ProcessedRequest;
}): Promise<EndedTurn | null> {
  const { db, userId, runId, processed } = input;
  const { conversationId, replacingQuestion: question } = processed;
  if (!conversationId || !question) return null;
  try {
    if (await earlierTurnStands(db, processed)) {
      await persistConversationMessage({
        db,
        scope: { conversationId, userId, organizationId: processed.organizationId ?? null },
        message: { role: 'user', ...question },
      });
    }
  } catch (error) {
    logger.error(
      { error, userId, conversationId },
      'A turn could not take the place of the one it replaces',
    );
    return QUESTION_NOT_SAVED;
  }
  delete processed.replacingQuestion;
  await recordAnsweringRun(db, { userId, conversationId, questionId: question.id, runId }).catch(
    (error: unknown) => {
      logger.warn({ error, userId, conversationId }, 'A question was not tied to its run');
    },
  );
  return null;
}

// Comment lines: what a model writes is JSON on a `data:` line, so no answer can forge them.
const EARLIER_TURN_GIVEN_UP_LINE = ': earlier-turn-given-up';
const NEW_TURN_REFUSED_LEAD = ': new-turn-refused ';

export function earlierTurnGivenUpFrame(): Uint8Array {
  return new TextEncoder().encode(`${EARLIER_TURN_GIVEN_UP_LINE}\n\n`);
}

/** Why the turn is refused before it could take the earlier one's place, as its request replies. */
export function newTurnRefusedFrame(refusal: TurnRefusalReply): Uint8Array {
  return new TextEncoder().encode(`${NEW_TURN_REFUSED_LEAD}${JSON.stringify(refusal)}\n\n`);
}

/** Whether a chunk speaks to the request that waits for the earlier turn, not to a reader. */
export function isEarlierTurnFrame(chunk: Uint8Array): boolean {
  const text = new TextDecoder().decode(chunk);
  return text.startsWith(EARLIER_TURN_GIVEN_UP_LINE) || text.startsWith(NEW_TURN_REFUSED_LEAD);
}

function refusalOf(lines: readonly string[]): TurnRefusalReply | undefined {
  const line = lines.find((text) => text.startsWith(NEW_TURN_REFUSED_LEAD));
  if (line === undefined) return undefined;
  return JSON.parse(line.slice(NEW_TURN_REFUSED_LEAD.length)) as TurnRefusalReply;
}

function replay(
  read: readonly Uint8Array[],
  reader: ReadableStreamDefaultReader<Uint8Array>,
): ReadableStream<Uint8Array> {
  const pending = [...read];
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = pending.shift();
      if (next) {
        controller.enqueue(next);
        return;
      }
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

const NOT_ANSWERED: EndedTurn = {
  code: 'agent_turn_failed',
  message: 'The new answer did not start, so the earlier one was kept. Try again.',
  retryable: true,
};

interface StreamDelta {
  x_agent_event?: unknown;
  x_run_detached?: unknown;
  x_stream_error?: { code?: unknown; message?: unknown; retryable?: unknown };
}

function deltasOf(text: string): StreamDelta[] {
  return text.split('\n').flatMap((line) => {
    if (!line.startsWith('data: {')) return [];
    try {
      const payload = JSON.parse(line.slice('data: '.length)) as {
        choices?: Array<{ delta?: StreamDelta }>;
      };
      return (payload.choices ?? []).flatMap((choice) => (choice.delta ? [choice.delta] : []));
    } catch {
      return [];
    }
  });
}

function endOf(deltas: readonly StreamDelta[]): EndedTurn | 'cancelled' {
  let ended = NOT_ANSWERED;
  for (const { x_agent_event: raw, x_stream_error: failure } of deltas) {
    const event = parseAgentEventDelta(raw)?.event;
    if (event?.type === 'stop' && event.reason === 'cancelled') return 'cancelled';
    const { code, message, retryable } = event?.type === 'error' ? event : (failure ?? {});
    if (ended === NOT_ANSWERED && typeof message === 'string') {
      ended = {
        code: typeof code === 'string' ? code : NOT_ANSWERED.code,
        message,
        retryable: retryable === true,
      };
    }
  }
  return ended;
}

/**
 * Reads the stream of a run until the earlier turn is given up, as the direct path waits for the
 * provider's first chunk: a reply the browser can read means that the new turn took its place.
 * A run that goes on without this request is handed to the reader as it is.
 */
export async function untilEarlierTurnGivenUp(
  stream: ReadableStream<Uint8Array>,
): Promise<
  | { stream: ReadableStream<Uint8Array> }
  | { refused: TurnRefusalReply }
  | { ended: EndedTurn | 'cancelled' }
> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const read: Uint8Array[] = [];
  const deltas: StreamDelta[] = [];
  let refused: TurnRefusalReply | undefined;
  let line = '';
  for (;;) {
    const { done, value } = await reader.read().catch((error: unknown) => {
      logger.error({ error }, 'A turn broke off before it took the place of an earlier one');
      return { done: true as const, value: undefined };
    });
    if (done) {
      const ended = endOf([...deltas, ...deltasOf(line)]);
      return refused && ended !== 'cancelled' ? { refused } : { ended };
    }
    read.push(value);
    const text = line + decoder.decode(value, { stream: true });
    const whole = text.slice(0, text.lastIndexOf('\n') + 1);
    line = text.slice(whole.length);
    const arrived = deltasOf(whole);
    const lines = whole.split('\n');
    refused ??= refusalOf(lines);
    if (
      lines.includes(EARLIER_TURN_GIVEN_UP_LINE) ||
      arrived.some((delta) => delta.x_run_detached)
    ) {
      return { stream: replay(read, reader) };
    }
    deltas.push(...arrived);
  }
}
