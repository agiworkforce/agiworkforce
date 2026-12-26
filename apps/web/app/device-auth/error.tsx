'use client';

import { Trouble } from '@/features/site/entry/Trouble';

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <Trouble
      heading="h2"
      title="Something went wrong"
      reference={error.digest ? `Error ID: ${error.digest}` : undefined}
      actions={
        <>
          <button type="button" onClick={retry} className="s-btn">
            Try Again
          </button>
          <a href="/" className="s-btn" data-kind="line">
            Go Home
          </a>
        </>
      }
    >
      <p>This page didn't load. Try again.</p>
    </Trouble>
  );
}
