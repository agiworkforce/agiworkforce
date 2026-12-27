import { Alert } from 'react-native';
import { useAuthStore } from '@/src/features/auth/store';
import i18n from '@/src/i18n';
import { showToast } from '@/src/shared/components/Toast';
import {
  DeviceAccountError,
  activeDeviceAccount,
  deviceAccountErrorMessage,
  planSignOutHandover,
  type DeviceAccounts,
} from './deviceAccounts';

export function signOutMessage(accounts: DeviceAccounts, email: string | null | undefined): string {
  const ending = activeDeviceAccount(accounts)?.email ?? email ?? null;
  if (!ending) return 'Log out of AGI Cloud on this device?';
  const handover = planSignOutHandover(accounts);
  return handover
    ? `Log out of ${ending} on this device? You will continue as ${handover.next.email}.`
    : `Log out of ${ending} on this device?`;
}

const SAY_IT_TAKES_TIME_MS = 1_000;

/** Says that a log out failed, or that nobody could say what became of it, and offers another try. */
export function reportLogOutFailure(error: unknown, onBusyChange?: (busy: boolean) => void): void {
  const unknown = error instanceof DeviceAccountError && error.outcomeUnknown;
  Alert.alert(
    unknown ? i18n.t('auth:logOutUnconfirmedTitle') : 'Log out failed',
    deviceAccountErrorMessage(error, 'sign-out'),
    [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Try again',
        onPress: () => {
          onBusyChange?.(true);
          void logOutOrReport(useAuthStore.getState().finishSignOut(), onBusyChange).finally(() =>
            onBusyChange?.(false),
          );
        },
      },
    ],
  );
}

/**
 * Waits for a log out the person asked for, says so when it takes a while, since the account stays
 * on screen until its session is over, and offers another try when it fails. True once it worked.
 */
export async function logOutOrReport(
  leaving: Promise<void>,
  onBusyChange?: (busy: boolean) => void,
): Promise<boolean> {
  const slow = setTimeout(() => showToast(i18n.t('common:loggingOut')), SAY_IT_TAKES_TIME_MS);
  try {
    await leaving;
    return true;
  } catch (error) {
    reportLogOutFailure(error, onBusyChange);
    return false;
  } finally {
    clearTimeout(slow);
  }
}

/**
 * The one Log out question every screen asks. It names the account that ends
 * and the one that takes over, and it logs out only the account it named: if
 * another account became active while the question was open, nothing ends.
 */
export function confirmSignOut(
  accounts: DeviceAccounts,
  email?: string | null,
  onBusyChange?: (busy: boolean) => void,
): void {
  const askedFor = useAuthStore.getState().clerkUserId;
  Alert.alert('Log out', signOutMessage(accounts, email), [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Log out',
      style: 'destructive',
      onPress: () => {
        if (useAuthStore.getState().clerkUserId !== askedFor) {
          Alert.alert(
            'Account changed',
            'A different account is active now, so nothing was logged out.',
          );
          return;
        }
        onBusyChange?.(true);
        void logOutOrReport(useAuthStore.getState().signOut(), onBusyChange).finally(() =>
          onBusyChange?.(false),
        );
      },
    },
  ]);
}
