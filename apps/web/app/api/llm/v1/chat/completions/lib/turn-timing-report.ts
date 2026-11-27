import { NextResponse } from 'next/server';

import { logger } from '@/lib/logger';

import {
  observeFirstAnswerByte,
  serverTimingHeaderValue,
  TURN_TIMING_SEGMENT,
  turnTimingLogFields,
  type TurnTiming,
  type TurnTimingIdentity,
} from './turn-timing';

export const CHAT_TURN_TIMING_EVENT = 'chat_turn_timing';
export const CHAT_TURN_STEP_TIMING_EVENT = 'chat_turn_step_timing';
export const SERVER_TIMING_HEADER = 'Server-Timing';

const EVENT_STREAM_CONTENT_TYPE = 'text/event-stream';
const TOOL_LOOP_HEADER = 'X-AGI-Tool-Loop';
const RESOLVED_MODEL_HEADER = 'X-AGI-Resolved-Model';

export interface TurnTimingReporter {
  finish(response: NextResponse | Response): NextResponse | Response;
}

function transportOf(response: Response, streamed: boolean): string {
  if (!streamed) return 'json';
  return response.headers.get(TOOL_LOOP_HEADER) === 'durable' ? 'durable' : 'request';
}

export function createTurnTimingReporter(
  timing: TurnTiming,
  phaseAttributes: () => Record<string, number>,
): TurnTimingReporter {
  return {
    finish(response) {
      const identity = timing.identity();
      const atResponse = timing.snapshot();
      try {
        response.headers.set(SERVER_TIMING_HEADER, serverTimingHeaderValue(atResponse));
      } catch {
        // Immutable headers on a fetched response: the turn is unaffected.
      }
      const streamed =
        response.body !== null &&
        (response.headers.get('Content-Type') ?? '').startsWith(EVENT_STREAM_CONTENT_TYPE);
      const base = {
        event: CHAT_TURN_TIMING_EVENT,
        turnId: identity.turnId ?? null,
        provider: identity.provider ?? null,
        model: response.headers.get(RESOLVED_MODEL_HEADER) ?? identity.model ?? null,
        status: response.status,
        transport: transportOf(response, streamed),
        responseMs: atResponse.totalMs,
      };
      if (!streamed || !response.body) {
        logger.info(
          { ...base, answered: false, ...turnTimingLogFields(atResponse), ...phaseAttributes() },
          'Chat turn timing',
        );
        return response;
      }
      let reported = false;
      const report = (answered: boolean): void => {
        if (reported) return;
        reported = true;
        const atEnd = timing.snapshot();
        logger.info(
          {
            ...base,
            answered,
            ...(answered ? { firstAnswerByteMs: atEnd.totalMs } : {}),
            ...turnTimingLogFields(atEnd),
            ...phaseAttributes(),
          },
          'Chat turn timing',
        );
      };
      const body = observeFirstAnswerByte(response.body, {
        onFirstAnswerByte: () => {
          timing.mark(TURN_TIMING_SEGMENT.firstAnswerByte);
          report(true);
        },
        onEnd: () => report(false),
      });
      return new NextResponse(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    },
  };
}

export function reportStepTiming(
  timing: TurnTiming,
  identity: TurnTimingIdentity,
): { end(): void } {
  let reported = false;
  const report = (answered: boolean): void => {
    if (reported) return;
    reported = true;
    const snapshot = timing.snapshot();
    logger.info(
      {
        event: CHAT_TURN_STEP_TIMING_EVENT,
        turnId: identity.turnId ?? null,
        provider: identity.provider ?? null,
        model: identity.model ?? null,
        answered,
        ...(answered ? { firstAnswerLineMs: snapshot.totalMs } : {}),
        ...turnTimingLogFields(snapshot),
      },
      'Chat turn step timing',
    );
  };
  timing.onMark(TURN_TIMING_SEGMENT.firstAnswerLine, () => report(true));
  return { end: () => report(false) };
}
