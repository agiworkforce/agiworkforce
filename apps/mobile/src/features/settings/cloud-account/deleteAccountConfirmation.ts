import { Platform } from 'react-native';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';

export interface DestructiveConfirmation {
  title: string;
  message: string;
  cancelLabel: string;
  confirmLabel: string;
}

export function deleteAccountConfirmation(nativePurchases: boolean): DestructiveConfirmation {
  return {
    title: 'Delete Account',
    message:
      'This schedules your AGI Cloud account, chats, projects, memory and artifacts for permanent deletion. ' +
      'Sign in to cancel before the cancellation deadline shown after scheduling. ' +
      'Erasure is processed after the deadline and may take longer. Once erasure begins, it cannot be undone. ' +
      'Anything the law or an active legal hold requires us to keep is kept. ' +
      'A paid plan ends when erasure runs, and its unused time is not refunded. ' +
      (nativePurchases
        ? 'A plan bought on the web stops renewing now, and cancelling the deletion turns renewal back on. ' +
          'A plan bought through the App Store or Google Play keeps billing until you cancel it there. '
        : 'A renewing plan stops renewing now, and cancelling the deletion turns renewal back on. ') +
      'You will be signed out after scheduling is confirmed, and Local Mode data stays on this device. ' +
      'Export your Cloud data above first to keep a copy.' +
      (Platform.OS === 'ios'
        ? ' If you signed in with Apple, also remove this app under Settings, your name, Sign in with Apple.'
        : ''),
    cancelLabel: 'Cancel',
    confirmLabel: 'Delete Account',
  };
}

export const DELETE_ACCOUNT_CONFIRMATION: DestructiveConfirmation = deleteAccountConfirmation(
  NATIVE_PURCHASES_AVAILABLE,
);
