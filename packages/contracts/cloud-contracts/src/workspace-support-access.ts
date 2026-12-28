import { z } from 'zod';

import { SUPPORT_ACCESS_PURPOSES, SUPPORT_ACCESS_SCOPES } from './operator-console';

export const WORKSPACE_SUPPORT_ACCESS_PATH = '/api/settings/organization/support-access';

/** `withdrawn` is a request taken back before anybody approved it; `revoked` ended a live access. */
export const WORKSPACE_SUPPORT_ACCESS_STEPS = Object.freeze([
  'requested',
  'approved',
  'denied',
  'withdrawn',
  'revoked',
  'expired',
  'accessed',
  'refused',
] as const);
export type WorkspaceSupportAccessStep = (typeof WORKSPACE_SUPPORT_ACCESS_STEPS)[number];

/**
 * One step of staff access as the workspace's owners and admins read it. It names no person: not
 * who asked or approved, and not the member whose consent a request rests on.
 */
export const WorkspaceSupportAccessEntrySchema = z
  .object({
    id: z.string().min(1),
    step: z.enum(WORKSPACE_SUPPORT_ACCESS_STEPS),
    at: z.string().datetime(),
    purpose: z.enum(SUPPORT_ACCESS_PURPOSES).nullable(),
    reason: z.string().nullable(),
    data: z.array(z.enum(SUPPORT_ACCESS_SCOPES)),
    entriesRead: z.number().int().nonnegative().nullable(),
    accessUntil: z.string().datetime().nullable(),
    /** Whether that time was over when this was read, by the clock that ends the access. */
    ended: z.boolean(),
    /** Whether the log already has the step that ended the access this approval gave. */
    endLogged: z.boolean(),
  })
  .strict();
export type WorkspaceSupportAccessEntry = z.infer<typeof WorkspaceSupportAccessEntrySchema>;

export const WorkspaceSupportAccessPageSchema = z
  .object({
    entries: z.array(WorkspaceSupportAccessEntrySchema),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type WorkspaceSupportAccessPage = z.infer<typeof WorkspaceSupportAccessPageSchema>;
