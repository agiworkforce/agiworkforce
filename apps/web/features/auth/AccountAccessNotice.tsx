import type { AccountUnavailableRefusal } from '@agiworkforce/cloud-contracts';
import { PageLink } from '@shared/components/layout/EmbeddedPage';

import { TermsReviewSignOut } from '@/app/login/complete/TermsReviewSignOut';
import { ACCOUNT_DENIAL_NOTICE, UNRECOGNISED_DENIAL_NOTICE } from '@/lib/auth/account-status';
import { AuthLegalFooter } from './AuthLegalFooter';
import { AuthStepFrame } from './AuthStepFrame';
import {
  AUTH_PRIMARY_BUTTON_CLASS,
  AUTH_STANDALONE_LINK_CLASS,
  AUTH_STEP_LINKS_CLASS,
} from './authStyles';
import { SuspensionAppeal } from './SuspensionAppeal';

const HELP_HREF = '/help';

/**
 * A suspended account stays signed in so it can appeal, so the way out is a
 * sign-out on the notice itself rather than a sign-in link.
 */
export function AccountAccessNotice({
  denial,
  signInHref,
}: {
  denial: AccountUnavailableRefusal;
  signInHref: string;
}) {
  const { reason } = denial;
  const { title, action } = reason ? ACCOUNT_DENIAL_NOTICE[reason] : UNRECOGNISED_DENIAL_NOTICE;
  const actionHref = denial.recoveryPath ?? (reason ? signInHref : HELP_HREF);

  return (
    <AuthStepFrame
      heading={title}
      detail={
        <p role="status" data-testid="account-access-notice">
          {denial.message}
        </p>
      }
      footer={
        <>
          <TermsReviewSignOut />
          <AuthLegalFooter />
        </>
      }
      focusHeading
    >
      {reason === 'suspended' ? (
        <div data-account-denial={reason}>
          <SuspensionAppeal signedIn />
          <div className={AUTH_STEP_LINKS_CLASS}>
            <PageLink href="/terms#s-11" className={AUTH_STANDALONE_LINK_CLASS}>
              When accounts are suspended
            </PageLink>
          </div>
        </div>
      ) : (
        <PageLink
          href={actionHref}
          className={AUTH_PRIMARY_BUTTON_CLASS}
          data-account-denial={reason ?? 'unrecognised'}
        >
          {action}
        </PageLink>
      )}
    </AuthStepFrame>
  );
}
