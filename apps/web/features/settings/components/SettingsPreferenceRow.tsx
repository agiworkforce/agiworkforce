'use client';

import { createContext, useContext } from 'react';
import { useCloudSettingsSyncStatus } from '@/features/settings/lib/cloud-settings-sync-status';
import { httpStatusMessage } from '@/lib/user-error-message';
import { SignInAgain } from './SignInAgain';

export const SETTINGS_SELECT_CLASS =
  'h-8 w-full min-w-0 truncate rounded-md border border-border bg-background px-2 text-sm text-foreground sm:w-56 sm:shrink-0';

/** Rows under one another with a hairline between them. */
export const SETTINGS_ROWS_CLASS = 'flex flex-col divide-y divide-border *:py-4';

const NoticeHeldContext = createContext(false);

/**
 * Holds the notice in view at the foot of a pane that stacks several parts. A choice may stand far
 * from the top of its part, so the parts leave the notice to the pane.
 */
export function PreferenceSyncNoticeHolder({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NoticeHeldContext.Provider value>{children}</NoticeHeldContext.Provider>
      {/* The pane's own bottom space is taken back, or rows would show below the notice. */}
      <div className="sticky -bottom-5 z-[var(--z-control)] bg-background py-3 empty:hidden sm:-bottom-6 roomy:-bottom-8">
        <PreferenceSyncNotice />
      </div>
    </>
  );
}

export function PreferenceSyncNotice() {
  const held = useContext(NoticeHeldContext);
  const { error, retry } = useCloudSettingsSyncStatus();
  if (held || !error) return null;
  // Signing in again clears this browser, and sending again cannot work before it.
  const ended = httpStatusMessage(401);
  const resend = ended !== null && error.includes(ended) ? null : retry;

  return (
    <p role="alert" className="flex items-center gap-2 text-xs text-danger">
      {error}
      {resend ? ' This device keeps your choice.' : null}
      <SignInAgain error={error} />
      {resend && (
        <button
          type="button"
          onClick={resend}
          className="rounded-md border border-border px-2 py-1 font-medium text-foreground hover:bg-muted"
        >
          Retry
        </button>
      )}
    </p>
  );
}

export function SettingsPreferenceRow({
  label,
  hint,
  hintId,
  htmlFor,
  children,
}: {
  label: React.ReactNode;
  hint?: string;
  hintId?: string;
  /** The field this row names, when the field does not name itself. */
  htmlFor?: string;
  children: React.ReactNode;
}) {
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div className="flex min-h-9 flex-col items-stretch gap-2 has-[[role=switch]]:flex-row has-[[role=switch]]:items-center has-[[role=switch]]:justify-between has-[[role=switch]]:gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span className={`flex min-w-0 flex-col gap-0.5 ${hint ? '' : 'sm:shrink-0'}`}>
        <Label htmlFor={htmlFor} className="text-sm text-foreground">
          {label}
        </Label>
        {hint && (
          <span id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
      {children}
    </div>
  );
}
