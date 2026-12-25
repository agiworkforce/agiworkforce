'use client';

import { Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import {
  MANAGED_CLOUD_SLACK_LINK_PATH,
  ManagedCloudSlackLinkPreviewSchema,
  ManagedCloudSlackLinkSignInSchema,
  type ManagedCloudSlackLinkPreview,
} from '@agiworkforce/cloud-contracts';

import { Arrow } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { LinkedCard, type LinkState } from '@/features/site/entry/LinkedCard';
import { AGI_END } from '@/features/site/entry/EndMarks';
import { Settled } from '@/features/site/entry/Settled';
import styles from '@/features/site/entry/entry.module.css';
import { webEntryHref, webSignInHref } from '@/features/marketing/components/system/nav';
import { useCurrentUser } from '@/lib/identity/client';
import {
  SLACK_LINK_RESULT_PARAM,
  isSlackLinkResult,
  type SlackLinkResult,
} from '@/lib/slack/slack-contract';
import { toUserMessage } from '@/lib/user-error-message';
import { apiErrorMessage } from '@/shared/utils/api-error';

const SLACK_END = (
  <span className="s-initial" style={{ '--mark-size': '28px' } as CSSProperties}>
    <span>S</span>
  </span>
);
const SETTINGS_PATH = '/chat?settings=slack';
const LOOKUP_FAILED =
  'This link could not be checked. Send AGI a message in Slack to get a new one.';
const CONNECT_FAILED = 'Your Slack account could not be connected.';

const RESULT_MESSAGE: Readonly<Record<Exclude<SlackLinkResult, 'linked'>, string>> = {
  denied: 'Slack sign-in was cancelled, so nothing was connected. Open the link from Slack again.',
  mismatch:
    'You signed in to Slack as a different person or workspace than the one this link was made for, so nothing was connected. Only the Slack account that asked AGI for the link can connect it.',
  expired:
    'This link has expired or was already used. Send AGI a message in Slack to get a new one.',
  conflict: 'This Slack account is already connected to another AGI account.',
  invalid_state:
    'The Slack sign-in expired or finished in another browser. Open the link from Slack again.',
  not_allowed:
    'This AGI account cannot connect Slack in the workspace you chose. Check the plan and workspace, then open the link again.',
  unavailable: 'AGI in Slack is not available right now.',
  failed: 'Slack sign-in could not be finished. Open the link from Slack again.',
};

type LookupState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; preview: ManagedCloudSlackLinkPreview };

function SlackLinkForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') ?? '';
  const resultParam = searchParams.get(SLACK_LINK_RESULT_PARAM);
  const result = isSlackLinkResult(resultParam) ? resultParam : null;
  const { isLoaded, isSignedIn, user } = useCurrentUser();
  const [lookup, setLookup] = useState<LookupState>({ kind: 'idle' });
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);

  const redirectPath = `/slack/link?token=${encodeURIComponent(token)}`;
  const signInHref = webSignInHref(redirectPath);
  const signUpHref = webEntryHref(redirectPath);
  const accountLabel = user?.email ?? user?.emails[0] ?? user?.fullName ?? null;

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !token) {
      setLookup({ kind: 'idle' });
      return;
    }
    const controller = new AbortController();
    setLookup({ kind: 'loading' });
    void fetch(`${MANAGED_CLOUD_SLACK_LINK_PATH}?token=${encodeURIComponent(token)}`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as unknown;
        if (!response.ok) throw new Error(apiErrorMessage(body, LOOKUP_FAILED));
        const parsed = ManagedCloudSlackLinkPreviewSchema.safeParse(body);
        if (!parsed.success) throw new Error(LOOKUP_FAILED);
        if (!controller.signal.aborted) {
          setWorkspaceId(parsed.data.selectedWorkspaceId);
          setLookup({ kind: 'ready', preview: parsed.data });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLookup({ kind: 'failed', message: toUserMessage(error, LOOKUP_FAILED) });
      });
    return () => controller.abort();
  }, [isLoaded, isSignedIn, token]);

  const preview = lookup.kind === 'ready' ? lookup.preview : null;
  const workspace =
    preview?.workspaces.find((candidate) => candidate.id === workspaceId) ??
    preview?.workspaces[0] ??
    null;

  const connectBlocked = connecting || !preview || !workspace?.planAllowed;

  async function connect() {
    if (!preview || !workspace?.planAllowed) return;
    setConnecting(true);
    setMessage(null);
    try {
      const csrfResponse = await fetch('/api/csrf', { method: 'GET', credentials: 'include' });
      const csrf = (await csrfResponse.json().catch(() => null)) as { token?: string } | null;
      if (!csrfResponse.ok || !csrf?.token) throw new Error(CONNECT_FAILED);
      const response = await fetch(MANAGED_CLOUD_SLACK_LINK_PATH, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf.token },
        body: JSON.stringify({ token, organizationId: workspace.id }),
      });
      const body = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) throw new Error(apiErrorMessage(body, CONNECT_FAILED));
      const signIn = ManagedCloudSlackLinkSignInSchema.safeParse(body);
      if (!signIn.success) throw new Error(CONNECT_FAILED);
      window.location.assign(signIn.data.authorizeUrl);
    } catch (error) {
      setMessage(toUserMessage(error, CONNECT_FAILED));
      setConnecting(false);
    }
  }

  const card = (state: LinkState, children: ReactNode, busy?: boolean) => (
    <LinkedCard
      from={SLACK_END}
      to={AGI_END}
      state={state}
      labelledBy="slack-link-title"
      busy={busy}
    >
      {children}
    </LinkedCard>
  );

  if (result === 'linked') {
    return card(
      'joined',
      <>
        <h1 id="slack-link-title" className="sr-only">
          Slack account connected
        </h1>
        <Settled
          title="Your Slack account is connected"
          description="Go back to Slack and send AGI a message. It answers in the thread, as the app."
        >
          <button
            type="button"
            className="s-btn"
            data-kind="line"
            onClick={() => router.push(SETTINGS_PATH)}
          >
            Manage in Settings
            <Arrow />
          </button>
        </Settled>
      </>,
    );
  }

  if (result && !token) {
    return card(
      'apart',
      <>
        <h1 className="s-h2" id="slack-link-title">
          Slack was not connected
        </h1>
        <p role="alert" className="s-copy">
          {RESULT_MESSAGE[result]}
        </p>
        <Link href={SETTINGS_PATH} className="s-btn" data-kind="line">
          Open Slack settings
        </Link>
      </>,
    );
  }

  return card(
    token ? 'waiting' : 'apart',
    <>
      <h1 className="s-h2" id="slack-link-title">
        Connect Slack to AGI
      </h1>
      <p className="s-copy">
        AGI answers your Slack messages as the app, on your account: your plan and credits, your
        workspace&apos;s policies, and your approval settings. Anything that needs your approval
        waits for you here on the web or in the desktop app.
      </p>

      {!token ? (
        <p role="alert" className="s-error">
          This link is missing its code. Send AGI a message in Slack to get a new one.
        </p>
      ) : null}

      {token && isLoaded && !isSignedIn ? (
        <div role="alert" className={styles['panel']}>
          <p>
            Sign in to the AGI account Slack should answer as.{' '}
            <Link href={signInHref} className="s-link">
              Sign in
            </Link>{' '}
            or{' '}
            <Link href={signUpHref} className="s-link">
              create an account
            </Link>
            .
          </p>
        </div>
      ) : null}

      {lookup.kind === 'loading' ? (
        <p role="status" className="s-small s-soft">
          Checking the link…
        </p>
      ) : null}

      {lookup.kind === 'failed' ? (
        <p role="alert" className="s-error">
          {lookup.message}
        </p>
      ) : null}

      {preview ? (
        <section aria-labelledby="slack-link-request-title" className={styles['panel']}>
          <span className={styles['kicker']}>Slack account</span>
          <h2 id="slack-link-request-title" className="s-h3">
            {preview.slackUserName
              ? `${preview.slackUserName} in ${preview.teamName}`
              : `A Slack account in ${preview.teamName}`}
          </h2>
          <p>Answers as {accountLabel ?? 'your account'}.</p>
          {preview.workspaces.length > 1 ? (
            <div className="s-field">
              <label htmlFor="slack-link-workspace">Workspace answers run in</label>
              <select
                id="slack-link-workspace"
                value={workspace?.id ?? ''}
                onChange={(event) => setWorkspaceId(event.target.value || null)}
                className="s-input"
              >
                {preview.workspaces.map((candidate) => (
                  <option key={candidate.id ?? 'personal'} value={candidate.id ?? ''}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </div>
          ) : preview.workspaces.length === 0 ? (
            <p role="alert" className="s-error">
              This account has no workspace that can answer in Slack.
            </p>
          ) : (
            <p>Answers run in your {workspace?.name ?? 'Personal'} workspace.</p>
          )}
        </section>
      ) : null}

      {preview && workspace && !workspace.planAllowed ? (
        <p role="alert" className="s-error">
          AGI in Slack is available on {preview.requiredPlans} plans.{' '}
          <Link href="/pricing" className="s-link">
            See plans
          </Link>
        </p>
      ) : null}

      {preview ? (
        <p id="slack-link-connect-hint" className="s-small">
          Messages from this Slack account will run as you, using your plan and memory. Slack asks
          you to sign in next, so only the Slack account that asked for this link can connect it.
        </p>
      ) : null}

      {message ? (
        <p role="alert" className="s-error">
          {message}
        </p>
      ) : null}

      <div className={styles['pair']}>
        <button
          type="button"
          className="s-btn"
          aria-disabled={connectBlocked}
          aria-describedby={preview ? 'slack-link-connect-hint' : undefined}
          onClick={() => {
            if (!connectBlocked) void connect();
          }}
        >
          {connecting ? 'Opening Slack…' : 'Continue with Slack'}
        </button>
        <Link href="/" className="s-btn" data-kind="line">
          Cancel
        </Link>
      </div>
    </>,
    lookup.kind === 'loading' || connecting,
  );
}

export default function SlackLinkPage() {
  return (
    <EntryPage>
      <Suspense fallback={null}>
        <SlackLinkForm />
      </Suspense>
    </EntryPage>
  );
}
