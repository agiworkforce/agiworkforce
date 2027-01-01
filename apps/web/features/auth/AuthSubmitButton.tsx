'use client';

import { Spinner } from '@agiworkforce/ui';

import { useAuthCopy } from './authCopy';
import { AUTH_PRIMARY_BUTTON_CLASS } from './authStyles';

export function AuthSubmitButton({
  label,
  busy = false,
  disabled = false,
  describedBy,
}: {
  label: string;
  busy?: boolean;
  disabled?: boolean;
  describedBy?: string;
}) {
  const copy = useAuthCopy();
  return (
    <button
      type="submit"
      className={AUTH_PRIMARY_BUTTON_CLASS}
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
    >
      {busy ? (
        <>
          {/* The mark is blue, as the button is; here it is white, as the words are. */}
          <Spinner size="sm" role="presentation" aria-hidden className="brightness-0 invert" />
          {copy.text('flow.working', 'Working')}
        </>
      ) : (
        label
      )}
    </button>
  );
}
