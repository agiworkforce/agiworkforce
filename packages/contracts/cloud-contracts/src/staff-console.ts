import { z } from 'zod';
import { SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER } from '@agiworkforce/types';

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
