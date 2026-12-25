'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { logger } from '@shared/lib/logger';
import { Trouble } from '@/features/site/entry/Trouble';

export default function FeaturesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logger.error('Features page error boundary caught', {
      digest: error.digest,
      message: error.message,
    });
  }, [error]);

  return (
    <Trouble
      main
      title="Unable to load this page."
      reference={error.digest ? `Error ID: ${error.digest}` : undefined}
      actions={
        <>
          <button type="button" onClick={reset} className="s-btn">
            Try again
          </button>
          <Link href="/" className="s-btn" data-kind="line">
            Go home
          </Link>
        </>
      }
      foot={
        <p>
          If this problem persists,{' '}
          <Link href="/contact" className="s-link">
            contact support
          </Link>
          .
        </p>
      }
    >
      <p>This page didn&rsquo;t load. Try again.</p>
    </Trouble>
  );
}
