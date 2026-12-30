import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, MessageCircle, MonitorSmartphone } from 'lucide-react-native';
import { canUseBillingPlanCapability } from '@agiworkforce/types';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { useTierStore } from '@/src/features/billing/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { usePromptHold, usePromptTurn } from '@/src/features/onboarding/promptCoordinator';
import { EntryButton, EntryNote, EntryOutlineButton, IntroRow, IntroSheet } from '@/src/ui/entry';
import {
  acknowledgeContinuityOnboarding,
  hasAcknowledgedContinuityOnboarding,
  useContinuityIntroRequest,
} from './continuity-onboarding';

/**
 * What a task is, in one sheet over the screen the person is on. It introduces itself once to an
 * account whose plan has tasks, and opens again from Settings.
 */
export function ContinuityIntro() {
  const router = useRouter();
  const requested = useContinuityIntroRequest((state) => state.requested);
  const setRequested = useContinuityIntroRequest((state) => state.setRequested);
  const appMode = useChatAppModeStore((state) => state.appMode);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const tier = useTierStore((state) => state.tier);
  const planKnown = useTierStore((state) => state.lastRefreshedAt !== null);
  const [answeredOwner, setAnsweredOwner] = useState<string | null>(null);

  const owner = isClerkSignedIn && clerkUserId ? clerkUserId : null;
  const planHasTasks = canUseBillingPlanCapability(tier, 'agi_work');
  const wantsTurn =
    owner !== null &&
    appMode === 'cloud' &&
    planKnown &&
    planHasTasks &&
    answeredOwner !== owner &&
    !hasAcknowledgedContinuityOnboarding(owner);
  const hasTurn = usePromptTurn('continuity-intro', wantsTurn);
  usePromptHold(requested, 'continuity-intro');

  const close = useCallback(() => {
    setRequested(false);
    if (!owner) return;
    acknowledgeContinuityOnboarding(owner);
    setAnsweredOwner(owner);
  }, [owner, setRequested]);

  const startChat = useCallback(() => {
    if (!owner) {
      setRequested(false);
      router.push(beginCloudPostAuthIntent());
      return;
    }
    close();
    useChatAppModeStore.getState().setAppMode('cloud');
    router.replace('/(app)/(tabs)/chat');
  }, [close, owner, router, setRequested]);

  const notInPlan = owner !== null && planKnown && !planHasTasks;

  return (
    <IntroSheet
      visible={requested || hasTurn}
      onClose={close}
      testID="continuity-intro"
      title="Start a task, then step away"
      body="AGI Cloud keeps working while you’re away."
      footer={
        notInPlan ? (
          <>
            <EntryNote style={styles.planNote}>
              Multi-step tasks aren’t included in your plan.
            </EntryNote>
            <EntryOutlineButton testID="continuity-intro-done" label="Close" onPress={close} />
          </>
        ) : (
          <EntryButton
            testID="continuity-intro-start"
            label="Start a chat"
            accessibilityLabel="Start a chat in AGI Cloud"
            onPress={startChat}
          />
        )
      }
    >
      <IntroRow
        icon={MessageCircle}
        title="Ask in any chat"
        text="Say what you want done, in your own words."
      />
      <IntroRow
        icon={Bell}
        title="Get told when it’s ready"
        text="A notification takes you straight to the result."
      />
      <IntroRow
        icon={MonitorSmartphone}
        title="Open it anywhere"
        text="See the same task on the web and on desktop."
      />
    </IntroSheet>
  );
}

const styles = StyleSheet.create({
  planNote: { marginBottom: 12 },
});
