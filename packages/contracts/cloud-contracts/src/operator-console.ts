import { z } from 'zod';

/**
 * Request contracts of the founder console's platform-operator routes. Each
 * route parses its body with the schema here and its panel builds the body to
 * the same shape, so the two cannot drift. Every route behind these paths
 * requires a platform operator; nothing here grants access.
 */

export const OPERATOR_DATA_REGION_PATH = '/api/admin/data-region';
export const OPERATOR_MANDATORY_RESTRICTIONS_PATH =
  '/api/admin/feature-flags/mandatory-restrictions';
export const OPERATOR_STALE_FLAGS_PATH = '/api/admin/feature-flags/stale';
export const OPERATOR_FREE_PROGRAM_PATH = '/api/admin/free-program';
export const OPERATOR_PLATFORM_LEVERS_PATH = '/api/admin/platform-levers';
export const OPERATOR_SETTINGS_PATH = '/api/admin/settings';
export const OPERATOR_PRODUCT_UPDATES_PATH = '/api/admin/product-updates';
export const OPERATOR_SUPPORT_ACCESS_PATH = '/api/admin/support-access';

/**
 * Completing a workspace's pending region move. The region is checked against
 * the data residency registry by the route, which owns that list.
 */
export const OperatorRegionMoveCompleteSchema = z
  .object({
    organizationId: z.string().trim().min(1).max(255),
    region: z.string().trim().min(1).max(32),
  })
  .strict();
export type OperatorRegionMoveComplete = z.infer<typeof OperatorRegionMoveCompleteSchema>;

export const OPERATOR_MANDATORY_RESTRICTION_KINDS = Object.freeze([
  'route',
  'model',
  'developer',
  'operator',
  'gateway',
] as const);
export type OperatorMandatoryRestrictionKind =
  (typeof OPERATOR_MANDATORY_RESTRICTION_KINDS)[number];

export const OperatorMandatoryRestrictionChangeSchema = z
  .object({
    kind: z.enum(OPERATOR_MANDATORY_RESTRICTION_KINDS),
    id: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export type OperatorMandatoryRestrictionChange = z.infer<
  typeof OperatorMandatoryRestrictionChangeSchema
>;

export const OperatorMandatoryRestrictionLiftSchema =
  OperatorMandatoryRestrictionChangeSchema.extend({
    confirm: z.string().max(300).optional(),
  }).strict();
export type OperatorMandatoryRestrictionLift = z.infer<
  typeof OperatorMandatoryRestrictionLiftSchema
>;

export const OPERATOR_STALE_FLAG_REASONS = Object.freeze([
  'expired',
  'fully_rolled_out',
  'killed_and_forgotten',
  'no_declared_reader',
  'version_disable_left_in_place',
] as const);

export const OperatorStaleFlagSchema = z.object({
  key: z.string(),
  reason: z.enum(OPERATOR_STALE_FLAG_REASONS),
  ageDays: z.number(),
  updatedAt: z.string(),
  expiresAt: z.string().nullable(),
  killSwitch: z.boolean(),
});
export type OperatorStaleFlag = z.infer<typeof OperatorStaleFlagSchema>;

/** What the stale-flags read answers; the clean-up takes no body. */
export const OperatorStaleFlagsListSchema = z.object({
  stale: z.array(OperatorStaleFlagSchema),
  misconfigured: z.array(z.object({ key: z.string(), problems: z.array(z.string()) })),
  staleAfterDays: z.number(),
});
export type OperatorStaleFlagsList = z.infer<typeof OperatorStaleFlagsListSchema>;

export const OperatorStaleFlagsCleanUpResultSchema = z.object({
  archived: z.array(OperatorStaleFlagSchema),
  retained: z.array(OperatorStaleFlagSchema),
});
export type OperatorStaleFlagsCleanUpResult = z.infer<typeof OperatorStaleFlagsCleanUpResultSchema>;

export const OperatorFreeProgramChangeSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('set'),
      settings: z.record(z.string(), z.unknown()),
      confirm: z.string().max(200).optional(),
    })
    .strict(),
  z.object({ action: z.literal('rollback'), confirm: z.string().max(200).optional() }).strict(),
]);
export type OperatorFreeProgramChange = z.infer<typeof OperatorFreeProgramChangeSchema>;

export const OperatorPlatformLeverChangeSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('set'),
      key: z.string().trim().min(1).max(120),
      setting: z.enum(['on', 'off']),
      confirm: z.string().max(200).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('rollback'),
      key: z.string().trim().min(1).max(120),
      confirm: z.string().max(200).optional(),
    })
    .strict(),
]);
export type OperatorPlatformLeverChange = z.infer<typeof OperatorPlatformLeverChangeSchema>;

export const OperatorProductUpdateAnnounceSchema = z
  .object({ release: z.string().min(1).max(64) })
  .strict();
export type OperatorProductUpdateAnnounce = z.infer<typeof OperatorProductUpdateAnnounceSchema>;

export const SUPPORT_ACCESS_SCOPES = Object.freeze([
  'conversations',
  'files',
  'projects',
  'connectors',
  'billing',
  'audit_logs',
  'workspace_settings',
  'background_jobs',
] as const);
export type SupportAccessScope = (typeof SUPPORT_ACCESS_SCOPES)[number];

/** The scopes some console page reads content with. An access to any other opens nothing yet. */
export const SUPPORT_ACCESS_SCOPES_WITH_A_PAGE = Object.freeze([
  'background_jobs',
] as const satisfies readonly SupportAccessScope[]);
export type SupportAccessScopeWithAPage = (typeof SUPPORT_ACCESS_SCOPES_WITH_A_PAGE)[number];

export const SUPPORT_ACCESS_PURPOSES = Object.freeze([
  'support',
  'security',
  'abuse',
  'legal',
  'customer_consent',
] as const);
export type SupportAccessPurpose = (typeof SUPPORT_ACCESS_PURPOSES)[number];

/** Counted from the request, not from the approval. */
export const MAX_SUPPORT_ACCESS_TTL_MS = 8 * 60 * 60_000;
/** How long access lasts from its approval when nobody asks for another time. */
export const DEFAULT_SUPPORT_ACCESS_TTL_MS = 60 * 60_000;
export const MIN_SUPPORT_ACCESS_REASON_LENGTH = 20;

const SupportAccessRequestSchema = z.object({
  action: z.literal('request'),
  organizationId: z.string().uuid(),
  reason: z.string().min(MIN_SUPPORT_ACCESS_REASON_LENGTH).max(2_000),
  ticketRef: z.string().min(3).max(128),
  purpose: z.enum(SUPPORT_ACCESS_PURPOSES),
  scopes: z.array(z.enum(SUPPORT_ACCESS_SCOPES)).min(1),
});

const SupportAccessDecisionSchema = z.object({
  action: z.enum(['approve', 'deny', 'revoke']),
  grantId: z.string().uuid(),
  ttlMs: z.number().int().positive().max(MAX_SUPPORT_ACCESS_TTL_MS).optional(),
});

/** Requesting and deciding are separate calls: the second operator is the control. */
export const OperatorSupportAccessBodySchema = z.discriminatedUnion('action', [
  SupportAccessRequestSchema,
  SupportAccessDecisionSchema,
]);
export type OperatorSupportAccessBody = z.infer<typeof OperatorSupportAccessBodySchema>;
