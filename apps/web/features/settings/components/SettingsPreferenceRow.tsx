'use client';

import { useCloudSettingsSyncStatus } from '@/features/settings/lib/cloud-settings-sync-status';
import { httpStatusMessage } from '@/lib/user-error-message';
import { SignInAgain } from './SignInAgain';

export const SETTINGS_SELECT_CLASS =
  'h-8 w-full min-w-0 truncate rounded-md border border-border bg-background px-2 text-sm text-foreground sm:w-auto';

export function PreferenceSyncNotice() {
  const { error, retry } = useCloudSettingsSyncStatus();
  if (!error) return null;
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
  children,
}: {
  label: string;
  hint?: string;
  hintId?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-9 flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span className={`flex min-w-0 flex-col gap-0.5 ${hint ? '' : 'sm:shrink-0'}`}>
        <span className="text-sm text-foreground">{label}</span>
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
