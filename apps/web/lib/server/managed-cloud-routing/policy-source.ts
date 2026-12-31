import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  readInferenceKillSwitches,
  type InferenceKillSwitchRead,
} from '@/lib/feature-flags/inference-kill-switches';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { managedCloudDataRegion, readOrganizationRegion } from '@/lib/server/data-region';
import { getNeonDb } from '@/lib/server/neon-db';
import { chosenSlotsForAuto } from '@/lib/server/platform-services';
import { readProviderTrainingOptOut } from '@/lib/server/provider-training-opt-out';
import { resolveEffectiveSubscription } from '@/lib/services/entitlement-resolution';
import { conversationKeepsOutOfTraining } from '@/lib/services/health-space-service';
import {
  isCredentialUnfunded,
  type RouteAccessPolicy,
  type RoutingTaskType,
} from '@agiworkforce/routing';
import { readRouteAccessPolicy } from '@/lib/services/route-access-policy-service';
import { resolveZeroDataRetentionPolicy } from '@/lib/services/organization-policy-gate';
import { getCredentialCooldownSnapshot } from '@/lib/services/free-lane/runtime-state-service';
import { listAvailableManagedProviderIds } from '@/lib/services/provider-adapter-service';
import { resolveUserRoutingPreferences } from '@/lib/services/user-routing-preferences';
import { resolveZeroDataRetentionProviderOverrides } from '@/lib/services/zero-data-retention-provider-overrides';

export interface ManagedCloudAccount {
  /** The caller's scoped handle; null reads through a handle claimed for this account. */
  db: DatabaseAdapter | null;
  userId: string;
  organizationId: string | null;
  conversationId?: string | null;
}

/**
 * Where the per-account rules come from. The workspace model policy is the
 * active workspace's, or in personal scope that of the organization whose seat
 * funds the account. A read that cannot answer resolves
 * the safe way where a safe answer exists (training opt-out and a
 * conversation's training state count as on) and throws where none does
 * (workspace model policy, zero retention, workspace region), so admission
 * refuses rather than routes around a rule it could not read. The US-only
 * preference is the user's own and fails open; a workspace-level prohibition
 * belongs in the workspace policy, which fails closed.
 */
export interface ManagedCloudPolicySource {
  trainingOptOut(account: ManagedCloudAccount): Promise<boolean>;
  conversationKeepsOutOfTraining(account: ManagedCloudAccount): Promise<boolean>;
  zeroDataRetentionRequired(account: ManagedCloudAccount): Promise<boolean>;
  workspaceModelPolicy(account: ManagedCloudAccount): Promise<RouteAccessPolicy | null>;
  workspaceRegion(account: ManagedCloudAccount): Promise<string | null>;
  usOnly(account: ManagedCloudAccount): Promise<boolean>;
  /** The model the conversation is on; null when there is none or it cannot be read. */
  conversationModel(account: ManagedCloudAccount): Promise<string | null>;
  /**
   * What an operator has switched off for this caller. Read for every call,
   * never carried in a turn's snapshot, so a switch closes the next call.
   */
  killSwitches(account: ManagedCloudAccount | null): Promise<InferenceKillSwitchRead>;
  deploymentRegion(): string | null;
  availableProviderIds(): ReadonlySet<string>;
  /**
   * Of these providers, the ones whose managed key is out of funds, as the
   * chat route recorded it. A store that cannot answer reports none, as the
   * chat route's own health read does.
   */
  unfundedProviderIds(providerIds: readonly string[]): Promise<ReadonlySet<string>>;
  zeroDataRetentionProviders(): ReadonlySet<string>;
  /** The slots the founder's console puts first for Auto on this kind of work; undefined for none. */
  chosenSlotsForAuto(
    selection: string,
    taskType: RoutingTaskType,
    planTier: string | null | undefined,
  ): Promise<readonly string[] | undefined>;
}

function scopedDb(account: ManagedCloudAccount): DatabaseAdapter {
  return (
    account.db ??
    createClaimedUserScopedDb(getNeonDb(), {
      userId: account.userId,
      organizationId: account.organizationId,
    })
  );
}

export const productionPolicySource: ManagedCloudPolicySource = {
  async trainingOptOut(account) {
    try {
      return await readProviderTrainingOptOut(scopedDb(account), account.userId);
    } catch (error) {
      logger.warn(
        { error, userId: account.userId },
        '[managed-cloud-routing] training opt-out unreadable; routing as opted out',
      );
      return true;
    }
  },
  async conversationKeepsOutOfTraining(account) {
    if (!account.conversationId) return false;
    return conversationKeepsOutOfTraining(
      scopedDb(account),
      account.userId,
      account.conversationId,
    );
  },
  async zeroDataRetentionRequired(account) {
    return (await resolveZeroDataRetentionPolicy(scopedDb(account), account.userId)).required;
  },
  async workspaceModelPolicy(account) {
    const db = scopedDb(account);
    // Personal scope still answers to the organization whose seat funds it.
    const organizationId =
      account.organizationId ??
      (await resolveEffectiveSubscription(db, account.userId))?.seat_source?.organizationId ??
      null;
    if (!organizationId) return null;
    return readRouteAccessPolicy(db, organizationId, account.userId);
  },
  async workspaceRegion(account) {
    if (!account.organizationId) return null;
    return (await readOrganizationRegion(scopedDb(account), account.organizationId)).effective;
  },
  async usOnly(account) {
    return (await resolveUserRoutingPreferences(scopedDb(account), account.userId)).usOnly;
  },
  async conversationModel(account) {
    if (!account.conversationId) return null;
    try {
      const [row] = await scopedDb(account).query<{ model: string | null }>(
        `select model from public.web_conversations
          where id = $1 and user_id = $2
            and organization_id is not distinct from $3::uuid
            and deleted_at is null
          limit 1`,
        [account.conversationId, account.userId, account.organizationId],
      );
      return row?.model ?? null;
    } catch (error) {
      logger.warn(
        { error, userId: account.userId },
        '[managed-cloud-routing] conversation model unreadable; using the usual order',
      );
      return null;
    }
  },
  killSwitches: (account) =>
    readInferenceKillSwitches({
      userId: account?.userId ?? '',
      workspaceId: account?.organizationId ?? null,
      role: null,
      plan: null,
      region: managedCloudDataRegion(),
      country: null,
      surface: null,
      clientVersion: null,
    }),
  deploymentRegion: () => managedCloudDataRegion(),
  availableProviderIds: () => listAvailableManagedProviderIds(),
  async unfundedProviderIds(providerIds) {
    try {
      const snapshots = await getCredentialCooldownSnapshot(providerIds);
      return new Set(providerIds.filter((id) => isCredentialUnfunded(snapshots[id])));
    } catch (error) {
      logger.warn(
        { error },
        '[managed-cloud-routing] credential funding unreadable; none excluded',
      );
      return new Set();
    }
  },
  zeroDataRetentionProviders: () => resolveZeroDataRetentionProviderOverrides(),
  chosenSlotsForAuto,
};
