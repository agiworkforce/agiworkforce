'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/pricing/pricing.module.css';
import { logger } from '@shared/lib/logger';

export default function PricingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logger.error('Pricing page error boundary caught', {
      digest: error.digest,
      message: error.message,
    });
  }, [error]);

  return (
    <SitePage>
      <div className="s-wrap s-chapter">
        <h1 className="s-h1">Unable to load pricing</h1>
        <p className={styles['errorText']}>
          We could not load the pricing information. Please try again or check back shortly.
        </p>
        <div className="s-actions">
          <button type="button" className="s-btn" onClick={reset}>
            Try again
          </button>
          <Link href="/" className="s-btn" data-kind="line">
            Go home
          </Link>
        </div>
        <p className={styles['errorText']}>
          If this problem persists,{' '}
          <Link href="/contact" className="s-link">
            contact our support team
          </Link>
          {error.digest ? `. Error ID: ${error.digest}` : null}
        </p>
      </div>
    </SitePage>
  );
}
