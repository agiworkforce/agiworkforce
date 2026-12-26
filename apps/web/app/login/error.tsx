'use client';

import { Trouble } from '@/features/site/entry/Trouble';
import { PageLink, UnlessEmbedded } from '@shared/components/layout/EmbeddedPage';
import { useHomeHref } from '@/features/desktop-host/hooks/use-home-href';
import { useProductIncidentOpen } from '@/lib/client/product-incident';
import { useSession } from '@/lib/identity/client';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const homeHref = useHomeHref();
  const incident = useProductIncidentOpen();
  const { isSignedIn } = useSession();

  return (
    <Trouble
      heading="h2"
      title={incident ? 'We are having a problem right now' : 'Something went wrong'}
      reference={error.digest ? `Error ID: ${error.digest}` : undefined}
      actions={
        <>
          <button type="button" onClick={retry} className="s-btn">
            Try Again
          </button>
          <UnlessEmbedded>
            <a href={homeHref} className="s-btn" data-kind="line">
              Go Home
            </a>
          </UnlessEmbedded>
        </>
      }
      foot={
        <p>
          If this keeps happening, write to{' '}
          <a href={contactMailto()} className="s-link">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      }
    >
      {incident ? (
        <>
          <p role="status">
            {isSignedIn
              ? 'You are signed in, but we cannot open your account right now. We are working on it.'
              : 'This page cannot open right now. We are working on it.'}
          </p>
          <p>
            See the{' '}
            <PageLink href="/status" className="s-link">
              status page
            </PageLink>{' '}
            for updates.
          </p>
        </>
      ) : (
        <p>This page didn't load. Try again.</p>
      )}
    </Trouble>
  );
}
