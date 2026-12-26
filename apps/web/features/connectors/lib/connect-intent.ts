'use client';

import {
  CONNECTOR_CONNECT_INTENT_PARAM,
  CONNECTOR_CONNECT_INTENT_TTL_MS,
  CONNECTOR_OAUTH_RESULT_CONNECTOR_PARAM,
  CONNECTOR_OAUTH_RESULT_PREVIOUS_ACCOUNT_PARAM,
  CONNECTOR_OAUTH_RESULT_REASON_PARAM,
  CONNECTOR_OAUTH_RESULT_STATUS_PARAM,
  isConnectorConnectIntentNonce,
} from '@agiworkforce/cloud-contracts';
import { getHostBridge } from '@agiworkforce/local-runtime-contract';

/**
 * The one continuation a Connect card may start. Pressing Connect on a card
 * mints an intent for that account, that message and that connector. In a
 * browser tab it lives in sessionStorage, which survives the full-page sign-in
 * round trip and belongs to that tab alone; in the desktop window, which never
 * leaves the page, it lives in memory. It lasts ten minutes, the life of the
 * authorization it rides on, and there is only ever one: a newer press, or a
 * connection started anywhere else for the same connector, replaces it. A
 * sign-out or a different account clears it.
 */

export interface ConnectIntentTarget {
  conversationId: string;
  messageId: string;
}

export interface ConnectIntent extends ConnectIntentTarget {
  userId: string;
  nonce: string;
  connectorId: string;
  createdAt: number;
}

/** What a sign-in return said about an intent, read once from the address. */
export interface ConnectIntentReturn {
  nonce: string;
  connectorId: string;
  status: string;
}

const STORAGE_KEY = 'agi.connector-connect-intent';

/** The sign-in result parameters, removed from the address on landing. */
export const CONNECT_LANDING_PARAMS = [
  CONNECTOR_OAUTH_RESULT_CONNECTOR_PARAM,
  CONNECTOR_OAUTH_RESULT_STATUS_PARAM,
  CONNECTOR_OAUTH_RESULT_REASON_PARAM,
  CONNECTOR_OAUTH_RESULT_PREVIOUS_ACCOUNT_PARAM,
  CONNECTOR_CONNECT_INTENT_PARAM,
] as const;

let memoryIntent: ConnectIntent | null = null;
let account: string | null = null;

/** The desktop window keeps its intent in memory; a browser tab uses sessionStorage. */
export function connectIntentInMemory(): boolean {
  return getHostBridge()?.shell === 'electron';
}

function storage(): Storage | null {
  if (connectIntentInMemory() || typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isIntent(value: unknown): value is ConnectIntent {
  if (!value || typeof value !== 'object') return false;
  const intent = value as Record<string, unknown>;
  return (
    isConnectorConnectIntentNonce(intent['nonce']) &&
    typeof intent['userId'] === 'string' &&
    typeof intent['connectorId'] === 'string' &&
    typeof intent['conversationId'] === 'string' &&
    typeof intent['messageId'] === 'string' &&
    typeof intent['createdAt'] === 'number'
  );
}

function read(): ConnectIntent | null {
  const store = storage();
  if (!store) return memoryIntent;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isIntent(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function write(intent: ConnectIntent | null): void {
  const store = storage();
  if (!store) {
    memoryIntent = intent;
    return;
  }
  try {
    if (intent) store.setItem(STORAGE_KEY, JSON.stringify(intent));
    else store.removeItem(STORAGE_KEY);
  } catch {
    // Without storage there is no continuation, which is the safe side.
  }
}

function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The signed-in account, set by the hooks that read it. An intent is stamped
 * with it and survives only while it stays the same account.
 */
export function setConnectIntentAccount(userId: string | null): void {
  account = userId;
  clearConnectIntentUnlessOwnedBy(userId);
}

export function connectIntentAccount(): string | null {
  return account;
}

/** Null without a known signed-in account: no continuation is started then. */
export function beginConnectIntent(
  connectorId: string,
  target: ConnectIntentTarget,
  now: number = Date.now(),
): ConnectIntent | null {
  if (!account) return null;
  const intent: ConnectIntent = {
    ...target,
    userId: account,
    connectorId,
    nonce: newNonce(),
    createdAt: now,
  };
  write(intent);
  return intent;
}

/** The live intent, or null; an expired one is cleared on read. */
export function peekConnectIntent(now: number = Date.now()): ConnectIntent | null {
  const intent = read();
  if (!intent) return null;
  if (now - intent.createdAt > CONNECTOR_CONNECT_INTENT_TTL_MS || now < intent.createdAt) {
    write(null);
    return null;
  }
  return intent;
}

/** Removes and returns the intent only when it is the one with this nonce. */
export function takeConnectIntent(nonce: string, now: number = Date.now()): ConnectIntent | null {
  const intent = peekConnectIntent(now);
  if (!intent || intent.nonce !== nonce) return null;
  write(null);
  return intent;
}

export function clearConnectIntent(): void {
  write(null);
}

/** A sign-out, or an account other than the one that pressed Connect, clears it. */
export function clearConnectIntentUnlessOwnedBy(userId: string | null): void {
  const intent = read();
  if (intent && intent.userId !== userId) write(null);
}

/** A connection started anywhere but the card replaces the card's intent for that connector. */
export function supersedeConnectIntent(connectorId: string): void {
  if (read()?.connectorId === connectorId) write(null);
}

/** The return path with the intent's nonce added, for the sign-in to come back to. */
export function withConnectIntentParam(returnPath: string, nonce: string): string {
  const url = new URL(returnPath, 'https://return-path.invalid');
  url.searchParams.set(CONNECTOR_CONNECT_INTENT_PARAM, nonce);
  return `${url.pathname}${url.search}${url.hash}`;
}

let pendingReturn: ConnectIntentReturn | null = null;
let landingOutcome: URLSearchParams | null = null;
const seenReturnNonces = new Set<string>();
const listeners = new Set<(value: ConnectIntentReturn) => void>();

/** Notes a sign-in return that carries an intent nonce, once per nonce. */
export function captureConnectIntentReturn(params: URLSearchParams): void {
  const nonce = params.get(CONNECTOR_CONNECT_INTENT_PARAM);
  if (!isConnectorConnectIntentNonce(nonce) || seenReturnNonces.has(nonce)) return;
  seenReturnNonces.add(nonce);
  const value: ConnectIntentReturn = {
    nonce,
    connectorId: params.get(CONNECTOR_OAUTH_RESULT_CONNECTOR_PARAM) ?? '',
    status: params.get(CONNECTOR_OAUTH_RESULT_STATUS_PARAM) ?? '',
  };
  pendingReturn = value;
  for (const listener of listeners) listener(value);
}

export function consumeConnectIntentReturn(): ConnectIntentReturn | null {
  const value = pendingReturn;
  pendingReturn = null;
  return value;
}

export function subscribeConnectIntentReturn(
  listener: (value: ConnectIntentReturn) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Reads the sign-in result and the intent nonce off the address and removes
 * them, before any component renders or any effect runs: the page loads this
 * module before it hydrates. The connectors hook announces the outcome from
 * what is kept here; the continuation watcher takes the nonce.
 */
export function readConnectLandingParams(): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  // `status` alone belongs to other flows (checkout, for one); a sign-in
  // return always names its connector or carries a nonce.
  if (
    !params.has(CONNECTOR_OAUTH_RESULT_CONNECTOR_PARAM) &&
    !params.has(CONNECTOR_CONNECT_INTENT_PARAM)
  ) {
    return;
  }
  const kept = new URLSearchParams();
  for (const key of CONNECT_LANDING_PARAMS) {
    const value = params.get(key);
    if (value !== null) kept.set(key, value);
    params.delete(key);
  }
  const query = params.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
  );
  landingOutcome = kept;
  captureConnectIntentReturn(kept);
}

/** The sign-in result this page landed with, handed out once. */
export function consumeConnectLandingOutcome(): URLSearchParams | null {
  const value = landingOutcome;
  landingOutcome = null;
  return value;
}

export function resetConnectIntentForTests(): void {
  memoryIntent = null;
  account = null;
  pendingReturn = null;
  landingOutcome = null;
  seenReturnNonces.clear();
  listeners.clear();
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to reset.
  }
}

readConnectLandingParams();
