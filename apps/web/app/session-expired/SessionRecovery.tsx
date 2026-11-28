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

function claimRecoveryAttempt(path: string, now: number): Claim {
  try {
    const recent = readAttempts(window.sessionStorage.getItem(SESSION_RECOVERY_STORAGE_KEY)).filter(
      (attempt) => now - attempt.at < SESSION_RECOVERY_BUDGET_WINDOW_MS,
    );
    if (recent.length >= SESSION_RECOVERY_BUDGET) return { kind: 'exhausted' };
    const latest = recent.reduce((at, attempt) => Math.max(at, attempt.at), 0);
    if (recent.length > 0 && now - latest < SESSION_RECOVERY_WINDOW_MS) {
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

async function sessionIsGone(): Promise<boolean> {
  const clerk = (window as unknown as { Clerk?: ClerkSessionHandle }).Clerk;
  if (!clerk) return false;
  try {
    if (!clerk.session) return true;
    return (await clerk.session.getToken({ skipCache: true })) === null;
  } catch {
    return false;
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
      if (await sessionIsGone()) {
        if (!cancelled) setExpired(true);
        return;
      }
      if (cancelled) return;
      const claim = claimRecoveryAttempt(returnPath, Date.now());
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
