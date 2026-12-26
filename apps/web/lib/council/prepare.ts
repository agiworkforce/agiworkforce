import 'server-only';

import type {
  CouncilConfig,
  CouncilEstimate,
  CouncilResolvedSeat,
  CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { nextRequestPaidInCredits } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { isLockedDown } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { createError } from '@/lib/errors';
import { getManagedUsageSummary } from '@/lib/services/managed-usage-summary-service';
import { readPlanWeeklyBudgetMicrousd } from '@/lib/services/usage-funding';
import {
  resolveEntitlementBundle,
  usageAllowanceSubject,
} from '@/lib/services/entitlement-resolution';
import {
  getPlanFlagshipWeeklyUsageCapMicrousd,
  getPlanSessionUsageCapMicrousd,
  getPlanUsageBudgetMicrousd,
  getPlanWeeklyUsageCapMicrousd,
  MICROUSD_PER_LEDGER_CENT,
} from '@/lib/server/managed-usage-policy';

import {
  councilEstimate,
  defaultLimitMicrousd,
  limitToMicrousd,
  priceCouncil,
  type CouncilCost,
  type CouncilPayer,
} from './estimate';
import { modelForAddedAgent, resolveCouncilSeats, type CouncilModel } from './lineup';
import { readCouncilModels, readWorkspaceMaxEffort } from './resources';
import {
  defaultCouncilConfig,
  overCouncilBounds,
  readCouncilSettings,
  withinCouncilBounds,
  type CouncilSettings,
} from './settings';
import type { CouncilLimitation, CouncilState } from './state';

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
  maxEffort: CouncilState['maxEffort'];
  /** What this council goes without from its start. */
  limitations: CouncilLimitation[];
  /** Why it cannot start as it is, in words for the person. */
  problem: { code: string; message: string } | null;
}

/** A part of the plan that can run out while a council works, and what is left of it. */
interface PlanWindow {
  name: string;
  leftMicrousd: number;
  proprietaryOnly: boolean;
}

export interface CouncilFunds {
  payer: CouncilPayer;
  /** Empty where the plan sets none, or none could be read. */
  windows: PlanWindow[];
  /** What bought credits can pay once a window is empty. Zero while they are off or on hold. */
  creditsMicrousd: number;
}

/**
 * Who pays for a council started now, by the rule the usage screens use. An
 * unreadable summary is taken for the plan: no credit figure is shown on a guess.
 */
export async function readCouncilFunds(db: DatabaseAdapter, userId: string): Promise<CouncilFunds> {
  const [weeklyBudgetMicrousd, allowance, summary] = await Promise.all([
    readPlanWeeklyBudgetMicrousd(db, userId),
    resolveEntitlementBundle(db, userId).then(usageAllowanceSubject),
    getManagedUsageSummary(db, userId).catch((error: unknown) => {
      logger.warn({ error, userId }, '[council] usage could not be read for an estimate');
      return null;
    }),
  ]);
  const creditsMicrousd =
    summary?.overage_enabled === true && summary.prepaid_credits?.purchased.on_hold !== true
      ? (summary.credit_balance_cents ?? 0) * MICROUSD_PER_LEDGER_CENT
      : 0;
  // The share for proprietary models alone does not move a council to credits: once it is spent,
  // the council chooses open ones, which the plan pays for.
  const inCredits =
    summary !== null &&
    creditsMicrousd > 0 &&
    nextRequestPaidInCredits({ ...summary, flagship_weekly_usage_percentage: 0 });
  const left = (capMicrousd: number | null, usedPercent: number) =>
    capMicrousd === null || capMicrousd <= 0
      ? null
      : (capMicrousd * Math.max(0, 100 - usedPercent)) / 100;
  const windows = summary
    ? [
        {
          name: 'your current five-hour window',
          leftMicrousd: left(
            getPlanSessionUsageCapMicrousd(allowance),
            summary.session_usage_percentage,
          ),
          proprietaryOnly: false,
        },
        {
          name: 'this week’s share for proprietary models',
          leftMicrousd: left(
            getPlanFlagshipWeeklyUsageCapMicrousd(allowance),
            summary.flagship_weekly_usage_percentage,
          ),
          proprietaryOnly: true,
        },
        {
          name: 'your week',
          leftMicrousd: left(
            getPlanWeeklyUsageCapMicrousd(allowance),
            summary.weekly_usage_percentage,
          ),
          proprietaryOnly: false,
        },
        {
          name: 'your plan until it renews',
          leftMicrousd: left(getPlanUsageBudgetMicrousd(allowance), summary.usage_percentage),
          proprietaryOnly: false,
        },
      ]
    : [];
  return {
    payer: { funding: inCredits ? 'credits' : 'plan', weeklyBudgetMicrousd },
    windows: windows.flatMap((window) =>
      window.leftMicrousd === null ? [] : [{ ...window, leftMicrousd: window.leftMicrousd }],
    ),
    creditsMicrousd,
  };
}

/** What the person should know before a council that needs more than there is to pay it with. */
function shortfallOf(cost: CouncilCost, funds: CouncilFunds): string | null {
  if (funds.payer.funding === 'credits') {
    return cost.typicalMicrousd > funds.creditsMicrousd
      ? 'This usually needs more than the usage credits you have, so the council may have to wait.'
      : null;
  }
  const beyond = (window: PlanWindow) =>
    (window.proprietaryOnly ? cost.proprietaryMicrousd : cost.typicalMicrousd) -
    window.leftMicrousd;
  const short = funds.windows.filter((window) => beyond(window) > 0);
  if (!short[0]) return null;
  return `This usually needs more than what is left of ${short[0].name}, so ${
    Math.max(...short.map(beyond)) <= funds.creditsMicrousd
      ? 'the rest would be paid with your usage credits.'
      : 'the council may have to wait.'
  }`;
}

const LOCKED_DOWN = 'Lockdown mode is on, so nobody in the council can search the web or run code.';

export async function prepareCouncil(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  /** The limit the person was shown before the start, where the configuration sets none. */
  limit?: CouncilSpendLimit | undefined;
  /** The chat it is asked in, whose data can rule out some models. Null while it is not saved. */
  conversationId: string | null;
  sharedTokens: number;
}): Promise<PreparedCouncil> {
  const { db, userId, organizationId, planTier } = input;
  const [settings, available, funds, maxEffort, lockedDown] = await Promise.all([
    readCouncilSettings(),
    readCouncilModels({ ...input, conversationId: input.conversationId }),
    readCouncilFunds(db, userId),
    readWorkspaceMaxEffort(db, { userId, organizationId }),
    isLockedDown(db, userId),
  ]);
  const asked = withinCouncilBounds(input.config ?? defaultCouncilConfig(settings), settings);
  const withheld = lockedDown && (asked.webResearch || asked.codeExecution);
  const config = withheld ? { ...asked, webResearch: false, codeExecution: false } : asked;
  const { choices } = available;
  const seats = resolveCouncilSeats({
    config,
    models: available.models,
    choices,
    preferred: settings.preferred,
    refusal: available.refusal,
    contextTokens: input.sharedTokens,
  });
  const addedId = config.delegation
    ? modelForAddedAgent({
        config,
        role: 'researcher',
        models: choices,
        inUse: seats.flatMap((seat) => seat.model ?? []),
        contextTokens: input.sharedTokens,
      })
    : null;
  const cost = priceCouncil({
    config,
    seats,
    sharedTokens: input.sharedTokens,
    planTier,
    maxEffort,
    added: available.models.find((model) => model.id === addedId) ?? null,
  });
  const { payer } = funds;
  const wanted = config.limits.spend ?? input.limit ?? null;
  const chosen = wanted ? limitToMicrousd(wanted, payer) : null;
  const limitMicrousd = Math.min(
    settings.runCeilingMicrousd,
    chosen ?? defaultLimitMicrousd(cost, settings.runCeilingMicrousd, payer),
  );
  const shortfall =
    [withheld ? LOCKED_DOWN : null, shortfallOf(cost, funds)].filter(Boolean).join(' ') || null;
  const share = config.limits.agentSharePercent;
  const starved =
    share === null
      ? undefined
      : seats.find(
          (seat) => (cost.necessaryBySeat.get(seat.seatId) ?? 0) > (limitMicrousd * share) / 100,
        );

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
        : wanted && chosen === null
          ? {
              code: 'council_limit_unusable',
              message: 'This limit does not fit how your usage is paid for. Set it again.',
            }
          : limitMicrousd < cost.necessaryMicrousd && input.limit && !config.limits.spend
            ? {
                code: 'council_limit_outdated',
                message:
                  'What you are sending is larger than what this limit was worked out for. Look at the new estimate, then send it again.',
              }
            : limitMicrousd < cost.necessaryMicrousd
              ? {
                  code: 'council_limit_too_low',
                  message:
                    'This limit is lower than what a council of this size needs. Raise it, or take somebody out.',
                }
              : starved
                ? {
                    code: 'council_share_too_low',
                    message: `${starved.name} needs more than the share of the limit one agent may use. Raise that share, or the limit.`,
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
    maxEffort,
    limitations: withheld ? [{ text: LOCKED_DOWN, material: false, about: 'plan' }] : [],
    problem,
  };
}

export function refusePreparedCouncil(prepared: PreparedCouncil): void {
  if (!prepared.problem) return;
  throw createError
    .badRequest(prepared.problem.message, { code: prepared.problem.code })
    .asUserSafe();
}
