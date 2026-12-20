import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { canUseBillingPlanCapability } from '@agiworkforce/types';
import { useAuthStore } from '@/src/features/auth/store';
import { useTierStore } from '@/src/features/billing/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { usePromptTurn } from '@/src/features/onboarding/promptCoordinator';
import { hasAcknowledgedContinuityOnboarding } from './continuity-onboarding';

const CONTINUITY_ROUTE = '/(app)/continuity' as const;

export function ContinuityOnboardingGate() {
  const router = useRouter();
  const pathname = usePathname();
  const appMode = useChatAppModeStore((state) => state.appMode);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const planIncludesWork = useTierStore(
    (state) =>
      state.lastRefreshedAt !== null && canUseBillingPlanCapability(state.tier, 'agi_work'),
  );
  const presentedOwnersRef = useRef(new Set<string>());

  const onContinuity = pathname === '/continuity';
  const eligibleOwner =
    appMode === 'cloud' && isClerkSignedIn && planIncludesWork && clerkUserId ? clerkUserId : null;
  // The offer keeps its turn while its screen is open, so nothing queued
  // stacks on it, and gives the turn back once it was shown or answered.
  const wantsTurn =
    eligibleOwner !== null &&
    !hasAcknowledgedContinuityOnboarding(eligibleOwner) &&
    (onContinuity || !presentedOwnersRef.current.has(eligibleOwner));
  const hasTurn = usePromptTurn('continuity-intro', wantsTurn);

  useEffect(() => {
    if (!hasTurn || !eligibleOwner || onContinuity) return;
    if (presentedOwnersRef.current.has(eligibleOwner)) return;

    presentedOwnersRef.current.add(eligibleOwner);
    router.push({
      pathname: CONTINUITY_ROUTE as never,
      params: { source: 'first-cloud' },
    });
  }, [eligibleOwner, hasTurn, onContinuity, router]);

  return null;
}
