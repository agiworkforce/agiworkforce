import 'server-only';

import type { NextRequest } from 'next/server';

import { logger } from '@/lib/logger';
import { SUPPORT_ANONYMOUS_MODEL_SHARE_KEY } from '@/features/admin/lib/settings-definitions';
import { checkRateLimit, rateLimitConfigs } from '@/lib/rate-limit';
import { clientNetworkRateLimitIdentifier } from '@/lib/rate-limit-network';
import { readSetting } from '@/lib/server/settings-registry';
import type { SupportModelCallGate } from '@/lib/support/agent';

const GLOBAL_MODEL_CALL_BUCKET = 'deployment';

/**
 * The daily ceilings on support model calls: one per asker (the account, or the
 * network when signed out: an IPv6 caller by its /64), a share of the deployment
 * ceiling for signed-out callers together (a governed setting), and one for the
 * deployment. Counted only when the
 * assistant is about to call a model, so refusals and cached answers are free.
 * The ask route and the conversation's assistant turn share it, so a customer
 * cannot double their allowance by switching entry point.
 */
export function supportModelCallGate(
  request: NextRequest,
  userId: string | null,
): SupportModelCallGate {
  return async () => {
    const asker = userId
      ? await checkRateLimit(request, 'support-agent-user-day', `user:${userId}`)
      : await checkRateLimit(
          request,
          'support-agent-anon-day',
          clientNetworkRateLimitIdentifier(request),
        );
    if (!asker.success) {
      logger.warn({ signedIn: userId !== null }, '[support-agent] asker reached the daily ceiling');
      return false;
    }
    if (!userId) {
      // Signed-out callers together may use only their share of the deployment
      // ceiling, so anonymous traffic cannot exhaust the assistant for customers.
      const share = await readSetting(SUPPORT_ANONYMOUS_MODEL_SHARE_KEY);
      const ceiling = rateLimitConfigs['support-agent-global-day'].limit;
      const anonymousLimit = Math.floor((ceiling * share) / 100);
      if (anonymousLimit <= 0) return false;
      const anonymous = await checkRateLimit(
        request,
        'support-agent-anon-global-day',
        GLOBAL_MODEL_CALL_BUCKET,
        null,
        anonymousLimit,
      );
      if (!anonymous.success) {
        logger.warn(
          { limit: anonymousLimit },
          '[support-agent] signed-out callers reached their share of the daily ceiling',
        );
        return false;
      }
    }
    const deployment = await checkRateLimit(
      request,
      'support-agent-global-day',
      GLOBAL_MODEL_CALL_BUCKET,
    );
    if (!deployment.success) {
      logger.error(
        { limit: deployment.limit },
        '[support-agent] deployment reached the daily model-call ceiling',
      );
      return false;
    }
    return true;
  };
}
