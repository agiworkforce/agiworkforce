'use client';

import { useEffect } from 'react';
import { PageLink, useEmbeddedSignInPath } from '@shared/components/layout/EmbeddedPage';
import { getFriendlyError } from '@agiworkforce/utils';
import { useUiTranslation } from '@agiworkforce/ui/i18n';
import { Trouble } from '@/features/site/entry/Trouble';
import { logger } from '@shared/lib/logger';
import { PRODUCT_HOME_PATH } from '@/features/desktop-host/lib/deep-links';
import { useHomeHref } from '@/features/desktop-host/hooks/use-home-href';
import { useFriendlyErrorCopy } from '@/shared/hooks/use-friendly-error-copy';
import { useRecoveryAction } from '@/shared/hooks/use-recovery-action';
import { LEGAL_ENTITY } from '@/lib/legal-constants';

const SIGN_IN_HREF = '/login';

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    logger.error('Unhandled Next.js error boundary caught', {
      digest: error.digest,
      message: error.message,
    });
  }, [error]);

  const { t } = useUiTranslation('errors');
  const friendlyError = getFriendlyError(error);
  const friendly = useFriendlyErrorCopy(friendlyError);
  const { label, recover } = useRecoveryAction(error, retry);
  const homeHref = useHomeHref();
  const signInHref = useEmbeddedSignInPath() ?? SIGN_IN_HREF;
  const signInAction = friendlyError.icon === 'auth' && friendlyError.title === 'Sign In Required';

  return (
    <Trouble
      title={friendly.title}
      reference={
        error.digest
          ? t('boundary.supportReference', 'Reference for support: {{reference}}', {
              reference: error.digest,
            })
          : undefined
      }
      actions={
        <>
          <button type="button" onClick={recover} className="s-btn">
            {label}
          </button>
          <PageLink href={homeHref} omitWhenEmbedded className="s-btn" data-kind="line">
            {homeHref === PRODUCT_HOME_PATH
              ? t('boundary.goToChat', 'Go to chat')
              : t('boundary.goHome', 'Go home')}
          </PageLink>
          {signInAction && (
            <PageLink href={signInHref} omitWhenEmbedded className="s-btn" data-kind="line">
              {t('boundary.signIn', 'Sign in')}
            </PageLink>
          )}
        </>
      }
      foot={
        <>
          <p>
            {t('boundary.keepsHappening', 'If this keeps happening,')}{' '}
            <PageLink href="/contact" className="s-link">
              {t('boundary.contactSupport', 'contact support')}
            </PageLink>
            .
          </p>
          <p>
            &copy; {new Date().getFullYear()} {LEGAL_ENTITY}. All rights reserved.
          </p>
        </>
      }
    >
      <p>{friendly.message}</p>
      {friendly.suggestion && !friendly.suggestsSupport && <p>{friendly.suggestion}</p>}
    </Trouble>
  );
}
