import { useAuthStore } from '@/src/features/auth/store';
import {
  isAdultEligibilityAnswerPending,
  useAdultEligibilityStore,
} from '@/src/features/auth/store/adultEligibilityStore';
import {
  isTermsAnswerPending,
  useTermsAcceptanceStore,
} from '@/src/features/auth/store/termsAcceptanceStore';

interface AnswerPendingInput {
  isClerkSignedIn: boolean;
  clerkUserId: string | null;
  terms: Parameters<typeof isTermsAnswerPending>[0];
  eligibility: Parameters<typeof isAdultEligibilityAnswerPending>[0];
}

/**
 * True while Clerk has a signed-in user whose Terms or age answer has not come
 * back yet. The shell reports such a session as not signed in, so it can settle
 * the loading state, but it is not signed out: nothing should switch the app to
 * Local on its account, because a first sign-in has no recorded Cloud owner to
 * switch back to once the answer arrives.
 */
export function isCloudSessionAnswerPending(input: AnswerPendingInput): boolean {
  const { clerkUserId } = input;
  if (input.isClerkSignedIn || clerkUserId === null) return false;
  return (
    isTermsAnswerPending(input.terms, clerkUserId) ||
    isAdultEligibilityAnswerPending(input.eligibility, clerkUserId)
  );
}

export function useCloudSessionAnswerPending(): boolean {
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const termsUserId = useTermsAcceptanceStore((state) => state.userId);
  const termsStatus = useTermsAcceptanceStore((state) => state.status);
  const eligibilityUserId = useAdultEligibilityStore((state) => state.userId);
  const eligibilityStatus = useAdultEligibilityStore((state) => state.status);
  return isCloudSessionAnswerPending({
    isClerkSignedIn,
    clerkUserId,
    terms: { userId: termsUserId, status: termsStatus },
    eligibility: { userId: eligibilityUserId, status: eligibilityStatus },
  });
}
