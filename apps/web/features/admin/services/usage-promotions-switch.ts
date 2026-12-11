import 'server-only';

import {
  USAGE_PROMOTIONS_OFF_STATUS,
  USAGE_PROMOTIONS_ON_STATUS,
} from '@/lib/feature-flags/flag-admin-service';
import { FLAG_ON_VARIANT } from '@/lib/feature-flags/flag-definition';
import { getFlagDefinition } from '@/lib/feature-flags/flag-store';
import { USAGE_PROMOTIONS_FLAG_KEY } from '@/lib/feature-flags/usage-promotions';
import { resolveActorLabels, type AuditViewer } from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';

export interface UsagePromotionsSwitchState {
  /** Whether promotions act for everyone by default; rules on the flag can still narrow it. */
  on: boolean;
  /** Targeting rules on the flag, which can turn promotions on or off for some accounts only. */
  targetingRules: number;
  lastChange: { on: boolean; changedAt: string; changedBy: string | null } | null;
}

interface SwitchChangeRow {
  user_id: string | null;
  created_at: Date | string;
  status: string | null;
}

/** What the usage-promotions switch reads now and who last changed it from the console. */
export async function readUsagePromotionsSwitch(
  viewer?: AuditViewer,
  nowMs: number = Date.now(),
): Promise<UsagePromotionsSwitchState> {
  const [definition, changes] = await Promise.all([
    getFlagDefinition(USAGE_PROMOTIONS_FLAG_KEY),
    getNeonDb().query<SwitchChangeRow>(
      `select user_id, created_at, details->>'status' as status
         from public.security_audit_logs
        where event_type = 'feature_flag_changed'
          and details->>'resource_id' = $1
          and details->>'status' = any($2::text[])
        order by created_at desc
        limit 1`,
      [USAGE_PROMOTIONS_FLAG_KEY, [USAGE_PROMOTIONS_ON_STATUS, USAGE_PROMOTIONS_OFF_STATUS]],
    ),
  ]);
  const live =
    definition !== null &&
    definition.archivedAt === null &&
    !definition.killSwitch &&
    (definition.expiresAt === null || Date.parse(definition.expiresAt) > nowMs);
  const [lastChange] = changes;
  const labels = await resolveActorLabels([lastChange?.user_id], undefined, viewer);
  return {
    on: live && definition.defaultVariant === FLAG_ON_VARIANT,
    targetingRules: live ? definition.rules.length : 0,
    lastChange: lastChange
      ? {
          on: lastChange.status === USAGE_PROMOTIONS_ON_STATUS,
          changedAt: new Date(lastChange.created_at).toISOString(),
          changedBy:
            lastChange.user_id === null
              ? null
              : (labels.get(lastChange.user_id) ?? lastChange.user_id),
        }
      : null,
  };
}
