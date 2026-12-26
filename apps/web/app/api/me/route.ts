import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { creditsPayOnSurface, readCreditAccess } from '@/lib/services/prepaid-credit-service';
import { logger } from '@/lib/logger';
import { getClerkAuthUser, type AuthResult } from '@/lib/api-auth';
import { knownSessionLifetimeEnd } from '@/lib/auth/session-age';
import { requireCsrfToken } from '@/lib/csrf';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import type { ProfileRow } from '@/lib/server/neon-types';
import {
  backfillProfileFromUpstream,
  readUserIdentity,
  resolveVisibleName,
} from '@/lib/server/user-identity';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { SubscriptionService, type SubscriptionInfo } from '@/lib/services/subscription-service';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import {
  canAccessManualModelSelection,
  getBillingPlanPricing,
  isFreeBillingPlanTier,
  DEVELOPER_SESSION_SURFACES,
  isSyncedAppSurface,
  SYNCED_APP_SURFACES,
  type PlatformCapability,
  type SourceSurface,
  type SyncedAppSurface,
  seatTypeField,
  wirePlanOf,
} from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  LARGE_CHAT_FILES_CAPABILITY,
  chatAttachmentLimitsToWire,
  hasClientCapability,
  managedCloudChatMessageLimitsWire,
  type ChatAttachmentLimits,
  type MeDisabledFeature,
  type MeResponse,
  type MeWorkspaceDataRegion,
} from '@agiworkforce/cloud-contracts';
import {
  chatAttachmentLimitsForPlan,
  resolveChatAttachmentLimits,
} from '@/lib/server/attachment-allowance';
import { chatLargeFilesMayBeOffered } from '@/lib/server/chat-file-intake/readiness';
import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';
import { e2bCutoverEnabled } from '@/lib/e2b/gate';
import { webSearchBackendConfigured } from '@/lib/web-search/web-search-tool';
import {
  WORKSPACE_FEATURE_CAPABILITIES,
  buildMeCapabilityHandshake,
  toWireCapabilityHandshake,
  userDisabledCapabilities,
  workspaceDisabledCapabilities,
} from '@/lib/services/capability-handshake-service';
import {
  isTerminalSubscriptionStatus,
  resolveBillingOwner,
  resolveSubscriptionBillingSource,
} from '@/lib/server/subscription-billing-owner';
import { getCapabilityLimitResets } from '@/lib/server/capability-limit-resets';
import { planPeriodEndSeconds } from '@/lib/billing/plan-period-end';
import { resolveCloudCodeExecutionPolicy } from '@/lib/server/code-execution-policy';
import { getIdentityUser } from '@/lib/server/identity';
import { isAcceptableAvatarUrl, ownAvatarObjectKey } from '@/lib/server/avatar-url';
import { deleteObject } from '@/lib/server/object-storage';
import { IDENTITY_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { provisionEnterpriseSignIn } from '@/lib/server/sso/jit-provisioning';
import { linkPendingScimUsersAtSignIn } from '@/lib/server/scim/scim-sign-in-linking';
import { resolveOrgMembership } from '@/lib/services/org-sharing-service';
import { readOrganizationRegion } from '@/lib/server/data-region';
import { DATA_REGIONS } from '@agiworkforce/compliance';
import { resolveEffectiveWorkspaceControls } from '@/lib/services/organization-policy-gate';
import { attributeReferralFromRequest } from '@/lib/services/referral-attribution';
import {
  buildFlagSubject,
  evaluateFlagsForSubject,
} from '@/lib/feature-flags/flag-evaluation-service';
import { clientVisibleFlags } from '@/lib/feature-flags/routing-flags';
import { readKillSwitchGate } from '@/lib/feature-flags/capability-gate';
import { closedCouncilCapabilities } from '@/lib/feature-flags/council-gate';
import { getActiveFlagDefinitions } from '@/lib/feature-flags/flag-store';
import { versionDisableReason } from '@/lib/feature-flags/version-disable';
import {
  platformCapabilitiesOf,
  type KillSwitchCapability,
} from '@/lib/feature-flags/kill-switches';
import { readRolloutGate } from '@/lib/feature-flags/rollout-gate';
import {
  RELEASE_CHANNELS,
  rolloutRingKey,
  type ReleaseChannel,
} from '@/lib/feature-flags/rollout-rings';

function epochSeconds(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms / 1000;
}

/**
 * The switches holding something closed right now, each with the sentence the
 * operator left on it. The handshake can only name the platform subset, so
 * without this a client told `work` is off has nowhere to read why.
 */
async function closedFeatures(
  closed: readonly KillSwitchCapability[],
): Promise<MeDisabledFeature[]> {
  if (closed.length === 0) return [];
  const definitions = await getActiveFlagDefinitions();
  return closed.map((capability) => ({
    capability,
    reason: versionDisableReason(definitions, capability),
  }));
}

async function workspaceCapabilityDecisions(
  userId: string,
  request: NextRequest,
): Promise<{ disabled: PlatformCapability[]; unreadable: PlatformCapability[] }> {
  try {
    const effective = await resolveEffectiveWorkspaceControls(getNeonDb(), userId, request);
    return {
      disabled: workspaceDisabledCapabilities(effective?.controls.featureAccess),
      unreadable: [],
    };
  } catch (error) {
    logger.error({ userId, error }, 'Workspace controls unreadable; their capabilities are closed');
    return { disabled: [], unreadable: WORKSPACE_FEATURE_CAPABILITIES.map(([, c]) => c) };
  }
}

const PatchMeSchema = z.object({
  display_name: z.string().min(1).max(120).optional(),
  avatar_url: z.string().url().nullable().optional(),
});

async function handleGetMe(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'me');
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const { userId, email, sessionIdentity } = await getClerkAuthUser(request);
    await attributeReferralFromRequest(request, userId);

    let clerkName: string | undefined;
    let verifiedProfileEmail: string | null = null;
    let resolvedEmail = email ?? undefined;
    try {
      let nameTimer: ReturnType<typeof setTimeout> | undefined;
      const identityUser = await Promise.race([
        getIdentityUser(userId).finally(() => {
          if (nameTimer) clearTimeout(nameTimer);
        }),
        new Promise<never>((_, reject) => {
          nameTimer = setTimeout(
            () => reject(new Error('identity user lookup timeout')),
            IDENTITY_LOOKUP_TIMEOUT_MS,
          );
        }),
      ]);
      clerkName =
        identityUser?.fullName ?? identityUser?.firstName ?? identityUser?.username ?? undefined;
      resolvedEmail = resolvedEmail ?? identityUser?.primaryEmail ?? undefined;
      if (identityUser?.primaryEmailVerification === 'verified') {
        verifiedProfileEmail = identityUser.primaryEmail;
      }
      if (identityUser && identityUser.enterpriseAccounts.length > 0) {
        await provisionEnterpriseSignIn(getNeonDb(), identityUser).catch((jitError: unknown) => {
          logger.error(
            { userId, error: jitError },
            'Single sign-on first sign-in provisioning failed',
          );
        });
      }
    } catch (identityLookupError) {
      logger.warn(
        { userId, error: identityLookupError },
        'Failed to resolve the identity profile name',
      );
    }

    if (verifiedProfileEmail) {
      const scimLink = await linkPendingScimUsersAtSignIn(
        getNeonDb(),
        userId,
        verifiedProfileEmail,
      );
      if (scimLink.failed > 0) {
        logger.error(
          { userId, failed: scimLink.failed },
          'One or more pending directory memberships could not be linked at sign-in',
        );
      }
    }

    const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
    const [entitlement, identity] = await Promise.all([
      resolveEntitlementBundle(db, userId, { throwOnSeatLookupError: true }),
      readUserIdentity(db, userId),
    ]);
    const subscription = entitlement.subscription;
    const profile = identity.profile;

    if ((!identity.displayName && clerkName) || (!profile?.email?.trim() && verifiedProfileEmail)) {
      await backfillProfileFromUpstream(db, userId, clerkName, verifiedProfileEmail);
    }

    const rawRoutingPreferences = profile?.routing_preferences;
    const routing_preferences =
      rawRoutingPreferences &&
      typeof rawRoutingPreferences === 'object' &&
      !Array.isArray(rawRoutingPreferences)
        ? (rawRoutingPreferences as { us_only?: boolean; geo_overlay?: string })
        : {};

    const effectiveTier = entitlement.plan;

    const searchParams = new URL(request.url).searchParams;
    const requestedSurface = searchParams.get('surface');
    const surface: SourceSurface = (
      [...SYNCED_APP_SURFACES, ...DEVELOPER_SESSION_SURFACES] as readonly string[]
    ).includes(requestedSurface ?? '')
      ? (requestedSurface as SourceSurface)
      : 'web';
    const capabilitySurface: SyncedAppSurface = isSyncedAppSurface(surface) ? surface : 'web';
    // A ring is opt-in, so an unrecognised or absent channel is handed nothing
    // rather than the widest population.
    const requestedChannel = searchParams.get('channel');
    const channel: ReleaseChannel = (RELEASE_CHANNELS as readonly string[]).includes(
      requestedChannel ?? '',
    )
      ? (requestedChannel as ReleaseChannel)
      : 'stable';

    const membership = await resolveOrgMembership(db, userId).catch((membershipError: unknown) => {
      logger.warn(
        { userId, error: membershipError },
        'Active workspace unreadable; flags evaluate without workspace targeting',
      );
      return null;
    });
    const flagSubject = buildFlagSubject(request, {
      userId,
      workspaceId: membership?.organizationId ?? null,
      role: membership?.role ?? null,
      plan: effectiveTier,
      surface,
    });
    const rolloutFlags = clientVisibleFlags(await evaluateFlagsForSubject(flagSubject));
    const killSwitches = await readKillSwitchGate(flagSubject).catch((gateError: unknown) => {
      logger.error(
        { userId, error: gateError },
        'Kill-switch gate unreadable; capabilities are reported as shipped',
      );
      return null;
    });

    const rolloutGate = await readRolloutGate(flagSubject).catch((ringError: unknown) => {
      logger.error(
        { userId, error: ringError },
        'Rollout ring gate unreadable; no staged change is offered',
      );
      return null;
    });
    const openRings = Object.fromEntries(
      (rolloutGate?.openRingIds(surface, channel) ?? []).map((id) => [
        rolloutRingKey(surface, channel, id),
        true,
      ]),
    );

    const feature_flags = {
      ...rolloutFlags.enabled,
      ...openRings,
      advanced_model_access: canAccessManualModelSelection(effectiveTier),
      code_execution: e2bCutoverEnabled(),
      generic_web_search: webSearchBackendConfigured(),
    };

    const workspaceCapabilities = await workspaceCapabilityDecisions(userId, request);
    const creditsPay =
      creditsPayOnSurface(capabilitySurface) &&
      (await readCreditAccess(db, userId, effectiveTier)).open;
    const capability_handshake = buildMeCapabilityHandshake({
      userId,
      tier: effectiveTier,
      catalogVersion: entitlement.catalogVersion,
      creditsPay,
      surface: capabilitySurface,
      cloudExecutionDeploymentEnabled: feature_flags.code_execution,
      closedCapabilities: platformCapabilitiesOf([
        ...(killSwitches?.closedCapabilities ?? []),
        ...workspaceCapabilities.unreadable,
        ...(await closedCouncilCapabilities(flagSubject)),
      ]),
      userDisabledCapabilities: userDisabledCapabilities(
        await resolveCloudCodeExecutionPolicy(db, userId),
      ),
      workspaceDisabledCapabilities: workspaceCapabilities.disabled,
      resets: await getCapabilityLimitResets(db, userId, subscription?.current_period_end ?? null, {
        tier: effectiveTier,
        catalogVersion: entitlement.catalogVersion,
      }),
    });

    const subscriptionSource = entitlement.seatSource
      ? 'manual'
      : resolveSubscriptionBillingSource(subscription);
    const wirePlan = wirePlanOf(subscription?.plan_tier);
    const plan = {
      tier: wirePlan.tier,
      display_name: getBillingPlanPricing(wirePlan.tier).label,
      status: subscription?.status || 'none',
      current_period_end: planPeriodEndSeconds(subscription?.current_period_end),
      cancel_at_period_end: subscription?.cancel_at_period_end ?? false,
      effective_tier: wirePlanOf(effectiveTier).tier,
      ...seatTypeField(wirePlanOf(effectiveTier).seatType),
      ...(subscriptionSource === 'unverified' ? {} : { subscription_source: subscriptionSource }),
      billing_owner: resolveBillingOwner({
        holdsOrganizationSeat: entitlement.seatSource !== null,
        planTier: subscription?.plan_tier,
      }),
    };

    const ownSubscription = entitlement.seatSource
      ? ownSubscriptionBesideSeat(await SubscriptionService.getSubscription(db, userId))
      : null;

    const responseBody: MeResponse = {
      id: userId,
      email: resolvedEmail ?? null,
      name: resolveVisibleName(identity, clerkName, resolvedEmail),
      profile: {
        display_name: identity.displayName ?? clerkName ?? null,
        preferred_name: identity.preferredName,
        work_description: identity.workDescription,
      },
      avatar_url: profile?.avatar_url ?? null,
      created_at: epochSeconds(profile?.created_at),
      updated_at: epochSeconds(profile?.updated_at) ?? Date.now() / 1000,
      plan,
      ...(ownSubscription ? { own_subscription: ownSubscription } : {}),
      feature_flags,
      feature_flag_variants: rolloutFlags.variants,
      routing_preferences,
      capability_handshake: toWireCapabilityHandshake(capability_handshake),
      ...(creditsPay ? { credits_pay: true } : {}),
      disabled_features: await closedFeatures(killSwitches?.closedCapabilities ?? []),
      workspace_data_region: await workspaceDataRegion(db, membership?.organizationId ?? null),
      attachment_limits: chatAttachmentLimitsToWire(
        await chatAttachmentLimitsFor(request, userId, effectiveTier),
      ),
      message_limits: managedCloudChatMessageLimitsWire(),
      ...sessionField(sessionIdentity),
    };
    return NextResponse.json(responseBody);
  } catch (error) {
    logger.error(
      {
        error: error instanceof Error ? error.message : String(error),
      },
      'Error in /api/me',
    );
    throw error;
  }
}

function sessionField(identity: AuthResult['sessionIdentity']): Pick<MeResponse, 'session'> {
  if (!identity?.sessionId) return {};
  const endsAt = knownSessionLifetimeEnd(identity.sessionId, identity.subject);
  return endsAt === null ? {} : { session: { id: identity.sessionId, ends_at: endsAt } };
}

/**
 * Large file limits go only to a build that declared it handles intakes, and
 * are measured in the workspace its uploads would be stored in. Anything that
 * stops them answers today's limits.
 */
async function chatAttachmentLimitsFor(
  request: NextRequest,
  userId: string,
  planTier: string,
): Promise<ChatAttachmentLimits> {
  const today = chatAttachmentLimitsForPlan(planTier);
  if (!chatLargeFilesMayBeOffered({ request, planTier })) return today;
  const capabilities = request.headers.get(CLIENT_CAPABILITIES_REQUEST_HEADER);
  if (!hasClientCapability(capabilities, LARGE_CHAT_FILES_CAPABILITY)) return today;
  let organizationId: string | null;
  try {
    organizationId = await resolveActiveOrganizationId(getNeonDb(), userId, request);
  } catch (error) {
    logger.warn({ userId, error }, '[chat-files] workspace unreadable; inline limits are offered');
    return today;
  }
  return resolveChatAttachmentLimits({
    db: createClaimedUserScopedDb(getNeonDb(), { userId, organizationId }),
    userId,
    organizationId,
    planTier,
    request,
  });
}

async function workspaceDataRegion(
  db: DatabaseAdapter,
  organizationId: string | null,
): Promise<MeWorkspaceDataRegion | null> {
  if (!organizationId) return null;
  try {
    const { effective } = await readOrganizationRegion(db, organizationId);
    return { id: effective, label: DATA_REGIONS[effective].label };
  } catch (error) {
    logger.warn(
      { organizationId, error },
      'Workspace data region unreadable; omitted from /api/me',
    );
    return null;
  }
}

function ownSubscriptionBesideSeat(
  own: SubscriptionInfo | null,
): MeResponse['own_subscription'] | null {
  if (!own || isTerminalSubscriptionStatus(own.status)) return null;
  const source = resolveSubscriptionBillingSource(own);
  if (source !== 'stripe' && source !== 'apple' && source !== 'google') return null;
  const { tier } = wirePlanOf(own.plan_tier);
  if (isFreeBillingPlanTier(tier)) return null;
  return {
    tier,
    display_name: getBillingPlanPricing(tier).label,
    status: own.status,
    current_period_end: planPeriodEndSeconds(own.current_period_end),
    cancel_at_period_end: own.cancel_at_period_end ?? false,
    subscription_source: source,
  };
}

/** Best effort: a photo left behind here is still removed when the account is erased. */
async function deletePreviousAvatar(
  userId: string,
  previousUrl: string | null,
  currentUrl: string | null,
): Promise<void> {
  const previousKey = previousUrl ? ownAvatarObjectKey(userId, previousUrl) : null;
  if (!previousKey || previousUrl === currentUrl) return;
  try {
    await deleteObject(previousKey);
  } catch (error) {
    logger.warn({ userId, error }, 'Previous profile photo could not be deleted');
  }
}

async function handlePatchMe(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'me');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);

  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  const body = await request.json().catch(() => ({}));
  const parsed = PatchMeSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.validation('Invalid request body', parsed.error.issues);
  }

  const updates = parsed.data;
  if (Object.keys(updates).length === 0) {
    throw createError.validation('At least one field is required');
  }
  if (
    typeof updates.avatar_url === 'string' &&
    !isAcceptableAvatarUrl(userId, updates.avatar_url)
  ) {
    throw createError.validation('Use a photo uploaded to this account.');
  }

  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });

  const insertCols: string[] = ['id', 'updated_at'];
  const insertVals: string[] = ['$1', 'now()'];
  const setClauses: string[] = ['updated_at = now()'];
  const params: unknown[] = [userId];

  if (updates.display_name !== undefined) {
    params.push(updates.display_name);
    const idx = params.length;
    insertCols.push('display_name');
    insertVals.push(`$${idx}`);
    setClauses.push(`display_name = $${idx}`);
  }
  if (updates.avatar_url !== undefined) {
    params.push(updates.avatar_url);
    const idx = params.length;
    insertCols.push('avatar_url');
    insertVals.push(`$${idx}`);
    setClauses.push(`avatar_url = $${idx}`);
  }

  const [previous] =
    updates.avatar_url === undefined
      ? []
      : await db.query<Pick<ProfileRow, 'avatar_url'>>(
          'select avatar_url from public.profiles where id = $1 limit 1',
          [userId],
        );

  await db.execute(
    `insert into public.profiles (${insertCols.join(', ')})
     values (${insertVals.join(', ')})
     on conflict (id)
     do update set ${setClauses.join(', ')}`,
    params,
  );

  if (updates.avatar_url !== undefined) {
    await deletePreviousAvatar(userId, previous?.avatar_url ?? null, updates.avatar_url);
  }

  logger.info({ userId }, 'Profile updated via PATCH /api/me');

  const [row] = await db.query<ProfileRow>(
    'select id, email, display_name, avatar_url from public.profiles where id = $1 limit 1',
    [userId],
  );

  return NextResponse.json({
    id: userId,
    display_name: row?.display_name ?? null,
    avatar_url: row?.avatar_url ?? null,
  });
}

export const GET = withCorsRoute(withErrorHandler(handleGetMe));
export const PATCH = withCorsRoute(withErrorHandler(handlePatchMe));

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
