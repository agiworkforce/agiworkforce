'use client';

import { useEffect, useState } from 'react';
import { Spinner } from '@agiworkforce/ui';
import { clerkSessionEnded } from '@/lib/clerk-session';
import { keptUnsentWorkSentence } from '@shared/lib/kept-unsent-work-sentence';
import { keepUnsentWork, recordedAccountId } from '@shared/stores/kept-unsent-work';

import { SessionExpiredActions } from './SessionExpiredActions';

export const SESSION_RECOVERY_STORAGE_KEY = 'agi.session-recovery-attempt';
export const SESSION_RECOVERY_WINDOW_MS = 30_000;
export const SESSION_RECOVERY_BUDGET_WINDOW_MS = 10 * 60_000;
export const SESSION_RECOVERY_BUDGET = 2;
export const CLERK_LOAD_TIMEOUT_MS = 10_000;
const CLERK_POLL_MS = 100;

interface RecoveryAttempt {
  path: string;
  at: number;
}

function readAttempts(raw: string | null): RecoveryAttempt[] {
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (entry): entry is RecoveryAttempt =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as RecoveryAttempt).path === 'string' &&
      Number.isFinite((entry as RecoveryAttempt).at),
  );
}

type Claim = { kind: 'claimed' } | { kind: 'wait'; ms: number } | { kind: 'exhausted' };

// A session that just proved itself valid has nothing to wait for, so the short
// window is skipped; the budget still stops a route that keeps bouncing it.
function claimRecoveryAttempt(path: string, now: number, skipWindow: boolean): Claim {
  try {
    const recent = readAttempts(window.sessionStorage.getItem(SESSION_RECOVERY_STORAGE_KEY)).filter(
      (attempt) => now - attempt.at < SESSION_RECOVERY_BUDGET_WINDOW_MS,
    );
    if (recent.length >= SESSION_RECOVERY_BUDGET) return { kind: 'exhausted' };
    const latest = recent.reduce((at, attempt) => Math.max(at, attempt.at), 0);
    if (!skipWindow && recent.length > 0 && now - latest < SESSION_RECOVERY_WINDOW_MS) {
      return { kind: 'wait', ms: SESSION_RECOVERY_WINDOW_MS - (now - latest) };
    }
    window.sessionStorage.setItem(
      SESSION_RECOVERY_STORAGE_KEY,
      JSON.stringify([...recent, { path, at: now }]),
    );
    return { kind: 'claimed' };
  } catch {
    return { kind: 'exhausted' };
  }
}

interface ClerkSessionHandle {
  loaded?: boolean;
  session?: { getToken: (options?: { skipCache?: boolean }) => Promise<string | null> } | null;
}

type SessionStatus = 'valid' | 'gone' | 'unknown';

function currentClerk(): ClerkSessionHandle | undefined {
  return (window as unknown as { Clerk?: ClerkSessionHandle }).Clerk;
}

// The identity client loads in a tab that has the user's attention first: a tab opened in the
// background or an unfocused window leaves it unloaded, which says nothing about the session.
// Time spent there does not count against the wait.
function documentHasAttention(): boolean {
  return document.visibilityState !== 'hidden' && document.hasFocus();
}

function waitUntil(
  ready: () => boolean,
  isCancelled: () => boolean,
  needsAttention: boolean,
): Promise<boolean> {
  return new Promise((resolve) => {
    let attentive = 0;
    const tick = (): void => {
      if (ready()) return resolve(true);
      if (isCancelled()) return resolve(false);
      if (!needsAttention || documentHasAttention()) attentive += CLERK_POLL_MS;
      if (attentive >= CLERK_LOAD_TIMEOUT_MS) return resolve(false);
      setTimeout(tick, CLERK_POLL_MS);
    };
    tick();
  });
}

const clerkIsLoaded = (): boolean => {
  const clerk = currentClerk();
  return clerk !== undefined && clerk.loaded !== false;
};

// 'valid' needs the identity client loaded, a signed-in session and a refresh
// that returned a token; no client, or a refresh that threw, proves nothing.
// A client that has not finished loading has no session yet, so 'gone' waits for it.
async function readSessionStatus(isCancelled: () => boolean): Promise<SessionStatus> {
  if (currentClerk() === undefined) return 'unknown';
  if (!(await waitUntil(clerkIsLoaded, isCancelled, true))) return 'unknown';
  const clerk = currentClerk();
  if (!clerk) return 'unknown';
  try {
    if (!clerk.session) return 'gone';
    return (await clerk.session.getToken({ skipCache: true })) === null ? 'gone' : 'valid';
  } catch {
    return 'unknown';
  }
}

// This page has no account store, so it is the one to notice that the session is over.
function keepUnsentWorkOfEndedSession(): void {
  const accountId = clerkSessionEnded() ? recordedAccountId() : null;
  if (accountId !== null) keepUnsentWork(accountId, 'gone');
}

function SessionExpiredMessage({ returnPath }: { returnPath: string | null }) {
  const [kept, setKept] = useState<string | null>(null);
  useEffect(() => {
    keepUnsentWorkOfEndedSession();
    setKept(keptUnsentWorkSentence());
  }, []);
  return (
    <>
      <h1 className="s-h2">Your session expired.</h1>
      {kept ? <p>{kept}</p> : null}
      <SessionExpiredActions returnPath={returnPath} />
    </>
  );
}

// The token cookie goes stale on pages without the identity client, and only a
// full document load lets the proxy refresh it, so one such load is tried first.
export function SessionRecovery({ returnPath }: { returnPath: string | null }) {
  const [expired, setExpired] = useState(returnPath === null);

  useEffect(() => {
    if (returnPath === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const isCancelled = (): boolean => cancelled;
    const attempt = async (waitedForClient = false): Promise<void> => {
      if (cancelled) return;
      const status = await readSessionStatus(isCancelled);
      if (status === 'gone') {
        if (!cancelled) setExpired(true);
        return;
      }
      // A cancelled run, such as the first of a double effect, claims nothing.
      if (cancelled) return;
      const claim = claimRecoveryAttempt(returnPath, Date.now(), status === 'valid');
      if (claim.kind === 'claimed') window.location.replace(returnPath);
      else if (claim.kind === 'wait') {
        // A fresh tab reaches this page before the identity client exists, so the window is
        // only sat out once the client has had the chance to say the session is valid or gone.
        if (status === 'unknown' && currentClerk() === undefined && !waitedForClient) {
          await waitUntil(() => currentClerk() !== undefined, isCancelled, false);
          return attempt(true);
        }
        timer = setTimeout(() => void attempt(), claim.ms);
      } else setExpired(true);
    };
    void attempt();

    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [returnPath]);

  if (expired) return <SessionExpiredMessage returnPath={returnPath} />;

  return (
    <>
      <Spinner size="lg" aria-label="Restoring your session" />
      <noscript>
        <SessionExpiredMessage returnPath={returnPath} />
      </noscript>
    </>
  );
}
