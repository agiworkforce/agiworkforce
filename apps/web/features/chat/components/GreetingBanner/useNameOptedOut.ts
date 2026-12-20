'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  PREFERENCE_NAMESPACE_SAVED_EVENT,
  fetchStoredPreferenceNamespace,
  type PreferenceNamespaceSavedDetail,
} from '@/app/settings/_lib/preferences-client';

const IDENTITY_NAMESPACE = 'general';

/** How long the greeting waits on the stored preference before it settles without the name. */
export const NAME_PREFERENCE_READ_DEADLINE_MS = 1500;

function clearsPreferredName(value: unknown): boolean {
  const preferredName = (value as { preferredName?: unknown } | null)?.preferredName;
  return typeof preferredName === 'string' && preferredName.trim() === '';
}

// Keyed by account, so a New chat remount greets at once and a second account
// signed in on the same tab never inherits the first one's answer.
const settledByAccount = new Map<string, boolean>();
const mountedAccounts = new Map<string, number>();
const listeners = new Set<() => void>();
let saveRevision = 0;
let savedListenerInstalled = false;
// Set by a save no mounted greeting could record, cleared by the next read: the
// name the account returned before the save may be the one just switched off.
let accountNameOutdated = false;

function notify(): void {
  for (const listener of listeners) listener();
}

function publish(accountId: string, optedOut: boolean): void {
  const wasOutdated = accountNameOutdated;
  accountNameOutdated = false;
  if (settledByAccount.get(accountId) === optedOut && !wasOutdated) return;
  settledByAccount.set(accountId, optedOut);
  notify();
}

// A save in this tab belongs to the signed-in account, the one a mounted
// greeting shows. With none mounted the owner is unknown, so every cached
// answer is dropped and the next greeting reads the saved value.
function handlePreferenceSaved(event: Event): void {
  const detail = (event as CustomEvent<PreferenceNamespaceSavedDetail>).detail;
  if (detail?.namespace !== IDENTITY_NAMESPACE) return;
  const saved = detail.value;
  if (!saved || typeof saved !== 'object' || !('preferredName' in saved)) return;
  const optedOut = clearsPreferredName(saved);
  settledByAccount.clear();
  for (const accountId of mountedAccounts.keys()) settledByAccount.set(accountId, optedOut);
  accountNameOutdated = mountedAccounts.size === 0;
  saveRevision += 1;
  notify();
}

function installSavedListener(): void {
  if (savedListenerInstalled) return;
  savedListenerInstalled = true;
  window.addEventListener(PREFERENCE_NAMESPACE_SAVED_EVENT, handlePreferenceSaved);
}

function trackMounted(accountId: string): () => void {
  mountedAccounts.set(accountId, (mountedAccounts.get(accountId) ?? 0) + 1);
  return () => {
    const remaining = (mountedAccounts.get(accountId) ?? 1) - 1;
    if (remaining > 0) mountedAccounts.set(accountId, remaining);
    else mountedAccounts.delete(accountId);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readServerAnswer(): boolean | null {
  return null;
}

function readServerRevision(): number {
  return 0;
}

function readRevision(): number {
  return saveRevision;
}

export interface NameOptOut {
  /** The stored or just-saved answer for the account; null while none is known. */
  optedOut: boolean | null;
  /**
   * True when the read failed or outlasted its deadline before any answer was
   * known. It holds for the rest of the mount, so a late answer never changes a
   * headline already shown; a save in this tab ends it.
   */
  unavailable: boolean;
  /**
   * False after a save in this tab that no read has followed yet: the preferred
   * name the account returned earlier may be the one that save switched off.
   */
  accountNameCurrent: boolean;
}

/** Whether the account switched off being greeted by name, as far as it is known. */
export function useNameOptedOut(accountId: string | null | undefined): NameOptOut {
  const optedOut = useSyncExternalStore(
    subscribe,
    () => (accountId ? (settledByAccount.get(accountId) ?? null) : null),
    readServerAnswer,
  );
  const revision = useSyncExternalStore(subscribe, readRevision, readServerRevision);
  const [unavailableFor, setUnavailableFor] = useState<{
    accountId: string;
    revision: number;
  } | null>(null);

  useEffect(() => {
    if (!accountId) return;
    installSavedListener();
    const untrack = trackMounted(accountId);
    let cancelled = false;
    const settleUnavailable = () => {
      if (cancelled || settledByAccount.has(accountId)) return;
      setUnavailableFor({ accountId, revision: saveRevision });
    };
    const deadline = setTimeout(settleUnavailable, NAME_PREFERENCE_READ_DEADLINE_MS);
    fetchStoredPreferenceNamespace(IDENTITY_NAMESPACE)
      .then((stored) => {
        if (!cancelled) publish(accountId, clearsPreferredName(stored));
      })
      .catch(settleUnavailable)
      .finally(() => clearTimeout(deadline));
    return () => {
      cancelled = true;
      clearTimeout(deadline);
      untrack();
    };
  }, [accountId]);

  const unavailable =
    unavailableFor !== null &&
    unavailableFor.accountId === accountId &&
    unavailableFor.revision === revision;
  return {
    optedOut: unavailable ? null : optedOut,
    unavailable,
    accountNameCurrent: !accountNameOutdated,
  };
}
