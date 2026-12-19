import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getNextUpgradeTier, planCountLimitMessage } from '@agiworkforce/types';

import { AppError, ErrorCode } from '@/lib/errors';
import {
  DAILY_UPLOAD_LIMIT_CODE,
  UPLOAD_COUNT_UNAVAILABLE_CODE,
  WEEKLY_UPLOAD_LIMIT_CODE,
} from '@/lib/server/attachment-allowance';
import { admitCountedUse } from '@/lib/server/plan-count-store';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { UPGRADE_HREF } from '@/lib/services/managed-usage-request-service';

/**
 * Keys are `agi:avatar-uploads:daily:<userId>:<day>` and `agi:avatar-uploads:weekly:<userId>:<Monday>`,
 * a family of their own so a profile picture never spends a chat attachment's allowance.
 */
const AVATAR_COUNT_KEY_PREFIX = 'avatar-uploads';

/**
 * Admits one more profile picture upload against the plan's file-upload counts. An avatar goes to
 * the public bucket and is served at a public URL, so without a count one account could host
 * bytes there as fast as the presign rate limit lets it ask (WEB-AVATAR-PUBLIC-UNMETERED-01). A
 * refused upload spends nothing, and a count that cannot be kept refuses the upload rather than
 * letting it through uncounted.
 */
export async function admitAvatarUpload(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  now?: Date;
}): Promise<void> {
  const planTier = await resolveEntitledPlanTier(input.db, input.userId, {
    workspaceOrganizationId: input.organizationId,
  });
  const admission = await admitCountedUse({
    plan: planTier,
    feature: 'file_upload',
    keyPrefix: AVATAR_COUNT_KEY_PREFIX,
    userId: input.userId,
    ...(input.now ? { now: input.now } : {}),
  });
  if (admission.outcome === 'admitted') return;
  if (admission.outcome === 'unavailable') {
    throw new AppError(
      ErrorCode.SERVICE_UNAVAILABLE,
      'Uploads can’t be counted right now, so this picture was not uploaded. Try again in a moment.',
      503,
      { code: UPLOAD_COUNT_UNAVAILABLE_CODE },
    ).asUserSafe();
  }
  const { refusal } = admission;
  throw new AppError(
    ErrorCode.RATE_LIMIT_EXCEEDED,
    planCountLimitMessage(planTier, 'file_upload', refusal),
    429,
    {
      code: refusal.window === 'day' ? DAILY_UPLOAD_LIMIT_CODE : WEEKLY_UPLOAD_LIMIT_CODE,
      resets_at: refusal.resetsAt.toISOString(),
      ...(getNextUpgradeTier(planTier) === null
        ? {}
        : { recovery: { action: 'upgrade' as const, href: UPGRADE_HREF } }),
    },
  ).asUserSafe();
}
