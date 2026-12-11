import type { AccountUnavailableRefusal } from '@agiworkforce/cloud-contracts';

import { AccountAccessNotice } from './AccountAccessNotice';
import { AuthLayout } from './AuthLayout';
import { AUTH_LOGIN_PATH } from './authRoutes';

export function AccountUnavailableScreen({ refusal }: { refusal: AccountUnavailableRefusal }) {
  return (
    <AuthLayout scene>
      <AccountAccessNotice denial={refusal} signInHref={AUTH_LOGIN_PATH} />
    </AuthLayout>
  );
}
