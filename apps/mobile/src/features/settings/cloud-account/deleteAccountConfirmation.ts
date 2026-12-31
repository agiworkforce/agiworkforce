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
      'Your AGI Cloud account, chats, projects, memory and artifacts are deleted for good, and you are signed out. ' +
      'To cancel, sign in before the deadline shown next. ' +
      'Some records are kept, including what the law or a legal hold requires. ' +
      (nativePurchases
        ? 'A plan bought on the web stops renewing, without a refund for unused time. ' +
          'A plan bought through the App Store or Google Play keeps billing until you cancel it there. '
        : 'A paid plan stops renewing, without a refund for unused time. ') +
      'Local Mode data stays on this device. ' +
      'To keep a copy, export your data first.' +
      (Platform.OS === 'ios'
        ? ' If you use Sign in with Apple, also remove this app there in Settings.'
        : ''),
    cancelLabel: 'Cancel',
    confirmLabel: 'Delete Account',
  };
}

export const DELETE_ACCOUNT_CONFIRMATION: DestructiveConfirmation = deleteAccountConfirmation(
  NATIVE_PURCHASES_AVAILABLE,
);
