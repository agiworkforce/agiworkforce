import 'server-only';

import { NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { recordFailure } from '@/lib/observability/metrics';
import {
  CURRENT_TERMS_VERSION,
  readTermsStanding,
  termsNoticeHeaders,
  type TermsStanding,
} from '@/lib/server/terms';
import { publicOrigin } from '@/lib/server/public-origin';

function termsRefusal(
  request: Request,
  standing: Extract<TermsStanding, { kind: 'required' }>,
): NextResponse {
  const acceptanceUrl = new URL('/login/complete', publicOrigin(request));
  acceptanceUrl.searchParams.set('redirectTo', '/chat');
  const message =
    standing.reason === 'never_accepted'
      ? `Accept the Terms of Service at ${acceptanceUrl.toString()} to start using AGI, then try again.`
      : `The Terms of Service were updated. Accept the updated terms at ${acceptanceUrl.toString()} to keep using AGI, then try again.`;
  return NextResponse.json(
    {
      error: {
        message,
        type: 'invalid_request_error',
        code: 'terms_acceptance_required',
        acceptance_url: acceptanceUrl.toString(),
      },
      terms_version: CURRENT_TERMS_VERSION,
      acceptance_url: acceptanceUrl.toString(),
    },
    { status: 403 },
  );
}

/**
 * Terms acceptance is a notice requirement, not a safety kill switch. A call
 * made with an API key runs under the commercial terms its owner already
 * agreed to and is never refused per call. Any other caller with no acceptance
 * on record, or one past the effective date of a material revision it has not
 * accepted, is refused with a link to accept; a caller on an older but still
 * valid version passes with a notice. When the acceptance cannot be read the
 * turn is allowed, logged and counted rather than locking every account out.
 */
export async function checkTermsStanding(
  request: Request,
  userId: string,
): Promise<{ refusal: NextResponse } | { notice?: Record<string, string> }> {
  let standing: TermsStanding;
  try {
    standing = await readTermsStanding(userId);
  } catch (error) {
    logger.error({ error, userId }, '[terms-gate] terms acceptance unreadable; allowing the turn');
    recordFailure('database', 'terms_acceptance_unreadable');
    return {};
  }
  if (standing.kind === 'current') return {};
  if (standing.kind === 'required') {
    return { refusal: termsRefusal(request, standing) };
  }
  return { notice: termsNoticeHeaders(standing) };
}
