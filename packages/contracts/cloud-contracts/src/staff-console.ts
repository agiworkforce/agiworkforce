import { z } from 'zod';
import { SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER } from '@agiworkforce/types';

import { COUNCIL_HOLD_REASONS, CouncilFunctionSchema } from './council';

/**
 * The bodies the staff console sends to the CEO-only access routes: staff roles,
 * the limits that bound them, and the test-account registry. The web routes parse
 * with these and the console panels send what they describe, so the two cannot
 * drift. What each body may do is decided on the server (the capability registry
 * in apps/web); these schemas only fix the shape.
 */

export const STAFF_ROLES_PATH = '/api/admin/staff-roles';
export const STAFF_LIMITS_PATH = '/api/admin/staff-roles/limits';
export const TEST_ACCOUNTS_PATH = '/api/admin/test-accounts';

export const STAFF_CONSOLE_ROLES = [
  'support',
  'finance',
  'operations',
  'engineering',
  'analyst',
] as const;
export const StaffConsoleRoleSchema = z.enum(STAFF_CONSOLE_ROLES);
export type StaffConsoleRole = z.infer<typeof StaffConsoleRoleSchema>;

const AccountIdSchema = z.string().trim().min(1).max(255);

export const StaffRoleGrantRequestSchema = z.object({
  userId: AccountIdSchema,
  role: StaffConsoleRoleSchema,
  confirm: z.literal(true),
});
export type StaffRoleGrantRequest = z.infer<typeof StaffRoleGrantRequestSchema>;

export const StaffRoleRevokeRequestSchema = z.object({
  userId: AccountIdSchema,
  confirm: z.literal(true),
});
export type StaffRoleRevokeRequest = z.infer<typeof StaffRoleRevokeRequestSchema>;

/** A change to the staff limits, or the rollback of the last one. Keys are checked by the server against the limit definitions. */
export const StaffLimitsChangeRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set'),
    limits: z.record(z.string(), z.number()).refine((limits) => Object.keys(limits).length > 0),
    confirm: z.literal(true),
  }),
  z.object({ action: z.literal('rollback'), confirm: z.literal(true) }),
]);
export type StaffLimitsChangeRequest = z.infer<typeof StaffLimitsChangeRequestSchema>;

const SettingValueSchema = z.union([
  z.number(),
  z.boolean(),
  z.string().max(240),
  z.array(z.string().max(240)).max(100),
]);

/**
 * A change to one registry setting, or the rollback of its last change. The key and
 * the value are checked by the server against the setting's definition (type, bounds,
 * owner); a rollback names the value the person was shown it would restore, `null`
 * for clearing the stored value, so a proof given for one restore is not spent on another.
 */
export const SettingChangeRequestSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('set'),
      key: z.string().min(2).max(64),
      value: SettingValueSchema,
      confirm: z.string().max(120).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('rollback'),
      key: z.string().min(2).max(64),
      expected: SettingValueSchema.nullable(),
      confirm: z.string().max(120).optional(),
    })
    .strict(),
]);
export type SettingChangeRequest = z.infer<typeof SettingChangeRequestSchema>;

export const TEST_ACCOUNT_REASON_MAX_LENGTH = 280;

export const TestAccountRegisterRequestSchema = z.object({
  userId: AccountIdSchema,
  reason: z.string().trim().min(1).max(TEST_ACCOUNT_REASON_MAX_LENGTH),
  confirm: z.literal(true),
});
export type TestAccountRegisterRequest = z.infer<typeof TestAccountRegisterRequestSchema>;

export const TestAccountRemoveRequestSchema = z.object({
  userId: AccountIdSchema,
  confirm: z.literal(true),
});
export type TestAccountRemoveRequest = z.infer<typeof TestAccountRemoveRequestSchema>;

/**
 * Set or clear the plan a registered test account is served as. The plans are
 * the catalog's self-serve individual plans; null clears the override. The
 * server re-checks the registry and the account's own billing on every write.
 */
export const TestAccountPlanOverrideRequestSchema = z.object({
  userId: AccountIdSchema,
  planOverride: z.enum(SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER).nullable(),
  confirm: z.literal(true),
});
export type TestAccountPlanOverrideRequest = z.infer<typeof TestAccountPlanOverrideRequestSchema>;

/**
 * The step-up scope of a plan override: the proof names the account and the
 * plan, so a proof for one change cannot be spent on another.
 */
export function testAccountPlanOverrideStepUpScope(
  userId: string,
  planOverride: string | null,
): string {
  return `${userId}:plan:${planOverride ?? 'none'}`;
}

/**
 * The bodies of the routing control (docs/specs/ceo-dashboard/runtime-routing.md): set which
 * managed route serves a model, roll that back, or propose a change for the CEO. A stage is
 * `off`, `cohort`, `percent:1` to `percent:99`, or `all`.
 */
export const ROUTE_OVERRIDE_STAGE_PATTERN = /^(?:off|cohort|all|percent:[1-9][0-9]?)$/;

export type RouteOverrideStage = 'off' | 'cohort' | 'all' | `percent:${number}`;

const MAX_ROUTE_COHORT_ACCOUNTS = 500;
const RouteModelKeySchema = z.string().trim().min(1).max(120);
const RouteProviderSchema = z.string().trim().min(1).max(64);
export const RouteOverrideStageSchema = z
  .string()
  .trim()
  .regex(ROUTE_OVERRIDE_STAGE_PATTERN, 'Stage is off, cohort, percent:1 to percent:99, or all')
  .transform((value) => value as RouteOverrideStage);

export const RouteOverrideSetSchema = z
  .object({
    modelKey: RouteModelKeySchema,
    provider: RouteProviderSchema,
    stage: RouteOverrideStageSchema,
    confirm: z.string().max(200),
    cohortAccountIds: z
      .array(z.string().trim().min(1).max(200))
      .max(MAX_ROUTE_COHORT_ACCOUNTS)
      .optional(),
  })
  .strict();

/**
 * The step-up scope of a route change: the proof names the model, the provider and the
 * stage, so a proof for one change cannot be spent on another. Each part is encoded, so
 * no two different changes share a scope. A rollback names only the model it stops.
 */
export function routeOverrideStepUpScope(
  modelKey: string,
  provider: string,
  stage: string,
): string {
  return `route:${encodeURIComponent(modelKey)}:${encodeURIComponent(provider)}:${stage}`;
}

export function routeRollbackStepUpScope(modelKey: string): string {
  return `route:${encodeURIComponent(modelKey)}:rollback`;
}

export const RouteOverrideRollbackSchema = z
  .object({ modelKey: RouteModelKeySchema, confirm: z.string().max(200) })
  .strict();

export const RouteOverrideProposalSchema = z
  .object({
    modelKey: RouteModelKeySchema,
    provider: RouteProviderSchema,
    stage: RouteOverrideStageSchema,
  })
  .strict();

/**
 * The staff overview statistics: `GET /api/admin/overview`, optionally narrowed to one
 * section and to a number of days. A role is answered only the sections it holds, so the
 * names are the contract and the route decides which of them a caller may open.
 */
export const OVERVIEW_STATS_PATH = '/api/admin/overview';
export const OVERVIEW_SECTION_PARAM = 'section';
export const OVERVIEW_DAYS_PARAM = 'days';
export const OVERVIEW_SECTIONS = ['people', 'usage', 'money', 'broken'] as const;
export type OverviewSection = (typeof OVERVIEW_SECTIONS)[number];

/**
 * How Council is doing across every customer account: `GET /api/admin/council`. Totals,
 * rates and percentiles only: no account id, no question, no answer and no note, because
 * a note is text a person may read about their own council.
 *
 * `cost` is present for a role that reads provider cost, and `charges`, what customers were
 * charged, for one that reads revenue.
 */
export const ADMIN_COUNCIL_PATH = '/api/admin/council';

/** Why a council went to its final decision before the work was done. */
export const COUNCIL_WRAP_UP_REASONS = [
  'person',
  'spend_limit',
  'usage_limit',
  'time_limit',
  'token_limit',
] as const;

/**
 * Why a call failed for good. The sentence stored for the person is sorted into one of these
 * on the server and never sent.
 */
export const COUNCIL_CALL_FAILURES = [
  'busy',
  'timed_out',
  'declined',
  'empty',
  'too_long',
  'unavailable',
  'over_limit',
  'interrupted',
  'other',
] as const;
export type CouncilCallFailure = (typeof COUNCIL_CALL_FAILURES)[number];

const CountSchema = z.number().int().min(0);
const ShareSchema = z.number().min(0).max(1).nullable();
const AmountSchema = z.number().min(0);

export const AdminCouncilCostSchema = z.object({
  /** What the provider cost ledger holds for councils in the window. */
  providerCostMicrousd: AmountSchema,
  providerCostPerCouncilMicrousd: AmountSchema.nullable(),
  /** Charged over estimated, for the ended councils whose estimate states an amount. */
  chargedOfEstimate: AmountSchema.nullable(),
  estimatedCouncils: CountSchema,
  /** Charged over the limit each ended council ran under. */
  chargedOfLimit: AmountSchema.nullable(),
  /** `share` is this function's part of everything councils in the window were charged. */
  byFunction: z.array(
    z.object({ function: CouncilFunctionSchema, calls: CountSchema, share: ShareSchema }),
  ),
  byMaker: z.array(z.object({ maker: z.string(), providerCostMicrousd: AmountSchema })),
});
export type AdminCouncilCost = z.infer<typeof AdminCouncilCostSchema>;

export const AdminCouncilChargesSchema = z.object({
  /** Per ended council. */
  averageMicrousd: AmountSchema.nullable(),
  medianMicrousd: AmountSchema.nullable(),
  p95Microusd: AmountSchema.nullable(),
  /** Over the councils whose estimate states an amount, so the two compare like with like. */
  averageEstimatedMicrousd: AmountSchema.nullable(),
  averageChargedWhereEstimatedMicrousd: AmountSchema.nullable(),
  byFunction: z.array(z.object({ function: CouncilFunctionSchema, chargeMicrousd: AmountSchema })),
  byMaker: z.array(z.object({ maker: z.string(), chargeMicrousd: AmountSchema })),
});
export type AdminCouncilCharges = z.infer<typeof AdminCouncilChargesSchema>;

export const AdminCouncilReportSchema = z.object({
  available: z.literal(true),
  from: z.string().datetime(),
  to: z.string().datetime(),
  councils: z.object({
    started: CountSchema,
    completed: CountSchema,
    partial: CountSchema,
    failed: CountSchema,
    cancelled: CountSchema,
    running: CountSchema,
    held: CountSchema,
    /** Completed over completed, partial and failed. A council its owner stopped is in neither. */
    successRate: ShareSchema,
  }),
  /** Per ended council. Time spent paused does not count. */
  workingTime: z.object({ medianMs: AmountSchema.nullable(), p95Ms: AmountSchema.nullable() }),
  /** Averages per ended council, and the share of all their input that came from a cache. */
  tokens: z.object({
    averageInput: AmountSchema.nullable(),
    averageOutput: AmountSchema.nullable(),
    averageCachedInput: AmountSchema.nullable(),
    cachedInputShare: ShareSchema,
  }),
  /** Shares of every council started in the window. */
  endedEarly: z.array(
    z.object({
      reason: z.enum(COUNCIL_WRAP_UP_REASONS),
      councils: CountSchema,
      share: ShareSchema,
    }),
  ),
  waiting: z.array(
    z.object({ reason: z.enum(COUNCIL_HOLD_REASONS), councils: CountSchema, share: ShareSchema }),
  ),
  calls: z.object({
    finished: CountSchema,
    failed: CountSchema,
    failureRate: ShareSchema,
    /** Attempts beyond the first, whatever became of the call. */
    retries: CountSchema,
    failures: z.array(
      z.object({ provider: z.string(), reason: z.enum(COUNCIL_CALL_FAILURES), calls: CountSchema }),
    ),
    /** Results taken from an identical earlier one, with no model called. */
    reused: CountSchema,
    reusedShare: ShareSchema,
  }),
  /** Read now, whatever the window: councils a worker should be driving that have not moved. */
  stuck: z.object({ councils: CountSchema, afterMinutes: CountSchema }),
  cost: AdminCouncilCostSchema.optional(),
  charges: AdminCouncilChargesSchema.optional(),
});
export type AdminCouncilReport = z.infer<typeof AdminCouncilReportSchema>;

export const AdminCouncilReplySchema = z.discriminatedUnion('available', [
  AdminCouncilReportSchema,
  /** The database does not hold the council tables yet. */
  z.object({ available: z.literal(false) }),
]);
export type AdminCouncilReply = z.infer<typeof AdminCouncilReplySchema>;
