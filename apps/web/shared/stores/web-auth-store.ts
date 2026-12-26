'use client';

import { create } from 'zustand';
import {
  chatAttachmentLimitsFromWire,
  parseAccountUnavailableRefusal,
  parseMeResponse,
  type AccountUnavailableRefusal,
  type ChatAttachmentLimits,
  type EffectiveCapabilityDocumentWire,
  type MeBillingOwner,
  type MeDisabledFeature,
  type MeOwnSubscription,
  type MeSubscriptionSource,
} from '@agiworkforce/cloud-contracts';
import { normalizeBillingPlanTier, type BillingPlanTier } from '@agiworkforce/types';
import {
  clerkSessionSubject,
  hasClerkSessionCookie,
  hasUsableClerkSessionToken,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';
import { requestMe } from '@shared/services/me-request';

export interface UserProfileSummary {
  display_name: string | null;
  preferred_name: string | null;
  work_description: string | null;
}

export interface User {
  id: string;
  email?: string;
  name?: string;
  avatar_url?: string | null;
  profile?: UserProfileSummary;
  [key: string]: unknown;
}

export interface SubscriptionPlan {
  tier: BillingPlanTier;
  billing_tier?: BillingPlanTier;
  display_name: string;
  status: string;
  current_period_end: number | null;
  cancel_at_period_end?: boolean;
  plan_name: string;
  subscription_source?: MeSubscriptionSource;
  billing_owner?: MeBillingOwner;
  /** The plan the person pays for themselves while `tier` comes from a seat. */
  own_subscription?: MeOwnSubscription;
}

export interface FeatureFlags {
  advanced_model_access: boolean;
  code_execution?: boolean;
  generic_web_search?: boolean;
  'ads.serving'?: boolean;
}

export interface AuthState {
  user: User | null;
  subscription: SubscriptionPlan | null;
  featureFlags: FeatureFlags | null;
  disabledFeatures: readonly MeDisabledFeature[];
  capabilityDocument: EffectiveCapabilityDocumentWire | null;
  /** On Free: bought credits pay now for what Free does not include. */
  creditsPay: boolean;
  attachmentLimits: ChatAttachmentLimits | null;
  isLoading: boolean;
  error: string | null;
  initialized: boolean;
  unauthenticated: boolean;
  /** Set by `/api/me` or any API call that refuses this account; the product is replaced while set. */
  accountUnavailable: AccountUnavailableRefusal | null;

  refreshUser: () => Promise<void>;
  reportAccountUnavailable: (refusal: AccountUnavailableRefusal) => void;
  signOut: () => Promise<void>;
  _reset: () => void;
}

const INITIAL_STATE: Omit<
  AuthState,
  'refreshUser' | 'reportAccountUnavailable' | 'signOut' | '_reset'
> = {
  user: null,
  subscription: null,
  featureFlags: null,
  disabledFeatures: [],
  capabilityDocument: null,
  creditsPay: false,
  attachmentLimits: null,
  isLoading: true,
  error: null,
  initialized: false,
  unauthenticated: false,
  accountUnavailable: null,
};

/**
 * Every account change (sign-out, or a different account signing in) moves the
 * epoch on. A read keeps the epoch it started under and writes nothing once the
 * epoch has moved, so a late answer for one account never lands on the next.
 */
let accountEpoch = 0;
let seenSubject: string | null = null;
let refreshInFlight: { epoch: number; promise: Promise<void> } | null = null;

/** True, with the previous account's state already gone, when the session now names another account. */
function adoptSessionSubject(): boolean {
  const subject = clerkSessionSubject();
  if (subject === null || subject === seenSubject) return false;
  const previous = seenSubject;
  seenSubject = subject;
  if (previous === null) return false;
  accountEpoch += 1;
  useBillingStore.setState({ ...INITIAL_STATE });
  return true;
}

async function runRefresh(epoch: number): Promise<void> {
  const isCurrent = () => epoch === accountEpoch;
  const set = useBillingStore.setState;
  set({ isLoading: true, error: null });
  try {
    const response = await requestMe();
    if (!isCurrent()) return;
    if (adoptSessionSubject()) {
      void useBillingStore.getState().refreshUser();
      return;
    }

    if (!response.ok) {
      if (response.status === 401) {
        set({
          user: null,
          subscription: null,
          featureFlags: null,
          disabledFeatures: [],
          capabilityDocument: null,
          attachmentLimits: null,
          isLoading: false,
          initialized: true,
          unauthenticated: true,
        });
        return;
      }
      if (response.status === 403) {
        const refusal = parseAccountUnavailableRefusal(await response.json().catch(() => null));
        if (!isCurrent()) return;
        if (refusal) {
          set({
            isLoading: false,
            error: refusal.message,
            initialized: true,
            accountUnavailable: refusal,
          });
          return;
        }
      }
      throw new Error(`/api/me returned ${response.status}`);
    }

    const data = parseMeResponse(await response.json());
    if (!isCurrent()) return;
    const billingTier = normalizeBillingPlanTier(data.plan.tier);
    const plan: SubscriptionPlan = {
      tier: normalizeBillingPlanTier(data.plan.effective_tier ?? data.plan.tier),
      billing_tier: billingTier,
      display_name: data.plan.display_name,
      status: data.plan.status,
      current_period_end: data.plan.current_period_end,
      cancel_at_period_end: data.plan.cancel_at_period_end ?? false,
      plan_name: data.plan.display_name,
      ...(data.plan.subscription_source
        ? { subscription_source: data.plan.subscription_source }
        : {}),
      ...(data.plan.billing_owner ? { billing_owner: data.plan.billing_owner } : {}),
      ...(data.own_subscription ? { own_subscription: data.own_subscription } : {}),
    };

    const user: User = {
      id: data.id,
      ...(data.email ? { email: data.email } : {}),
      ...(data.name ? { name: data.name } : {}),
      avatar_url: data.avatar_url,
      profile: {
        display_name: data.profile?.display_name ?? null,
        preferred_name: data.profile?.preferred_name ?? null,
        work_description: data.profile?.work_description ?? null,
      },
    };

    set({
      user,
      subscription: plan,
      featureFlags: data.feature_flags,
      disabledFeatures: data.disabled_features ?? [],
      capabilityDocument: data.capability_handshake ?? null,
      creditsPay: data.credits_pay === true,
      attachmentLimits: data.attachment_limits
        ? chatAttachmentLimitsFromWire(data.attachment_limits)
        : null,
      isLoading: false,
      error: null,
      initialized: true,
      unauthenticated: false,
      accountUnavailable: null,
    });
  } catch (err) {
    if (!isCurrent()) return;
    const message = err instanceof Error ? err.message : String(err);
    set({ isLoading: false, error: message, initialized: true });
  }
}

export const useBillingStore = create<AuthState>()((set) => ({
  ...INITIAL_STATE,

  refreshUser: () => {
    adoptSessionSubject();
    const epoch = accountEpoch;
    if (refreshInFlight?.epoch === epoch) return refreshInFlight.promise;
    const promise = runRefresh(epoch).finally(() => {
      if (refreshInFlight?.promise === promise) refreshInFlight = null;
    });
    refreshInFlight = { epoch, promise };
    return promise;
  },

  reportAccountUnavailable: (refusal) => {
    set({ accountUnavailable: refusal });
  },

  signOut: async () => {
    accountEpoch += 1;
    try {
      const windowWithClerk = window as unknown as Record<string, unknown>;
      if (typeof window !== 'undefined' && windowWithClerk['Clerk']) {
        const clerkInstance = windowWithClerk['Clerk'] as { signOut?: () => Promise<void> };
        await clerkInstance.signOut?.();
      }
    } catch {
      // Clerk not available or already signed out - proceed with local cleanup
    }
    try {
      const { cleanupAllStores } = await import('@shared/stores/authentication-store');
      await cleanupAllStores();
    } catch (error) {
      console.error('[Auth] store cleanup during signOut failed:', error);
    }
    set({ ...INITIAL_STATE, isLoading: false, initialized: true });
    if (typeof window !== 'undefined') {
      window.location.assign(new URL('/login', window.location.origin));
    }
  },

  _reset: () => {
    accountEpoch += 1;
    set({ ...INITIAL_STATE, isLoading: false, initialized: true });
  },
}));

if (typeof window !== 'undefined') {
  seenSubject = clerkSessionSubject();
  // A signed-in browser can load before Clerk has minted or refreshed its session
  // token; requestMe waits a bounded time for it. Resetting instead would publish
  // a resolved plan with no subscription, which every plan gate reads as Free.
  if (hasClerkSessionCookie()) {
    const bootstrapEpoch = accountEpoch;
    useBillingStore
      .getState()
      .refreshUser()
      .then(() => {
        const isInit = useBillingStore.getState().initialized;
        if (!isInit && bootstrapEpoch === accountEpoch) {
          useBillingStore.setState({ isLoading: false, initialized: true });
        }
      });
  } else {
    useBillingStore.getState()._reset();
  }

  let lastBootstrapCookie = hasClerkSessionCookie();
  subscribeToClerkSessionChange(() => {
    const signedIn = hasClerkSessionCookie();
    const wasSignedIn = lastBootstrapCookie;
    lastBootstrapCookie = signedIn;
    if (signedIn) {
      if (!wasSignedIn) useBillingStore.setState({ accountUnavailable: null });
      adoptSessionSubject();
      const needsUser = !wasSignedIn || useBillingStore.getState().user === null;
      if (needsUser && hasUsableClerkSessionToken()) {
        void useBillingStore.getState().refreshUser();
      }
      return;
    }
    // A refused account signing out keeps its notice until the page leaves, so the
    // product does not paint again between the session ending and the redirect.
    if (wasSignedIn) {
      accountEpoch += 1;
      useBillingStore.setState({
        ...INITIAL_STATE,
        isLoading: false,
        initialized: true,
        accountUnavailable: useBillingStore.getState().accountUnavailable,
      });
    }
  });
}
