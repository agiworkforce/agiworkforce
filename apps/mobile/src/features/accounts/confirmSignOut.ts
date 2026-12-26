import { Alert } from 'react-native';
import { useAuthStore } from '@/src/features/auth/store';
import {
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

/** Says that a log out did not end the session, and offers to finish it. */
export function reportLogOutFailure(error: unknown, onBusyChange?: (busy: boolean) => void): void {
  Alert.alert('Log out failed', deviceAccountErrorMessage(error, 'sign-out'), [
    { text: 'Not now', style: 'cancel' },
    {
      text: 'Try again',
      onPress: () => {
        onBusyChange?.(true);
        void useAuthStore
          .getState()
          .finishSignOut()
          .catch((again: unknown) => reportLogOutFailure(again, onBusyChange))
          .finally(() => onBusyChange?.(false));
      },
    },
  ]);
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
        const auth = useAuthStore.getState();
        if (auth.clerkUserId !== askedFor) {
          Alert.alert(
            'Account changed',
            'A different account is active now, so nothing was logged out.',
          );
          return;
        }
        onBusyChange?.(true);
        void auth
          .signOut()
          .catch((error: unknown) => reportLogOutFailure(error, onBusyChange))
          .finally(() => onBusyChange?.(false));
      },
    },
  ]);
}
