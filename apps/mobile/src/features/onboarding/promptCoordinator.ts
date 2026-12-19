import { useEffect, useId } from 'react';
import { AppState, Keyboard } from 'react-native';
import { create } from 'zustand';

/**
 * Every prompt the app raises on its own, rather than in answer to a tap,
 * goes through here so that at most one is on screen and none lands on a
 * sheet, the keyboard, a streaming answer or a required question. Required
 * questions (provider consent, Terms review, age, step-up, App Lock) are not
 * queued: they hold the queue while they are open instead.
 *
 * A notice tells people about something that happened to their account or app.
 * A tip explains the screen they just opened. An offer suggests a setting
 * nobody asked for: it never appears in the app session in which an account
 * was set up or signed in, and at most one offer appears per app session.
 */
export type FirstRunPromptKind = 'notice' | 'tip' | 'offer';

export const FIRST_RUN_PROMPTS = {
  'local-data-reset': { kind: 'notice' },
  'terms-notice': { kind: 'notice' },
  'release-update': { kind: 'notice' },
  'library-tip': { kind: 'tip' },
  'code-approval-notice': { kind: 'tip' },
  'voice-hint': { kind: 'tip' },
  'continuity-intro': { kind: 'offer' },
  'app-lock-offer': { kind: 'offer' },
} as const satisfies Record<string, { kind: FirstRunPromptKind }>;

export type FirstRunPromptId = keyof typeof FIRST_RUN_PROMPTS;

const PRIORITY = Object.keys(FIRST_RUN_PROMPTS) as FirstRunPromptId[];

interface PromptQueueState {
  waiting: readonly FirstRunPromptId[];
  active: FirstRunPromptId | null;
  holds: readonly string[];
  offerShownThisSession: boolean;
  accountSetUpThisSession: boolean;
}

const INITIAL_STATE: PromptQueueState = {
  waiting: [],
  active: null,
  holds: [],
  offerShownThisSession: false,
  accountSetUpThisSession: false,
};

const usePromptQueue = create<PromptQueueState>()(() => INITIAL_STATE);

const presenters = new Map<FirstRunPromptId, () => void>();

function mayShow(id: FirstRunPromptId, state: PromptQueueState): boolean {
  if (FIRST_RUN_PROMPTS[id].kind !== 'offer') return true;
  return !state.accountSetUpThisSession && !state.offerShownThisSession;
}

function grantNext(): void {
  for (;;) {
    const state = usePromptQueue.getState();
    if (state.active !== null || state.holds.length > 0) return;
    const next = PRIORITY.find((id) => state.waiting.includes(id) && mayShow(id, state));
    if (!next) return;
    usePromptQueue.setState({
      active: next,
      waiting: state.waiting.filter((id) => id !== next),
      ...(FIRST_RUN_PROMPTS[next].kind === 'offer' ? { offerShownThisSession: true } : {}),
    });
    const present = presenters.get(next);
    if (!present) return;
    presenters.delete(next);
    usePromptQueue.setState({ active: null });
    try {
      present();
    } catch (error) {
      console.warn(`[prompts] ${next} could not be shown`, error);
    }
  }
}

export function requestPrompt(id: FirstRunPromptId): void {
  const state = usePromptQueue.getState();
  if (state.active === id || state.waiting.includes(id)) return;
  usePromptQueue.setState({ waiting: [...state.waiting, id] });
  grantNext();
}

/** Takes a prompt off screen or out of the queue, and lets the next one through. */
export function releasePrompt(id: FirstRunPromptId): void {
  presenters.delete(id);
  const state = usePromptQueue.getState();
  if (state.active !== id && !state.waiting.includes(id)) return;
  usePromptQueue.setState({
    active: state.active === id ? null : state.active,
    waiting: state.waiting.filter((waiting) => waiting !== id),
  });
  grantNext();
}

/**
 * Shows a non-blocking notice (a toast) at the first moment nothing else is
 * on screen. The notice is shown once and then gives the turn straight back,
 * so `present` records whatever marks it as seen.
 */
export function presentWhenIdle(id: FirstRunPromptId, present: () => void): void {
  presenters.set(id, present);
  const state = usePromptQueue.getState();
  if (!state.waiting.includes(id)) usePromptQueue.setState({ waiting: [...state.waiting, id] });
  grantNext();
}

export function holdPrompts(key: string): () => void {
  const state = usePromptQueue.getState();
  if (!state.holds.includes(key)) usePromptQueue.setState({ holds: [...state.holds, key] });
  return () => {
    const current = usePromptQueue.getState();
    if (!current.holds.includes(key)) return;
    usePromptQueue.setState({ holds: current.holds.filter((hold) => hold !== key) });
    grantNext();
  };
}

/** Called when an account finishes onboarding or signs in, for the rest of this app session. */
export function markAccountSetUpThisSession(): void {
  usePromptQueue.setState({ accountSetUpThisSession: true });
}

/**
 * True while it is this prompt's turn. A component asks while `wants` is true
 * and gives the turn back when `wants` turns false or it unmounts, so the
 * condition that closes the prompt (a saved choice, leaving the screen) also
 * releases it.
 */
export function usePromptTurn(id: FirstRunPromptId, wants: boolean): boolean {
  useEffect(() => {
    if (!wants) return;
    requestPrompt(id);
    return () => releasePrompt(id);
  }, [id, wants]);
  const active = usePromptQueue((state) => state.active === id);
  return wants && active;
}

/** Keeps queued prompts back while `active` is true: an open sheet, modal or required question. */
export function usePromptHold(active: boolean, label = 'surface'): void {
  const instance = useId();
  useEffect(() => {
    if (!active) return;
    return holdPrompts(`${label}:${instance}`);
  }, [active, instance, label]);
}

/**
 * The keyboard and the app leaving the foreground hold the queue. Mounted once
 * in the signed-in shell; a streaming answer is held through usePromptHold by
 * the shell, which reads the chat store.
 */
export function usePromptCoordinatorSignals(): void {
  useEffect(() => {
    let releaseKeyboard: (() => void) | null = Keyboard.isVisible()
      ? holdPrompts('keyboard')
      : null;
    let releaseBackground: (() => void) | null =
      AppState.currentState === 'active' ? null : holdPrompts('background');
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      releaseKeyboard ??= holdPrompts('keyboard');
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      releaseKeyboard?.();
      releaseKeyboard = null;
    });
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        releaseBackground?.();
        releaseBackground = null;
      } else {
        releaseBackground ??= holdPrompts('background');
      }
    });
    return () => {
      shown.remove();
      hidden.remove();
      appState.remove();
      releaseKeyboard?.();
      releaseBackground?.();
    };
  }, []);
}

export function __resetPromptQueueForTests(): void {
  presenters.clear();
  usePromptQueue.setState(INITIAL_STATE, true);
}
