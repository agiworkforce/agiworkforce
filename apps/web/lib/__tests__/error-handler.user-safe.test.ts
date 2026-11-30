import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_UNRECOGNIZED_MESSAGE,
  DenialErrorCode,
  ErrorCode,
  UnrecognizedBillingPlanError,
} from '@agiworkforce/types';

import { handleError, withErrorHandler } from '@/lib/error-handler';
import { AppError, createError, type ErrorCodeValue } from '@/lib/errors';
import { WORKSPACE_POLICY_UNAVAILABLE_DECISION } from '@/lib/services/organization-policy-evaluator';

async function bodyOf(response: Response) {
  return (await response.json()) as { error: { code: string; message: string } };
}

describe('handleError message exposure', () => {
  it('replaces an unmarked 503 message with generic text', async () => {
    const response = handleError(
      createError.serviceUnavailable('Failed to connect to MCP server: ECONNREFUSED 10.0.0.4'),
    );
    expect(response.status).toBe(503);
    expect((await bodyOf(response)).error.message).toBe('Service temporarily unavailable');
  });

  it('tells a client when to try an unavailable dependency again', () => {
    const response = handleError(
      createError.serviceUnavailable('Unable to verify account status.'),
    );
    expect(response.status).toBe(503);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('gives no retry hint for a capability this deployment does not offer', () => {
    const response = handleError(createError.capabilityUnavailable('Not offered here.'));
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBeNull();
  });

  it('delivers a 503 message marked user-safe', async () => {
    const reason = WORKSPACE_POLICY_UNAVAILABLE_DECISION.reason;
    const response = handleError(createError.serviceUnavailable(reason).asUserSafe());
    expect(response.status).toBe(503);
    expect((await bodyOf(response)).error.message).toBe(reason);
  });

  it('delivers every denial reason, so a caller can tell upgrade from switched off', async () => {
    for (const code of Object.values(DenialErrorCode)) {
      const reason = `Denied because ${code}`;
      // DenialErrorCode is still a sibling union of ErrorCode rather than a
      // member of it; folding the two together is the open w3-taxonomy item.
      const response = handleError(new AppError(code as ErrorCodeValue, reason, 403));
      expect((await bodyOf(response)).error.message, code).toBe(reason);
    }
  });

  it('answers an unrecognised stored plan with the typed 409 and the support line, never the key', async () => {
    const handler = withErrorHandler(async (_request: Request) => {
      throw new UnrecognizedBillingPlanError('business_legacy');
    });
    const response = await handler(new Request('https://app.example.com/api/x'));
    expect(response.status).toBe(409);
    const body = await bodyOf(response);
    expect(body.error).toEqual({
      code: ErrorCode.BILLING_PLAN_UNRECOGNIZED,
      message: BILLING_PLAN_UNRECOGNIZED_MESSAGE,
    });
    expect(JSON.stringify(body)).not.toContain('business_legacy');
  });

  it('never exposes a raw thrown error', async () => {
    const handler = withErrorHandler(async (_request: Request) => {
      throw new Error('relation "secret_table" does not exist');
    });
    const response = await handler(new Request('https://app.example.com/api/x'));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await bodyOf(response))).not.toContain('secret_table');
  });

  it('wraps an unauthenticated route response in the envelope checked by mobile release', async () => {
    const handler = withErrorHandler(async (_request: Request) => {
      throw createError.unauthorized();
    });
    const response = await handler(new Request('https://app.example.com/api/terms/accept'));
    const body = (await response.json()) as {
      error?: { code?: string };
      requestId?: string;
    };

    expect(response.status).toBe(401);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(typeof body.error?.code).toBe('string');
    expect(typeof body.requestId).toBe('string');
  });
});
