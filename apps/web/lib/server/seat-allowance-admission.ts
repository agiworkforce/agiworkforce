import 'server-only';

import { isTeamPlanTier } from '@agiworkforce/types';
import {
  getPlanUsageBudgetMicrousd,
  type VersionedPlanTier,
} from '@/lib/server/managed-usage-policy';

const STANDARD_SEAT_SETTING = 'agi.standard_seat_allowance_microusd';
const PREMIUM_SEAT_SETTING = 'agi.premium_seat_allowance_microusd';

const USER_ID_ARGUMENT = '$1::text';

/**
 * Tells admission (0498) what one Standard and one Premium seat include in a
 * period, so that it can hold a seat that changes hands to its allowance. The
 * values are transaction-local and set in the statement that reserves: the
 * function's first argument is made to depend on them, so Postgres evaluates
 * them first. They are whole numbers from the plan catalog, never input.
 */
export function withSeatAllowances(sql: string, allowance: VersionedPlanTier): string {
  if (!isTeamPlanTier(allowance.tier)) return sql;
  if (!sql.includes(USER_ID_ARGUMENT)) {
    throw new Error('A reservation statement must take the user id as $1::text');
  }
  const { catalogVersion } = allowance;
  const settings = [
    [STANDARD_SEAT_SETTING, getPlanUsageBudgetMicrousd({ tier: 'team', catalogVersion })],
    [PREMIUM_SEAT_SETTING, getPlanUsageBudgetMicrousd({ tier: 'team_premium', catalogVersion })],
  ] as const;
  const applied = settings
    .map(([name, microusd]) => `set_config('${name}', '${Math.trunc(microusd)}', true)`)
    .join(' || ');
  const dependent = sql.replace(
    USER_ID_ARGUMENT,
    () => `case when seat_allowance.applied is not null then ${USER_ID_ARGUMENT} end`,
  );
  return `select reserved.*
            from (select ${applied} as applied) seat_allowance
            cross join lateral (${dependent}) reserved`;
}
