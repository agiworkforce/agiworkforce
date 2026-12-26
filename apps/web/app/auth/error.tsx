'use client';

import { Action } from '@/features/site/components/Action';
import { Trouble } from '@/features/site/entry/Trouble';

export default function AuthError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <Trouble
      heading="h2"
      title="Authentication Error"
      actions={
        <>
          <button type="button" onClick={retry} className="s-btn">
            Try again
          </button>
          <Action href="/login" kind="line">
            Go to sign in
          </Action>
        </>
      }
    >
      <p>
        We encountered an error during authentication. Please try again or return to the login page.
      </p>
    </Trouble>
  );
}
