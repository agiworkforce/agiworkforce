import 'server-only';

import { SECOND_TRY, SECOND_TRY_REQUEST_HEADER } from '@agiworkforce/cloud-contracts';
import { getModelMetadataById } from '@agiworkforce/types';
import { NextResponse, type NextRequest } from 'next/server';

import { getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { sseDataFrames } from './sse-frames';
import { SSE_RESPONSE_HEADERS } from './sse-heartbeat';
import { classifyEmptyTurn } from './turn-completeness';
import { mapClassifiedUpstreamError, streamErrorFrame } from './upstream-error-copy';

export function asksForSecondTry(request: Pick<NextRequest, 'headers'>): boolean {
  return request.headers.get(SECOND_TRY_REQUEST_HEADER) === SECOND_TRY;
}

/** The end of a second try that cannot stay free: what an empty turn sends, and nothing was asked. */
export function secondTryNotMade(request: NextRequest, requestedModel: string): NextResponse {
  const empty = classifyEmptyTurn({ finishReason: 'stop' });
  const failure = streamErrorFrame(
    mapClassifiedUpstreamError(empty, getModelMetadataById(requestedModel)?.provider ?? '', {
      requestedModel,
    }),
    empty.retryable,
  );
  const frames = sseDataFrames([
    { choices: [{ index: 0, delta: { x_stream_error: failure } }], model: requestedModel },
  ]);
  return new NextResponse(`${frames}data: [DONE]\n\n`, {
    headers: { ...SSE_RESPONSE_HEADERS, ...getCorsHeaders(request), ...getSecurityHeaders() },
  });
}
