'use client';

import { useEffect, useState } from 'react';
import { Spinner } from '@agiworkforce/ui';

import { SessionExpiredActions } from './SessionExpiredActions';

export const SESSION_RECOVERY_STORAGE_KEY = 'agi.session-recovery-attempt';
export const SESSION_RECOVERY_WINDOW_MS = 30_000;
export const SESSION_RECOVERY_BUDGET_WINDOW_MS = 10 * 60_000;
export const SESSION_RECOVERY_BUDGET = 2;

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
  session?: { getToken: (options?: { skipCache?: boolean }) => Promise<string | null> } | null;
}

type SessionStatus = 'valid' | 'gone' | 'unknown';

// 'valid' needs the identity client loaded, a signed-in session and a refresh
// that returned a token; no client, or a refresh that threw, proves nothing.
async function readSessionStatus(): Promise<SessionStatus> {
  const clerk = (window as unknown as { Clerk?: ClerkSessionHandle }).Clerk;
  if (!clerk) return 'unknown';
  try {
    if (!clerk.session) return 'gone';
    return (await clerk.session.getToken({ skipCache: true })) === null ? 'gone' : 'valid';
  } catch {
    return 'unknown';
  }
}

function SessionExpiredMessage({ returnPath }: { returnPath: string | null }) {
  return (
    <>
      <h1 className="agi-ds-h1">Your session expired.</h1>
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

    const attempt = async (): Promise<void> => {
      if (cancelled) return;
      const status = await readSessionStatus();
      if (status === 'gone') {
        if (!cancelled) setExpired(true);
        return;
      }
      // A cancelled run, such as the first of a double effect, claims nothing.
      if (cancelled) return;
      const claim = claimRecoveryAttempt(returnPath, Date.now(), status === 'valid');
      if (claim.kind === 'claimed') window.location.replace(returnPath);
      else if (claim.kind === 'wait') timer = setTimeout(() => void attempt(), claim.ms);
      else setExpired(true);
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
