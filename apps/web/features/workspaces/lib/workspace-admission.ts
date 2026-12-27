'use client';

import {
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
  type ManagedCloudAccountWorkspaces,
} from '@agiworkforce/cloud-contracts';
import type { SessionAuthority } from '@/lib/identity/request-authority';
import { readAgainDelayMs } from './read-again';

export interface WorkspaceOwner {
  readonly session: SessionAuthority;
  readonly incarnation: number;
  epoch: number;
  scopeKey: string | null;
  phase: 'resolving' | 'admitted' | 'switching' | 'uncertain' | 'unavailable';
  /** Reads that failed since the last one that answered. */
  failedReads: number;
}

let owner: WorkspaceOwner | null = null;
let incarnation = 0;
let revision = 0;
let switching = false;
let readAgain: ReturnType<typeof setTimeout> | null = null;
const accountBarriers = new Map<string, 'switching' | 'uncertain'>();
const listeners = new Set<() => void>();

function publish(): void {
  revision += 1;
  for (const listener of listeners) listener();
}

function stopReadingAgain(): void {
  if (readAgain) clearTimeout(readAgain);
  readAgain = null;
  if (typeof window !== 'undefined') window.removeEventListener('online', retryOnReconnect);
}

export const subscribeWorkspaceAdmission = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const workspaceAdmissionRevision = () => revision;

export function observeWorkspaceOwner(session: SessionAuthority | null): WorkspaceOwner | null {
  if (
    owner &&
    session &&
    owner.session.isCurrent() &&
    session.isCurrent() &&
    owner.session.userId === session.userId &&
    owner.session.sessionId === session.sessionId
  ) {
    return owner;
  }
  if (!owner && !session) return null;
  if (owner) owner.epoch += 1;
  stopReadingAgain();
  owner = session?.isCurrent()
    ? {
        session,
        incarnation: ++incarnation,
        epoch: 0,
        scopeKey: null,
        phase: accountBarriers.get(session.userId) ?? 'resolving',
        failedReads: 0,
      }
    : null;
  queueMicrotask(publish);
  return owner;
}

export function workspaceScopeKey(
  data: Pick<ManagedCloudAccountWorkspaces, 'scope' | 'activeWorkspaceId' | 'activeOrganizationId'>,
): string {
  return JSON.stringify([data.scope, data.activeWorkspaceId, data.activeOrganizationId]);
}

/**
 * The workspace this page was built for, as the server names it, or undefined
 * before it is known. It stays the one the page shows after another tab or device has
 * switched, which is what lets a write say where the person thinks they are.
 */
export function shownWorkspace(): string | undefined {
  if (!owner?.scopeKey || !owner.session.isCurrent()) return undefined;
  const [, , organizationId] = JSON.parse(owner.scopeKey) as [string, string, string | null];
  return organizationId ?? MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE;
}

export function workspaceOwnerIsCurrent(candidate: WorkspaceOwner, epoch: number): boolean {
  return owner === candidate && candidate.epoch === epoch && candidate.session.isCurrent();
}

export function workspaceQueryKey(candidate: WorkspaceOwner) {
  return [
    'workspaces',
    candidate.session.userId,
    candidate.session.sessionId,
    candidate.incarnation,
    candidate.epoch,
  ] as const;
}

export function admitWorkspace(candidate: WorkspaceOwner, epoch: number, scopeKey: string): void {
  if (
    !workspaceOwnerIsCurrent(candidate, epoch) ||
    (candidate.phase !== 'resolving' && candidate.phase !== 'admitted')
  )
    return;
  candidate.failedReads = 0;
  if (candidate.scopeKey !== null && candidate.scopeKey !== scopeKey) {
    candidate.epoch += 1;
    candidate.phase = 'uncertain';
    accountBarriers.set(candidate.session.userId, 'uncertain');
    publish();
    return;
  }
  if (candidate.phase === 'admitted') return;
  candidate.scopeKey = scopeKey;
  candidate.phase = 'admitted';
  publish();
}

export function failWorkspaceRead(candidate: WorkspaceOwner, epoch: number, error?: unknown): void {
  if (
    !workspaceOwnerIsCurrent(candidate, epoch) ||
    (candidate.phase !== 'resolving' && candidate.phase !== 'admitted')
  )
    return;
  candidate.epoch += 1;
  candidate.phase = 'unavailable';
  candidate.failedReads += 1;
  stopReadingAgain();
  const delay = readAgainDelayMs(error, candidate.failedReads);
  if (delay !== null) readAgain = setTimeout(() => retryWorkspaceRead(candidate), delay);
  window.addEventListener('online', retryOnReconnect, { once: true });
  publish();
}

function retryOnReconnect(): void {
  if (owner) retryWorkspaceRead(owner);
}

export function retryWorkspaceRead(candidate: WorkspaceOwner): void {
  if (!workspaceOwnerIsCurrent(candidate, candidate.epoch) || candidate.phase !== 'unavailable')
    return;
  stopReadingAgain();
  candidate.phase = 'resolving';
  publish();
}

export function beginWorkspaceSwitch(candidate: WorkspaceOwner, expectedEpoch: number): number {
  if (
    switching ||
    candidate.phase !== 'admitted' ||
    !workspaceOwnerIsCurrent(candidate, expectedEpoch)
  ) {
    throw new Error('Workspaces are still resolving. Reload the page if a switch was interrupted.');
  }
  switching = true;
  accountBarriers.set(candidate.session.userId, 'switching');
  candidate.epoch += 1;
  candidate.phase = 'switching';
  publish();
  return candidate.epoch;
}

export function finishWorkspaceSwitch(
  candidate: WorkspaceOwner,
  epoch: number,
  uncertain: boolean,
): void {
  switching = false;
  if (uncertain) accountBarriers.set(candidate.session.userId, 'uncertain');
  else accountBarriers.delete(candidate.session.userId);
  if (!workspaceOwnerIsCurrent(candidate, epoch)) {
    if (owner?.session.userId === candidate.session.userId) {
      owner.epoch += 1;
      owner.phase = uncertain ? 'uncertain' : 'resolving';
    }
    publish();
    return;
  }
  candidate.phase = uncertain ? 'uncertain' : 'resolving';
  publish();
}
