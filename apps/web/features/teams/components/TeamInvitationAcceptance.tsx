'use client';

import { settingsSectionPath } from '@/features/settings/lib/web-settings-sections';
import { useEffect, useRef, useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import { useSession } from '@/lib/identity/client';
import { Mail, Users } from 'lucide-react';
import { z } from 'zod';
import { Action } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { LinkedCard } from '@/features/site/entry/LinkedCard';
import styles from '@/features/site/entry/entry.module.css';
import { getAuthToken } from '@shared/lib/get-auth-token';
import { getCsrfToken } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';

const INVITATION_TOKEN_STORAGE_KEY = 'agi.team.invitation-token';

interface Owned {
  owner: string;
}

type Completion = (Owned & { action: 'accept' | 'decline'; role?: string }) | null;

const InvitationResponseSchema = z.object({
  membership: z.object({ role: z.enum(['owner', 'admin', 'member', 'viewer']) }).optional(),
});

function readErrorMessage(value: unknown, fallback: string): string {
  if (!value || typeof value !== 'object') return fallback;
  const error = (value as { error?: unknown }).error;
  if (typeof error === 'string' && error) return error;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return fallback;
}

export function TeamInvitationAcceptance() {
  const { isLoaded, isSignedIn, userId, sessionId } = useSession();
  const identityKey = isSignedIn ? `${userId}:${sessionId}` : 'signed-out';
  const identityKeyRef = useRef(identityKey);
  const [token, setToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const [pending, setPending] = useState<(Owned & { action: 'accept' | 'decline' }) | null>(null);
  const [failure, setFailure] = useState<(Owned & { message: string }) | null>(null);
  const [recorded, setCompletion] = useState<Completion>(null);
  const { confirm, dialog } = useConfirmAction();
  const pendingAction = pending?.owner === identityKey ? pending.action : null;
  const error = failure?.owner === identityKey ? failure.message : null;
  const completion = recorded?.owner === identityKey ? recorded : null;

  useEffect(() => {
    identityKeyRef.current = identityKey;
  }, [identityKey]);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const fragmentToken = fragment.get('token');
    if (fragmentToken && fragmentToken.length >= 20 && fragmentToken.length <= 512) {
      window.sessionStorage.setItem(INVITATION_TOKEN_STORAGE_KEY, fragmentToken);
      window.history.replaceState(null, '', '/invite');
    }

    setToken(window.sessionStorage.getItem(INVITATION_TOKEN_STORAGE_KEY));
    setTokenReady(true);
  }, []);

  async function respond(action: 'accept' | 'decline') {
    if (!token) return;
    const owner = identityKey;
    const stillOwner = () => identityKeyRef.current === owner;
    setPending({ action, owner });
    setFailure(null);

    try {
      const authToken = await getAuthToken();
      if (!stillOwner()) return;
      if (!authToken) throw new Error('Sign in with the invited email address to continue.');
      const csrfToken = await getCsrfToken();
      if (!stillOwner()) return;
      const response = await fetch('/api/settings/team/invitations/accept', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ token, action }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(readErrorMessage(body, `The invitation could not be ${action}ed.`));
      }

      const parsedBody = InvitationResponseSchema.safeParse(body);
      if (!parsedBody.success) {
        throw new Error('The server returned an invalid invitation response. Please try again.');
      }

      window.sessionStorage.removeItem(INVITATION_TOKEN_STORAGE_KEY);
      setToken(null);
      if (!stillOwner()) return;
      setCompletion({ action, owner, role: parsedBody.data.membership?.role });
    } catch (caught) {
      if (stillOwner()) {
        setFailure({
          message: toUserMessage(caught, 'The invitation could not be updated.'),
          owner,
        });
      }
    } finally {
      setPending((current) => (current?.owner === owner ? null : current));
    }
  }

  function requestDecline() {
    confirm({
      title: 'Decline this invitation?',
      description:
        'This link stops working and you will not join the workspace. To join later, an administrator has to send you a new invitation.',
      confirmLabel: 'Decline invitation',
      cancelLabel: 'Keep invitation',
      onConfirm: () => respond('decline'),
    });
  }

  return (
    <EntryPage>
      {dialog}
      <LinkedCard
        from={<Mail strokeWidth={1.75} />}
        to={<Users strokeWidth={1.75} />}
        state={
          completion?.action === 'accept'
            ? 'joined'
            : completion || (tokenReady && !token)
              ? 'apart'
              : 'waiting'
        }
        labelledBy="team-invitation-title"
        busy={pendingAction !== null || undefined}
      >
        <h1 className="s-h2" id="team-invitation-title">
          Join the workspace.
        </h1>

        {!tokenReady || !isLoaded ? (
          <p className="s-copy" role="status">
            Checking your invitation…
          </p>
        ) : completion ? (
          <>
            <p className={`s-copy ${styles['outcome']}`}>
              {completion.action === 'accept'
                ? `Invitation accepted${completion.role ? ` as ${completion.role}` : ''}.`
                : 'Invitation declined.'}
            </p>
            {completion.action === 'accept' ? (
              <a href={settingsSectionPath('team')} className="s-btn">
                Open workspace settings
              </a>
            ) : (
              <Action href="/">Return to AGI</Action>
            )}
          </>
        ) : !token ? (
          <>
            <p className="s-copy" role="alert">
              This invitation link is missing or incomplete. Ask the workspace administrator for a
              new private link.
            </p>
            <Action href="/" kind="line">
              Return to AGI
            </Action>
          </>
        ) : !isSignedIn ? (
          <>
            <p className="s-copy">
              Sign in with the exact email address that received this invitation. Your private token
              stays in this browser tab while you authenticate.
            </p>
            <div className={`s-actions ${styles['actions']}`}>
              <Action href="/login?redirectTo=%2Finvite">Sign in to continue</Action>
              <Action href="/signup?redirectTo=%2Finvite" kind="line">
                Create account
              </Action>
            </div>
          </>
        ) : (
          <>
            <p className="s-copy">
              Accepting adds this account to the workspace with the role chosen by its administrator
              and makes it active. You can switch back to Personal or another workspace from the
              account menu.
            </p>
            {error ? (
              <p role="alert" className="s-error">
                {error}
              </p>
            ) : null}
            <div className={styles['pair']}>
              <button
                type="button"
                className="s-btn"
                disabled={pendingAction !== null}
                onClick={() => void respond('accept')}
              >
                {pendingAction === 'accept' ? 'Joining…' : 'Accept invitation'}
              </button>
              <button
                type="button"
                className="s-btn"
                data-kind="line"
                disabled={pendingAction !== null}
                onClick={requestDecline}
              >
                {pendingAction === 'decline' ? 'Declining…' : 'Decline'}
              </button>
            </div>
            <p className={styles['foot']}>
              The invitation is bound to the invited email. A forwarded link cannot grant access to
              a different signed-in account.
            </p>
          </>
        )}
      </LinkedCard>
    </EntryPage>
  );
}
