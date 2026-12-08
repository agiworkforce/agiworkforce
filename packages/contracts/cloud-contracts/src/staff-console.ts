import { z } from 'zod';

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
