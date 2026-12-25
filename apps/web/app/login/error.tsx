'use client';

import { Trouble } from '@/features/site/entry/Trouble';
import { UnlessEmbedded } from '@shared/components/layout/EmbeddedPage';
import { useHomeHref } from '@/features/desktop-host/hooks/use-home-href';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const homeHref = useHomeHref();

  return (
    <Trouble
      heading="h2"
      title="Something went wrong"
      reference={error.digest ? `Error ID: ${error.digest}` : undefined}
      actions={
        <>
          <button type="button" onClick={reset} className="s-btn">
            Try Again
          </button>
          <UnlessEmbedded>
            <a href={homeHref} className="s-btn" data-kind="line">
              Go Home
            </a>
          </UnlessEmbedded>
        </>
      }
    >
      <p>This page didn't load. Try again.</p>
    </Trouble>
  );
}
