import 'server-only';

import type {
  CouncilConfig,
  CouncilEstimate,
  CouncilResolvedSeat,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { nextRequestPaidInCredits } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { createError } from '@/lib/errors';
import { getManagedUsageSummary } from '@/lib/services/managed-usage-summary-service';
import { readPlanWeeklyBudgetMicrousd } from '@/lib/services/usage-funding';

import {
  councilEstimate,
  defaultLimitMicrousd,
  limitToMicrousd,
  priceCouncil,
  type CouncilPayer,
} from './estimate';
import { modelForAddedAgent, resolveCouncilSeats, type CouncilModel } from './lineup';
import { readCouncilModels } from './resources';
import {
  defaultCouncilConfig,
  overCouncilBounds,
  readCouncilSettings,
  withinCouncilBounds,
  type CouncilSettings,
} from './settings';

/** What a council would be made of and use, for the setup screen and for the start alike. */
export interface PreparedCouncil {
  config: CouncilConfig;
  seats: CouncilResolvedSeat[];
  estimate: CouncilEstimate;
  settings: CouncilSettings;
  models: CouncilModel[];
  payer: CouncilPayer;
  limitMicrousd: number;
  /** The usual cost, for staff to compare with what was charged. Never sent to a client. */
  typicalMicrousd: number | null;
  /** Why it cannot start as it is, in words for the person. */
  problem: { code: string; message: string } | null;
}

/**
 * Who pays for a council started now, by the rule the usage screens use. An
 * unreadable summary is taken for the plan: no credit figure is shown on a guess.
 */
export async function readCouncilPayer(
  db: DatabaseAdapter,
  userId: string,
): Promise<{ payer: CouncilPayer; weekLeftPercent: number | null }> {
  const [weeklyBudgetMicrousd, summary] = await Promise.all([
    readPlanWeeklyBudgetMicrousd(db, userId),
    getManagedUsageSummary(db, userId).catch((error: unknown) => {
      logger.warn({ error, userId }, '[council] usage could not be read for an estimate');
      return null;
    }),
  ]);
  const inCredits = summary !== null && nextRequestPaidInCredits(summary);
  const used = summary?.weekly_usage_percentage;
  return {
    payer: { funding: inCredits ? 'credits' : 'plan', weeklyBudgetMicrousd },
    weekLeftPercent: typeof used === 'number' ? Math.max(0, 100 - used) : null,
  };
}

export async function prepareCouncil(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  sharedTokens: number;
}): Promise<PreparedCouncil> {
  const { db, userId, organizationId, planTier } = input;
  const [settings, available, paid] = await Promise.all([
    readCouncilSettings(),
    readCouncilModels({ db, userId, organizationId, planTier }),
    readCouncilPayer(db, userId),
  ]);
  const config = withinCouncilBounds(input.config ?? defaultCouncilConfig(settings), settings);
  const seats = resolveCouncilSeats({
    config,
    models: available.models,
    preferred: settings.preferred,
    refusal: available.refusal,
    contextTokens: input.sharedTokens,
  });
  const addedId = config.delegation
    ? modelForAddedAgent({
        config,
        role: 'researcher',
        models: available.models,
        inUse: seats.flatMap((seat) => seat.model ?? []),
        contextTokens: input.sharedTokens,
      })
    : null;
  const cost = priceCouncil({
    config,
    seats,
    sharedTokens: input.sharedTokens,
    planTier,
    added: available.models.find((model) => model.id === addedId) ?? null,
  });
  const { payer, weekLeftPercent } = paid;
  const chosen = config.limits.spend ? limitToMicrousd(config.limits.spend, payer) : null;
  const limitMicrousd = Math.min(
    settings.runCeilingMicrousd,
    chosen ?? defaultLimitMicrousd(cost, settings.runCeilingMicrousd),
  );
  const typicalPercent =
    payer.funding === 'plan' && payer.weeklyBudgetMicrousd
      ? (cost.typicalMicrousd / payer.weeklyBudgetMicrousd) * 100
      : null;
  const shortfall =
    typicalPercent !== null && weekLeftPercent !== null && typicalPercent > weekLeftPercent
      ? 'This usually needs more than what is left of your week, so the council may have to wait.'
      : null;

  const blocked = seats.find((seat) => seat.issue !== null);
  const unpriced = cost.unpriced.length > 0;
  const over = overCouncilBounds(config, settings);
  const problem = over
    ? { code: 'council_too_large', message: over }
    : blocked?.issue
      ? { code: 'council_seat_unavailable', message: `${blocked.name}: ${blocked.issue.message}` }
      : unpriced
        ? {
            code: 'council_unpriced',
            message: 'One of the models has no price right now, so a limit cannot be kept.',
          }
        : config.limits.spend && chosen === null
          ? {
              code: 'council_limit_unusable',
              message: 'This limit does not fit how your usage is paid for. Set it again.',
            }
          : limitMicrousd < cost.necessaryMicrousd
            ? {
                code: 'council_limit_too_low',
                message:
                  'This limit is lower than what a council of this size needs. Raise it, or take somebody out.',
              }
            : null;
  return {
    config,
    seats,
    estimate: councilEstimate({ config, seats, cost, limitMicrousd, payer, shortfall }),
    settings,
    models: available.models,
    payer,
    limitMicrousd,
    typicalMicrousd: unpriced ? null : cost.typicalMicrousd,
    problem,
  };
}

export function refusePreparedCouncil(prepared: PreparedCouncil): void {
  if (!prepared.problem) return;
  throw createError
    .badRequest(prepared.problem.message, { code: prepared.problem.code })
    .asUserSafe();
}
