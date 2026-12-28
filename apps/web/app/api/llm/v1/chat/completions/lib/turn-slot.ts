import 'server-only';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { managedTurnSlotMember, noteTurnReaderLeft } from '@/lib/managed-turn-slots';
import { acquireManagedTurnSlot, type ManagedTurnSlotResult } from '@/lib/rate-limit';
import { CONCURRENT_TURN_LIMIT_CODE, type RunningChatWire } from '@agiworkforce/cloud-contracts';
import { getSecurityHeaders } from '@/lib/cors';
import { logger } from '@/lib/logger';

/** A chat of the person's that is being answered, for a refusal to name and to link. */
export interface RunningChat {
  conversationId: string;
  title: string | null;
}

const STOP_ANY = 'Stop a running response or wait for it to finish, then send this message again.';
const STOP_IN_NAMED_CHAT = 'Stop it there or wait for it to finish, then send this message again.';
const NAMED_CHAT_TITLE_CHARS = 80;

function namedChat(running: RunningChat): string {
  const title = running.title?.trim();
  if (!title) return 'in another chat';
  const characters = Array.from(title);
  return `in “${
    characters.length > NAMED_CHAT_TITLE_CHARS
      ? `${characters.slice(0, NAMED_CHAT_TITLE_CHARS).join('').trimEnd()}…`
      : title
  }”`;
}

/**
 * The plan's concurrent-turn ceiling is already occupied.
 *
 * Actionable rather than generic: the user's own other turns are the cause and
 * stopping one is the immediate fix, so say that, name the ceiling, and name the
 * chat that is running where it can be opened.
 */
export function managedTurnSlotExhaustedResponse(
  slot: ManagedTurnSlotResult,
  running?: RunningChat | null,
): NextResponse {
  const limit = slot.limit ?? 0;
  const headers: Record<string, string> = { ...getSecurityHeaders() };
  if (slot.limit !== null) headers['X-AGI-Concurrent-Turn-Limit'] = String(slot.limit);
  headers['X-AGI-Concurrent-Turns-Active'] = String(slot.active);

  if (slot.denial === 'limiter-unavailable') {
    return NextResponse.json(
      {
        error: {
          message:
            'We cannot verify your concurrent-response limit right now. Please retry in a moment.',
          type: 'server_error',
          code: 'concurrency_limiter_unavailable',
        },
      },
      { status: 503, headers: { ...headers, 'Retry-After': '30' } },
    );
  }

  return NextResponse.json(
    {
      error: {
        message:
          limit > 0
            ? `Your plan allows ${limit} response${limit === 1 ? '' : 's'} at a time and ${limit === 1 ? 'one is' : 'all of them are'} already running${running ? `, ${limit === 1 ? '' : 'one of them '}${namedChat(running)}` : ''}. ${running ? STOP_IN_NAMED_CHAT : STOP_ANY} Upgrading raises this limit.`
            : 'Your plan does not include concurrent managed responses. Upgrade to send this message.',
        type: 'rate_limit_error',
        code: CONCURRENT_TURN_LIMIT_CODE,
        concurrent_turn_limit: slot.limit,
        active_turns: slot.active,
        ...(running
          ? {
              running_chat: {
                conversation_id: running.conversationId,
                title: running.title,
              } satisfies RunningChatWire,
            }
          : {}),
      },
    },
    { status: 429, headers },
  );
}

function isEventStreamResponse(response: NextResponse | Response): boolean {
  return (response.headers.get('content-type') ?? '').includes('text/event-stream');
}

/**
 * Hand slot ownership to a streaming response.
 *
 * A streaming turn OUTLIVES its handler: the route returns as soon as the SSE
 * body exists, while the provider keeps producing for minutes afterwards.
 * Releasing in the handler's `finally` would therefore free the slot while the
 * turn is still running and make the ceiling meaningless. Instead the body is
 * passed through an identity `TransformStream` whose completion, error, and
 * cancel all land in the same `finally`, which is exactly when the underlying
 * stream's own terminal/`cancel()` hooks settle billing, because cancelling the
 * branch propagates upstream and triggers them.
 *
 * Release is idempotent, and unreleased slots additionally age out of the Redis
 * set, so the worst case of a missed edge is a bounded, self-healing over-count.
 */
function attachTurnSlotToStream(
  response: NextResponse | Response,
  release: () => Promise<void>,
  onReaderLeft: () => Promise<void>,
): Response {
  const body = response.body;
  if (!body) {
    void release();
    return response;
  }
  const passthrough = new TransformStream<Uint8Array, Uint8Array>();
  void body
    .pipeTo(passthrough.writable)
    // Client aborts and upstream failures are already reported by the
    // stream's own settlement hooks; this pipe only owns the slot.
    .catch(onReaderLeft)
    .finally(() => {
      void release();
    });
  return new Response(passthrough.readable, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/**
 * The one way to start a managed turn.
 *
 * Every entry point that dispatches an agent turn has to take a slot, the
 * approve and resume-input routes included, or a paused run could be resumed
 * past the plan's ceiling once per checkpoint. Wrapping the dispatch here
 * rather than repeating the acquire-and-attach pair means the next entry point
 * inherits the ceiling instead of having to remember it.
 */
export interface ManagedTurnSlotHold {
  holdUntil: (settled: Promise<unknown>) => void;
}

export interface ManagedTurnCaller {
  userId: string;
  planTier: string;
  /** The turn's request id or its run id, by which a cancel finds this turn's place. */
  turnKey?: string | undefined;
  /** Aborted when whoever sent the request is gone. */
  signal?: AbortSignal | undefined;
}

/**
 * The server neither reads nor cancels the body of a response whose reader left before it was
 * ready, so the turn would hold its place and never learn that nobody waits for it.
 */
function cancelBodyNobodyReads(
  response: NextResponse | Response,
  signal: AbortSignal | undefined,
): void {
  if (!signal || !response.body) return;
  const cancel = (): void => {
    if (response.body?.locked === false) void response.body.cancel().catch(() => undefined);
  };
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, { once: true });
}

/** The run a request resumes, read from a copy of its body; the handler judges the body itself. */
export async function resumedTurnKey(request: Request): Promise<string | undefined> {
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  const runId = z.uuid().safeParse((body as { run_id?: unknown } | null)?.run_id);
  return runId.success ? runId.data : undefined;
}

export async function withManagedTurnSlot(
  caller: ManagedTurnCaller,
  dispatch: (hold: ManagedTurnSlotHold) => Promise<NextResponse | Response>,
  /** Answers in place of the plan's refusal when it can say more about what is running. */
  refuse?: (slot: ManagedTurnSlotResult) => Promise<NextResponse | null>,
): Promise<NextResponse | Response> {
  const turnSlot = await acquireManagedTurnSlot({
    userId: caller.userId,
    planTier: caller.planTier,
    turnId: managedTurnSlotMember(caller.turnKey),
  });

  if (!turnSlot.admitted) {
    logger.info(
      {
        userId: caller.userId,
        planTier: caller.planTier,
        limit: turnSlot.limit,
        active: turnSlot.active,
      },
      'Concurrent-turn ceiling reached; rejecting turn',
    );
    const refusal =
      turnSlot.denial === 'ceiling-reached' && refuse
        ? await refuse(turnSlot).catch((error: unknown) => {
            logger.warn(
              { error, userId: caller.userId },
              'What holds the plan’s place could not be read; refusing without naming it',
            );
            return null;
          })
        : null;
    return refusal ?? managedTurnSlotExhaustedResponse(turnSlot);
  }

  const slot = turnSlot.slot;
  const release = async (): Promise<void> => {
    await slot?.release();
  };

  let streamOwnsSlot = false;
  const hold: { settled: Promise<unknown> | null } = { settled: null };
  try {
    const response = await dispatch({
      holdUntil: (settled) => {
        hold.settled = settled;
      },
    });
    if (hold.settled) {
      streamOwnsSlot = true;
      void hold.settled.finally(() => {
        void release();
      });
      cancelBodyNobodyReads(response, caller.signal);
      return response;
    }
    if (isEventStreamResponse(response)) {
      // Flag set only AFTER the pipe is installed, so a throw while wrapping
      // still falls through to the `finally` release below.
      const owned = attachTurnSlotToStream(response, release, async () => {
        if (caller.turnKey) await noteTurnReaderLeft(caller.userId, caller.turnKey);
      });
      streamOwnsSlot = true;
      cancelBodyNobodyReads(owned, caller.signal);
      return owned;
    }
    return response;
  } finally {
    if (!streamOwnsSlot) await release();
  }
}
