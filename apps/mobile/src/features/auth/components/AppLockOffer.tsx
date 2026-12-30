import { useEffect, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useBiometricFlag } from '@/lib/biometricFlagStore';
import { useAuthStore } from '@/src/features/auth/store';
import { appLockWording } from '@/src/features/auth/services/appLockWording';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { usePromptTurn } from '@/src/features/onboarding/promptCoordinator';
import { EntryButton, EntryLinkButton, IntroSheet } from '@/src/ui/entry';

function canOfferToAccount(account: CloudAccountEpoch | null): account is CloudAccountEpoch {
  return (
    isCloudAccountEpochCurrent(account) &&
    useAuthStore.getState().isClerkSignedIn &&
    useAuthStore.getState().clerkUserId === account.ownerId &&
    useWaitlistStore.getState().cloudUnlocked
  );
}

export function AppLockOffer() {
  const signedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const cloudUnlocked = useWaitlistStore((state) => state.cloudUnlocked);
  const hydrated = useBiometricFlag((state) => state.hydrated);
  const enabled = useBiometricFlag((state) => state.enabled);
  const prompted = useBiometricFlag((state) => state.prompted);
  const [offerAccount, setOfferAccount] = useState<CloudAccountEpoch | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!signedIn || !clerkUserId || !cloudUnlocked || !hydrated || enabled || prompted) {
      setOfferAccount(null);
      return;
    }
    const account = captureCloudAccountEpoch();
    if (!canOfferToAccount(account)) return;
    let cancelled = false;
    void Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ])
      .then(([hasHardware, enrolled]) => {
        if (!cancelled && hasHardware && enrolled && canOfferToAccount(account)) {
          setOfferAccount(account);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, clerkUserId, cloudUnlocked, hydrated, enabled, prompted]);

  const visible = usePromptTurn(
    'app-lock-offer',
    canOfferToAccount(offerAccount) && !enabled && !prompted,
  );

  const skip = async () => {
    if (!canOfferToAccount(offerAccount) || busy) return;
    setBusy(true);
    try {
      await useBiometricFlag.getState().markPrompted();
      setOfferAccount(null);
    } catch {
      Alert.alert('Could not save your choice', 'Try again or turn on App Lock in Settings.');
    } finally {
      setBusy(false);
    }
  };

  const enable = async () => {
    const account = offerAccount;
    if (!canOfferToAccount(account) || busy) return;
    setBusy(true);
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Turn On AGI App Lock',
        fallbackLabel: 'Use Passcode',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });
      if (!result.success || !canOfferToAccount(account)) return;
      await useBiometricFlag.getState().setEnabled(true);
      await useBiometricFlag
        .getState()
        .markPrompted()
        .catch(() => undefined);
      setOfferAccount(null);
    } catch {
      if (canOfferToAccount(account)) {
        Alert.alert('Could not turn on App Lock', 'Secure storage is unavailable on this device.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <IntroSheet
      visible={visible}
      onClose={() => void skip()}
      testID="app-lock-offer"
      title="Protect AGI with App Lock"
      body={appLockWording().offer}
      footer={
        <>
          <EntryButton
            label={busy ? 'Confirming…' : 'Turn on App Lock'}
            accessibilityLabel="Turn on App Lock"
            disabled={busy}
            onPress={() => void enable()}
          />
          <EntryLinkButton
            label="Skip for now"
            accessibilityLabel="Skip App Lock"
            disabled={busy}
            onPress={() => void skip()}
            style={styles.skip}
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  skip: { justifyContent: 'center' },
});
