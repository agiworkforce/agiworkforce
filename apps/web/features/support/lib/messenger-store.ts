'use client';

import { useSyncExternalStore } from 'react';
import type { SupportCaseCategory } from '@agiworkforce/cloud-contracts/support';
import { clerkSessionEnded } from '@/lib/clerk-session';
import { pageNeedsAccount } from '@shared/lib/page-needs-account';
import { personIsLoggingOut } from '@shared/stores/session-over';

export type MessengerView =
  | { kind: 'home' }
  | { kind: 'conversations' }
  | { kind: 'conversation'; conversationId: string | null };

export type MessengerSessionEnd = 'logged-out' | 'ended';

export interface MessengerState {
  open: boolean;
  view: MessengerView;
  /** A request for a person to start on, with its topic already chosen. */
  request: { category: SupportCaseCategory } | null;
  /** How the session of the account whose view this was ended. The panel then shows only that. */
  sessionEnd: MessengerSessionEnd | null;
}

export interface OpenMessengerOptions {
  conversationId?: string | null;
  newConversation?: boolean;
  /** Open a new conversation on the request-a-person form with this topic. */
  requestCategory?: SupportCaseCategory;
}

const STORAGE_KEY = 'agi.support.messenger.v1';
const HOME: MessengerView = { kind: 'home' };
const INITIAL: MessengerState = { open: false, view: HOME, request: null, sessionEnd: null };

let state: MessengerState = INITIAL;
/** False on a page that mounts no messenger (the phone app's embedded help). */
let available = true;
let hydrated = false;
let accountEpoch = 0;
const listeners = new Set<() => void>();

function isView(value: unknown): value is MessengerView {
  if (typeof value !== 'object' || value === null) return false;
  const view = value as { kind?: unknown; conversationId?: unknown };
  if (view.kind === 'home' || view.kind === 'conversations') return true;
  if (view.kind === 'conversation') {
    return view.conversationId === null || typeof view.conversationId === 'string';
  }
  return false;
}

function readStored(): MessengerState {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL;
    const parsed = JSON.parse(raw) as { open?: unknown; view?: unknown };
    return {
      open: parsed.open === true,
      view: isView(parsed.view) ? parsed.view : HOME,
      request: null,
      sessionEnd: null,
    };
  } catch {
    return INITIAL;
  }
}

function persist(next: MessengerState): void {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ open: next.open, view: next.view }),
    );
  } catch {
    // Storage can be full or blocked; the messenger still works for this page.
  }
}

function ensureHydrated(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  state = readStored();
}

function setState(next: MessengerState): void {
  state = next;
  if (typeof window !== 'undefined') persist(next);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  ensureHydrated();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): MessengerState {
  ensureHydrated();
  return state;
}

function getServerSnapshot(): MessengerState {
  return INITIAL;
}

export function useMessengerState(): MessengerState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function getMessengerState(): MessengerState {
  return getSnapshot();
}

/**
 * Opens the support messenger in place, from any page. The account menu's Get
 * help calls this, so the app shell needs no floating launcher over its composer.
 */
export function openSupportMessenger(options: OpenMessengerOptions = {}): void {
  ensureHydrated();
  let view = state.view;
  if (options.newConversation || options.requestCategory) {
    view = { kind: 'conversation', conversationId: null };
  } else if (options.conversationId) {
    view = { kind: 'conversation', conversationId: options.conversationId };
  }
  setState({
    open: true,
    view,
    request: options.requestCategory ? { category: options.requestCategory } : null,
    sessionEnd: null,
  });
}

export function closeSupportMessenger(): void {
  ensureHydrated();
  setState(state.sessionEnd ? INITIAL : { ...state, open: false });
}

export function showMessengerView(view: MessengerView): void {
  ensureHydrated();
  setState({ ...state, view, request: null, sessionEnd: null });
}

/** The request intent has been handed to the conversation; forget it. */
export function clearMessengerRequest(): void {
  ensureHydrated();
  if (state.request) setState({ ...state, request: null });
}

export function setMessengerAvailable(next: boolean): void {
  available = next;
}

export function isMessengerAvailable(): boolean {
  return available;
}

const beforeAccountForgotten = new Set<() => void>();

/**
 * Runs `note` just before the account is forgotten, while what the leaving account showed is
 * still in the page. A component keyed on the account is rebuilt by that change; it uses this
 * to note where keyboard focus sat, so the one that replaces it can take focus back.
 */
export function onBeforeMessengerAccountForgotten(note: () => void): () => void {
  beforeAccountForgotten.add(note);
  return () => {
    beforeAccountForgotten.delete(note);
  };
}

/**
 * What stays when the session is over on a page that stays for a visitor, in place of the list or a
 * conversation: that it is over, and the way back. Any other page is about to go itself.
 */
function afterSessionEnd(): MessengerState {
  const { open, view } = state;
  const showsAccount = open && view.kind !== 'home';
  if (!showsAccount || !clerkSessionEnded() || pageNeedsAccount()) return INITIAL;
  const sessionEnd = personIsLoggingOut() ? 'logged-out' : 'ended';
  return { open, view, request: null, sessionEnd };
}

/**
 * Forgets the conversation the messenger showed, and closes it unless it has to say that the session
 * is over. The account cleanup calls this when the signed-in account changes, so the next account
 * starts from the first view. Nothing of it is kept for the next page.
 */
export function forgetSupportMessengerAccount(): void {
  for (const note of beforeAccountForgotten) {
    try {
      note();
    } catch {
      // Where focus goes is a courtesy; forgetting the account must still happen.
    }
  }
  accountEpoch += 1;
  state = afterSessionEnd();
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the state in memory is already forgotten.
  }
  for (const listener of listeners) listener();
}

function getAccountEpoch(): number {
  return accountEpoch;
}

function getServerAccountEpoch(): number {
  return 0;
}

/** Changes each time the account is forgotten; a widget keyed on it starts again. */
export function useMessengerAccountEpoch(): number {
  return useSyncExternalStore(subscribe, getAccountEpoch, getServerAccountEpoch);
}

/** Test seam: forget the module state between cases. */
export function resetMessengerStateForTests(): void {
  hydrated = false;
  available = true;
  accountEpoch = 0;
  state = INITIAL;
  listeners.clear();
  beforeAccountForgotten.clear();
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Not available in this environment.
  }
}
