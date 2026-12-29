'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { ChevronRight, LogOut } from 'lucide-react';
import { useConfirmAction } from '@agiworkforce/ui';
import { ENGLISH_ONLY } from '@shared/lib/english-only';
import { zodResolver } from '@hookform/resolvers/zod';
import { useUserSettings, useUpdateSettings } from '@features/settings/hooks/use-settings-queries';
import {
  SESSION_TIMEOUT_OFF,
  resolveSessionTimeout,
  sessionTimeoutSettingsPatch,
} from '@agiworkforce/cloud-contracts/account-security';
import {
  securitySettingsSchema,
  type SecuritySettingsFormData,
} from '@features/settings/schemas/settings-validation';
import { TwoFactorPanel } from '@features/settings/components/Settings/TwoFactor';
import { PasswordEditor } from '@features/settings/components/Settings/PasswordEditor';
import { TwoFactorEnrollmentPanel } from '@features/settings/components/Settings/TwoFactorEnrollment';
import { PasskeysPanel } from '@features/settings/components/Settings/PasskeysPanel';
import { AdvancedAccountSecurityPanel } from '@/features/account-security/components/AdvancedAccountSecurityPanel';
import { SignInMethodsPanel } from '@features/settings/components/Settings/SignInMethodsPanel';
import { AuditLogPanel } from '@features/settings/components/AuditLogPanel';
import { OpenTakeoverNotice } from '@features/settings/components/OpenTakeoverNotice';
import { DeviceSignInToggle } from '@features/settings/components/DeviceSignInToggle';
import { useMfaStatus } from '@features/settings/hooks/use-mfa-readers';
import { useCurrentUser, useSessionEndCheck } from '@/lib/identity/client';
import { artifactWorkLostOnLogOut } from '@/features/chat/lib/unsaved-artifact-work';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import { HelpArticleLink } from '@/features/support/components/HelpArticleLink';
import { useAuthStore } from '@shared/stores/authentication-store';
import {
  forgetOtherDevicesNotice,
  keepOtherDevicesNotice,
  showOtherDevicesNotice,
  type OtherDevices,
} from '@shared/components/OtherDevicesNotice';
import { noteLogOutBegins, noteLogOutGivenUp } from '@shared/stores/session-over';
import { closeFailedNotice, logOutOrOfferAgain } from '@shared/hooks/useLogOut';
import { TimeoutPresets } from '@shared/lib/error-utils';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@features/settings/hooks/useStepUp';
import { SettingsSectionLink } from '@features/settings/components/SettingsSectionLink';
import { toUserMessage } from '@/lib/user-error-message';
import { useEmbeddedSignInPath } from '@shared/components/layout/EmbeddedPage';
import { PaneTitle } from '@shared/components/PaneTitle';
import { readApiError } from './AccountSection';
import { SettingName, namedAsSetting } from '@/features/settings/components/SettingName';

const sessionRowStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-4)',
  padding: 'var(--space-3) 0',
  borderTop: '1px solid var(--settings-border)',
  width: '100%',
} as const;

const sessionLabelStyle = { margin: 0, fontSize: 14, color: 'var(--text-1)' } as const;
const sessionHintStyle = { margin: 0, fontSize: 12, color: 'var(--text-3)' } as const;

/** The route's own account of a run that stopped part way: this session is alive, and it says so. */
function saysHowFarItCame(data: unknown): boolean {
  return data !== null && typeof data === 'object' && 'currentSessionRevoked' in data;
}

function SessionsPanel() {
  const { confirm, dialog: confirmDialog } = useConfirmAction(ENGLISH_ONLY);
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const logout = useAuthStore((s) => s.logout);
  const sessionHasEnded = useSessionEndCheck();
  const signedOutPath = useEmbeddedSignInPath() ?? '/login';
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const captureSession = useSessionSnapshot();
  const mounted = useRef(true);
  const offeredAgain = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (offeredAgain.current) closeFailedNotice();
    };
  }, []);

  const endEverySession = useCallback(async () => {
    setLoggingOut(true);
    setLogoutError(null);
    // The step-up proof belongs to the session that confirmed this action, so
    // the replay is not started once that session is gone. The request itself
    // carries the cookie of whichever session is current when it leaves; the
    // server binds the proof to the user, action and resource, and refuses the
    // proofless first send, so another account's cookie cannot complete it.
    const session = captureSession();
    if (!session) {
      setLogoutError('You are signed out. Sign in again to continue.');
      setLoggingOut(false);
      return;
    }
    const authority = createRequestAuthority(session, () => mounted.current);
    const request: { is: 'unsent' | 'sent' | 'answered' } = { is: 'unsent' };
    /** What can be said of the other devices, should this session turn out to be over. */
    let others: OtherDevices | null = null;
    const leave = () => logout({ alreadyEnded: true, redirectUrl: signedOutPath });
    try {
      const response = await withStepUp(
        async (stepUpHeaders) => {
          request.is = 'unsent';
          const headers = { ...(await addCsrfHeaders()), ...stepUpHeaders };
          request.is = 'sent';
          noteLogOutBegins(session.sessionId);
          const response = await fetch('/api/settings/sessions', {
            method: 'DELETE',
            headers,
            signal: AbortSignal.timeout(TimeoutPresets.LONG_RUNNING),
          });
          request.is = 'answered';
          return response;
        },
        null,
        { authority },
      );
      const data: unknown = await response.json().catch(() => ({}));
      // It ends this session last but one step, so an error after that comes from a session that is over.
      if (response.status === 401) others = 'still-in';
      else if (response.status >= 500 && !saysHowFarItCame(data)) others = 'unconfirmed';
      if (!response.ok) throw new Error(readApiError(data, 'Unable to log out every device.'));
      await leave();
    } catch (err) {
      const cancelled = isStepUpCancelled(err);
      const unanswered = !cancelled && request.is !== 'answered';
      if (unanswered) others = request.is === 'sent' ? 'unconfirmed' : 'still-in';
      if (others !== null && (await sessionHasEnded(session.sessionId))) {
        // This session can be over for a reason of its own, which says nothing about the others.
        keepOtherDevicesNotice(others, session.sessionId);
        try {
          await leave();
        } catch (error) {
          forgetOtherDevicesNotice();
          throw error;
        }
        showOtherDevicesNotice(others);
        return;
      }
      noteLogOutGivenUp();
      setLoggingOut(false);
      if (unanswered) throw err;
      if (!cancelled) setLogoutError(toUserMessage(err, 'Sign out failed.'));
    } finally {
      authority.retire();
    }
  }, [captureSession, logout, sessionHasEnded, signedOutPath, withStepUp]);

  const handleLogOutAll = useCallback(async () => {
    offeredAgain.current = !(await logOutOrOfferAgain(endEverySession));
    if (offeredAgain.current && !mounted.current) closeFailedNotice();
  }, [endEverySession]);

  return (
    <section
      aria-labelledby="settings-sessions-heading"
      style={{
        border: '1px solid var(--settings-border)',
        borderRadius: 'var(--radius-lg)',
        background: 'var(--bg-elev)',
        padding: 'var(--space-4) var(--space-5)',
      }}
    >
      {confirmDialog}
      {stepUpDialog}
      <h2
        id="settings-sessions-heading"
        style={{
          margin: '0 0 var(--space-3)',
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--text-2)',
        }}
      >
        Sessions
      </h2>
      <SettingsSectionLink
        section="account"
        style={{ ...sessionRowStyle, textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
      >
        <span style={{ minWidth: 0 }}>
          <span style={{ ...sessionLabelStyle, display: 'block' }}>
            <SettingName id="activeSessions" />
          </span>
          <span style={{ ...sessionHintStyle, display: 'block' }}>
            Review every signed-in device in Account and revoke any you do not recognize.
          </span>
        </span>
        <ChevronRight size={16} aria-hidden="true" color="var(--text-3)" />
      </SettingsSectionLink>
      <div style={{ ...sessionRowStyle, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <p style={sessionLabelStyle}>
            <SettingName id="logOutEverywhere" />
          </p>
          <p style={sessionHintStyle}>Ends every active session, including this one.</p>
        </div>
        <button
          type="button"
          {...namedAsSetting('logOutEverywhere')}
          onClick={() =>
            confirm({
              title: 'Log out of all devices?',
              description: [
                'Every signed-in session on every device ends immediately, including this one. You will need to sign in again.',
                artifactWorkLostOnLogOut(),
              ]
                .filter(Boolean)
                .join(' '),
              confirmLabel: 'Log out everywhere',
              onConfirm: handleLogOutAll,
            })
          }
          disabled={loggingOut}
          style={{
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 'var(--space-2)',
            padding: 'var(--space-2) var(--space-4)',
            fontSize: 14,
            fontWeight: 500,
            color: 'var(--text-1)',
            background: 'transparent',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            cursor: loggingOut ? 'default' : 'pointer',
            opacity: loggingOut ? 0.5 : 1,
          }}
        >
          <LogOut size={14} aria-hidden="true" />
          {loggingOut ? 'Signing out...' : 'Log out'}
        </button>
      </div>
      {logoutError ? (
        <p
          role="alert"
          style={{
            margin: 'var(--space-2) 0 0',
            fontSize: 14,
            color: 'var(--settings-destructive-text)',
          }}
        >
          {logoutError}
        </p>
      ) : null}
    </section>
  );
}

export function SecuritySection({
  passwordEditorActive = true,
  signInMethodsActive = true,
  twoFactorActive = true,
  deviceSignInActive = true,
}: {
  passwordEditorActive?: boolean;
  signInMethodsActive?: boolean;
  twoFactorActive?: boolean;
  deviceSignInActive?: boolean;
}) {
  const { data: serverSettings, isLoading, isError: settingsFailed } = useUserSettings();
  const updateSettingsMutation = useUpdateSettings();
  const identity = useCurrentUser();
  const currentUser = identity.isLoaded && identity.isSignedIn ? identity.user : null;
  const passwordFocus = useRef<(() => void) | null>(null);

  const securityForm = useForm<SecuritySettingsFormData>({
    resolver: zodResolver(securitySettingsSchema) as Resolver<SecuritySettingsFormData>,
    defaultValues: {
      session_timeout: SESSION_TIMEOUT_OFF,
    },
  });

  const { data: authenticatorStatus } = useMfaStatus(twoFactorActive);

  const openPasswordForm = useCallback(() => {
    passwordFocus.current?.();
  }, []);

  const savedTimeout = serverSettings ? resolveSessionTimeout(serverSettings) : null;
  const savingTimeout = updateSettingsMutation.isPending;
  useEffect(() => {
    // While a choice is being saved the cached settings already hold it, and give it up again if
    // the save fails: what the person chose stays theirs until then, and to try again after.
    if (savedTimeout === null || savingTimeout) return;
    const chosen = securityForm.getValues('session_timeout');
    const isUnsaved =
      chosen !== securityForm.formState.defaultValues?.session_timeout && chosen !== savedTimeout;
    securityForm.reset({ session_timeout: savedTimeout });
    if (isUnsaved) securityForm.setValue('session_timeout', chosen, { shouldDirty: true });
    // securityForm is stable from useForm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedTimeout, savingTimeout]);

  const handleSaveSecurity = useCallback(
    (data: SecuritySettingsFormData) => {
      updateSettingsMutation.mutate(sessionTimeoutSettingsPatch(data.session_timeout));
    },
    [updateSettingsMutation],
  );

  return (
    <div
      {...ENGLISH_ONLY}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}
    >
      <div>
        <PaneTitle className="mb-1">Security</PaneTitle>
        <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 0 }}>
          Sign-in methods, two-factor, passkeys, password and sessions.
        </p>
        <div style={{ marginTop: 'var(--space-2)' }}>
          <HelpArticleLink docId="account-security" label="How account security works" />
        </div>
      </div>

      <OpenTakeoverNotice />

      <SignInMethodsPanel
        active={signInMethodsActive}
        onOpenPassword={isLoading ? undefined : openPasswordForm}
      />

      <PasskeysPanel />

      <AdvancedAccountSecurityPanel />

      <TwoFactorEnrollmentPanel active={twoFactorActive} />

      {settingsFailed ? (
        <p
          role="alert"
          style={{ margin: 0, fontSize: 13, color: 'var(--settings-destructive-text)' }}
        >
          Your saved session timeout could not be loaded, so the value below is the default.
        </p>
      ) : null}

      {isLoading ? (
        <div style={{ fontSize: 13, color: 'var(--text-3)' }}>Loading security settings...</div>
      ) : (
        <TwoFactorPanel
          securityForm={securityForm}
          isSaving={updateSettingsMutation.isPending}
          isUpdateSettingsPending={updateSettingsMutation.isPending}
          onSaveSecurity={handleSaveSecurity}
          passwordPanel={
            <PasswordEditor
              active={passwordEditorActive}
              policy={currentUser}
              focus={passwordFocus}
            />
          }
        />
      )}

      <SessionsPanel />

      <AuditLogPanel />

      <DeviceSignInToggle active={deviceSignInActive} />

      <section
        aria-label="Account security availability"
        style={{
          border: '1px solid var(--settings-border)',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--bg-elev)',
          padding: 'var(--space-4) var(--space-5)',
        }}
      >
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--text-2)',
            marginBottom: 'var(--space-1)',
          }}
        >
          Current account boundary
        </div>
        <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-3)' }}>
          SMS MFA is not available, and no device skips the sign-in checks. Hardware security keys
          work with Advanced Account Security. Devices you linked, such as the CLI, VS Code, the
          Chrome extension or the desktop app, are listed in Account settings under Linked devices,
          where you can unlink each one. Passkeys sign you in.{' '}
          {!authenticatorStatus
            ? 'Authenticator app and backup code availability has not been confirmed.'
            : authenticatorStatus.enrollmentAvailable
              ? 'Authenticator app codes (TOTP) with recovery backup codes are the supported second factor.'
              : 'Authenticator app codes (TOTP) and backup codes are temporarily unavailable.'}{' '}
          To review or revoke a single session, use Account settings.
        </p>
      </section>

      <section
        aria-label="Trusted contact availability"
        style={{
          border: '1px solid var(--settings-border)',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--bg-elev)',
          padding: 'var(--space-4) var(--space-5)',
        }}
      >
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--text-2)',
            marginBottom: 'var(--space-1)',
          }}
        >
          Trusted contact not configured
        </div>
        <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-3)' }}>
          AGI does not monitor conversations to notify another person. No contact receives
          conversation content or automatic safety alerts.
        </p>
      </section>
    </div>
  );
}
