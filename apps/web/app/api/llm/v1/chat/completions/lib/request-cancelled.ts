import 'server-only';

import { NextResponse } from 'next/server';

export function requestCancelledResponse(): NextResponse {
  return NextResponse.json(
    {
      error: {
        message: 'The request was cancelled before the model started.',
        type: 'request_cancelled',
        code: 'request_cancelled',
      },
    },
    { status: 499 },
  );
}
