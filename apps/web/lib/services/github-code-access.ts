import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  planIncludesAgiCode,
  type BillingPlanTier,
  type WorkspaceCodeAct,
} from '@agiworkforce/types';
import { resolveActiveOrganizationId } from './active-workspace-service';
import { resolveEntitlementBundle } from './entitlement-resolution';
import { evaluateManagedComputeAccess } from './managed-compute-access';
import { assertWorkspaceCodeAccess } from './organization-policy-code-gate';

export type GitHubCodeRefusal = 'workspace_code' | 'no_plan' | 'managed_compute';

/**
 * A refusal carries a code for logs and no reason text: the reasons name the
 * installer's billing state or an administrator's policy wording, and every
 * caller answers on a GitHub thread that may be public.
 */
export type GitHubCodeAccess =
  | { allowed: true; planTier: BillingPlanTier; organizationId: string | null }
  | {
      allowed: false;
      refusal: GitHubCodeRefusal;
      code: string;
      organizationId: string | null;
    };

/**
 * The entitlement half of the gate, for a workspace already chosen: the plan
 * must include Code, and the subscription, the workspace's managed-compute
 * policy, its Code switch and its spend limits must all admit managed work.
 * GitHub starts this work on the installer's behalf with no client to judge,
 * so it asks as `automation`, as scheduled work does. A rule that cannot be
 * read throws, and the caller refuses.
 */
export async function reauthorizeGitHubCodeWork(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<GitHubCodeAccess> {
  const entitlement = await resolveEntitlementBundle(db, userId);
  if (!planIncludesAgiCode(entitlement.plan)) {
    return { allowed: false, refusal: 'no_plan', code: 'plan_excludes_code', organizationId };
  }
  const decision = await evaluateManagedComputeAccess(
    db,
    userId,
    entitlement.subscription,
    'automation',
    { organizationId },
    'code',
  );
  if (!decision.allowed) {
    return { allowed: false, refusal: 'managed_compute', code: decision.code, organizationId };
  }
  return { allowed: true, planTier: entitlement.plan, organizationId };
}

/**
 * The one gate every Code action a GitHub event starts passes (a coding task
 * from a mention, an automatic or requested pull request review), so none of
 * them can skip what the Code HTTP routes enforce. The installer's active
 * workspace governs, as it does for a Code route with no workspace selector,
 * and that workspace is the one the entitlement half is asked about.
 */
export async function authorizeGitHubCodeWork(
  db: DatabaseAdapter,
  userId: string,
  act: WorkspaceCodeAct,
): Promise<GitHubCodeAccess> {
  const workspace = await assertWorkspaceCodeAccess(db, userId, act);
  if (!workspace.allowed) {
    return {
      allowed: false,
      refusal: 'workspace_code',
      code: workspace.code,
      organizationId: workspace.organizationId,
    };
  }
  // The Code gate names a workspace only when that workspace saved Code
  // controls. One that never did still governs: its spend limits and billing
  // hold apply, and its sessions belong to it, so it is resolved here rather
  // than read as the personal workspace.
  const organizationId =
    workspace.organizationId ?? (await resolveActiveOrganizationId(db, userId));
  return reauthorizeGitHubCodeWork(db, userId, organizationId);
}
