'use client';

import { useSyncExternalStore } from 'react';
import type { SupportCaseCategory } from '@agiworkforce/cloud-contracts/support';
import {
  clerkSessionEnded,
  clerkSessionId,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';
import { pageNeedsAccount } from '@shared/lib/page-needs-account';
import {
  heldSessionIsOver,
  onSessionOver,
  personIsLoggingOut,
  SESSION_OVER_LASTS_MS,
} from '@shared/stores/session-over';
import { currentAsker, isOf, type Asker } from './browser-account';
import { draftsOf, forgetWhatWasWritten, keepDraftsOf } from './written-here';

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

interface Holder extends Asker {
  session: string | null;
}

const NOBODY: Holder = { account: null, signIn: null, session: null };

/** Who had the browser when the messenger last looked: what it holds is theirs. */
let holder: Holder = NOBODY;
/** Whose session ended here. For a while another tab can still write its cookies back. */
let ended: (Holder & { at: number }) | null = null;
let stopWatching: (() => void) | null = null;

function isEnded(now: Holder): boolean {
  if (!ended || Date.now() - ended.at >= SESSION_OVER_LASTS_MS) return false;
  return now.session !== null && ended.session !== null
    ? now.session === ended.session
    : now.signIn === null || now.signIn === ended.signIn;
}

function currentHolder(): Holder {
  if (clerkSessionEnded() || heldSessionIsOver()) return NOBODY;
  const now = { ...currentAsker(), session: clerkSessionId() };
  return isEnded(now) ? NOBODY : now;
}

function isView(value: unknown): value is MessengerView {
  if (typeof value !== 'object' || value === null) return false;
  const view = value as { kind?: unknown; conversationId?: unknown };
  if (view.kind === 'home' || view.kind === 'conversations') return true;
  if (view.kind === 'conversation') {
    return view.conversationId === null || typeof view.conversationId === 'string';
  }
  return false;
}

function storedOf(now: Asker): { open?: unknown; view?: unknown } | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { open?: unknown; view?: unknown; by?: Asker };
    return parsed.by && isOf(parsed.by, now) ? parsed : null;
  } catch {
    return null;
  }
}

function readStored(): MessengerState {
  const stored = storedOf(holder);
  if (!stored) return INITIAL;
  return {
    open: stored.open === true,
    view: isView(stored.view) ? stored.view : HOME,
    request: null,
    sessionEnd: null,
  };
}

function persist(next: MessengerState): void {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        open: next.open,
        view: next.view,
        by: { account: holder.account, signIn: holder.signIn },
      }),
    );
  } catch {
    // Storage can be full or blocked; the messenger still works for this page.
  }
}

function ensureHydrated(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  holder = currentHolder();
  state = readStored();
  keepDraftsOf(holder);
}

function setState(next: MessengerState): void {
  state = next;
  if (typeof window !== 'undefined') persist(next);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  ensureHydrated();
  watchSession();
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

/** `inEpoch` is for an answer that can arrive after the account it was asked for has left. */
export function showMessengerView(view: MessengerView, inEpoch = accountEpoch): void {
  ensureHydrated();
  if (inEpoch !== accountEpoch) return;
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
  if (!showsAccount || currentHolder() !== NOBODY || pageNeedsAccount()) return INITIAL;
  const sessionEnd = personIsLoggingOut() ? 'logged-out' : 'ended';
  return { open, view, request: null, sessionEnd };
}

/** A widget keyed on the epoch starts again, with nothing of what the person who left had in it. */
function startAgainWith(next: MessengerState): void {
  for (const note of beforeAccountForgotten) {
    try {
      note();
    } catch {
      // Where focus goes is a courtesy; forgetting the account must still happen.
    }
  }
  accountEpoch += 1;
  state = next;
  forgetWhatWasWritten();
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the state in memory is already forgotten.
  }
  for (const listener of listeners) listener();
}

/**
 * Forgets the account at once when its session ends or another one is signed in. The clean-up of the
 * whole page comes later, or never on a page that does not load it.
 */
function lookAtSession(): void {
  const before = holder;
  const now = currentHolder();
  const isSame = isOf(before, now);
  // Nobody can say yet who that is.
  if (!isSame && now.account === undefined) return;
  // A token that cannot be read says less than what is known of the same sign-in.
  holder = now.account === undefined && before.account !== null ? before : now;

  if (!isSame) {
    if (now === NOBODY) ended = { ...before, at: Date.now() };
    startAgainWith(now === NOBODY ? afterSessionEnd() : { ...state, request: null });
    return;
  }
  keepDraftsOf(holder);
  if (holder.account !== before.account) persist(state);
  if (!state.sessionEnd) return;
  if (now !== NOBODY) setState({ ...state, sessionEnd: null });
  else if (state.sessionEnd === 'ended' && personIsLoggingOut())
    setState({ ...state, sessionEnd: 'logged-out' });
}

function watchSession(): void {
  if (stopWatching) return;
  const stops = [subscribeToClerkSessionChange(lookAtSession), onSessionOver(lookAtSession)];
  stopWatching = () => stops.forEach((stop) => stop());
  lookAtSession();
}

/** Whether all that the messenger holds is of whoever has the browser `now`. */
function isHeldBy(now: Holder): boolean {
  return holder.account === null ? now.account === null : isOf(holder, now);
}

/**
 * Forgets the conversation the messenger showed, and closes it unless it has to say that the session
 * is over. The account cleanup calls this for the account that left, which can be long after the
 * messenger saw the change itself: what is here by then the present holder of the browser wrote.
 */
export function forgetSupportMessengerAccount(): void {
  ensureHydrated();
  const before = holder;
  const now = currentHolder();
  if (isHeldBy(now)) return;
  holder = now;
  if (now === NOBODY) ended = { ...before, at: Date.now() };
  startAgainWith(afterSessionEnd());
}

/** What the account cleanup leaves in the tab's storage: the messenger's entries of the present holder. */
export function supportEntriesOfHolder(): string[] {
  if (typeof window === 'undefined') return [];
  ensureHydrated();
  const now = currentHolder();
  if (!isHeldBy(now)) return [];
  return storedOf(now) ? [STORAGE_KEY, ...draftsOf(now)] : draftsOf(now);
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
  stopWatching?.();
  stopWatching = null;
  holder = NOBODY;
  ended = null;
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
