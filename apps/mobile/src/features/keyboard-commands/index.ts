import { useContext, useEffect, useRef, useState } from 'react';
import {
  NativeEventEmitter,
  NativeModules,
  Platform,
  type EmitterSubscription,
} from 'react-native';
import i18next from 'i18next';
import { NavigationContext } from 'expo-router/react-navigation';

/**
 * Hardware-keyboard commands on iPhone and iPad: Command-N starts a new chat,
 * Return sends from the chat composer (Shift-Return keeps inserting a new
 * line), and Escape closes the sheet or drawer on top or else stops the reply
 * that is streaming. The native AGIKeyCommands module puts them in the iPad
 * menu bar and declines Return and Escape while an input method is composing
 * text, and Return outside the composer; everything else is decided here.
 */

export type EscapeKind = 'close' | 'stop';

type NativeCommand = 'newChat' | 'send' | 'escape';

interface NativeState {
  titles: Record<string, string>;
  newChat: boolean;
  escape: EscapeKind | null;
  composer: string | null;
}

interface AGIKeyCommandsModule {
  update(state: NativeState): void;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

export const KEY_COMMAND_EVENT = 'AGIKeyCommands.command';

interface NewChatEntry {
  id: number;
  run: () => void;
}

interface EscapeEntry {
  id: number;
  kind: EscapeKind;
  run: () => void;
}

interface ComposerEntry {
  id: number;
  testID: string;
  isFocused: () => boolean;
  onReturn: (composerText: string | undefined) => void;
}

let nextId = 1;
const newChatEntries: NewChatEntry[] = [];
const escapeEntries: EscapeEntry[] = [];
const composerEntries: ComposerEntry[] = [];
let subscription: EmitterSubscription | null = null;
let languageSubscribed = false;

function nativeModule(): AGIKeyCommandsModule | undefined {
  if (Platform.OS !== 'ios') return undefined;
  return NativeModules.AGIKeyCommands as AGIKeyCommandsModule | undefined;
}

function titles(): Record<string, string> {
  if (!i18next.isInitialized) return {};
  return {
    newChat: i18next.t('chat:newChat'),
    send: i18next.t('chat:sendMessage'),
    stop: i18next.t('chat:stopGenerating'),
    close: i18next.t('common:close'),
  };
}

// A sheet or drawer covers the reply, so Escape closes it before it stops the
// reply; within each kind the latest registration is the one on top.
function topEscape(): EscapeEntry | undefined {
  for (let index = escapeEntries.length - 1; index >= 0; index -= 1) {
    if (escapeEntries[index]?.kind === 'close') return escapeEntries[index];
  }
  return escapeEntries[escapeEntries.length - 1];
}

// Two composers can be mounted at once (a chat under a pushed chat); Return
// belongs to the one holding the keyboard focus.
function targetComposer(): ComposerEntry | undefined {
  return composerEntries.find((entry) => entry.isFocused());
}

export function currentKeyCommandState(): NativeState {
  return {
    titles: titles(),
    newChat: newChatEntries.length > 0,
    escape: topEscape()?.kind ?? null,
    composer: composerEntries[composerEntries.length - 1]?.testID ?? null,
  };
}

function pushState(): void {
  nativeModule()?.update(currentKeyCommandState());
}

export function dispatchKeyCommand(command: string, composerText?: string): void {
  if (command === 'newChat') {
    newChatEntries[newChatEntries.length - 1]?.run();
  } else if (command === 'send') {
    targetComposer()?.onReturn(composerText);
  } else if (command === 'escape') {
    topEscape()?.run();
  }
}

function ensureSubscribed(module: AGIKeyCommandsModule): void {
  if (!subscription) {
    const emitter = new NativeEventEmitter(module as never);
    subscription = emitter.addListener(
      KEY_COMMAND_EVENT,
      (event: { command?: NativeCommand; text?: string }) => {
        if (typeof event?.command !== 'string') return;
        dispatchKeyCommand(event.command, typeof event.text === 'string' ? event.text : undefined);
      },
    );
  }
  if (!languageSubscribed) {
    languageSubscribed = true;
    i18next.on('initialized', pushState);
    i18next.on('languageChanged', pushState);
  }
}

function register<T extends { id: number }>(list: T[], entry: T): () => void {
  const module = nativeModule();
  if (!module) return () => undefined;
  ensureSubscribed(module);
  list.push(entry);
  pushState();
  return () => {
    const index = list.findIndex((item) => item.id === entry.id);
    if (index >= 0) list.splice(index, 1);
    pushState();
  };
}

function useLatest<T>(value: T): { current: T } {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

// A screen pushed over another (Settings over a chat) leaves the one below
// mounted; its commands must not answer keys meant for the screen on top.
// Outside any navigator, as in a sheet's own tree, there is nothing to cover it.
function useScreenFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return undefined;
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);
  return focused;
}

/** Command-N: start a new chat while `enabled`. */
export function useNewChatKeyCommand(run: () => void, enabled = true): void {
  const latest = useLatest(run);
  const live = useScreenFocused() && enabled;
  useEffect(() => {
    if (!live) return undefined;
    return register(newChatEntries, { id: nextId++, run: () => latest.current() });
  }, [live, latest]);
}

/**
 * Escape: while `active`, run `onEscape`. `close` is for a sheet, dialog or
 * drawer; `stop` is for a streaming reply. The menu bar names the action.
 */
export function useEscapeKey(active: boolean, onEscape: () => void, kind: EscapeKind): void {
  const latest = useLatest(onEscape);
  const live = useScreenFocused() && active;
  useEffect(() => {
    if (!live) return undefined;
    return register(escapeEntries, { id: nextId++, kind, run: () => latest.current() });
  }, [live, kind, latest]);
}

/**
 * Return in a multiline composer. Native code claims the key only while the
 * focused text view sits inside the view whose testID is `testID` and no input
 * method is composing; `onReturn` decides whether that sends, exactly as the
 * send button would. It receives the text the composer held when the key went
 * down, which can be ahead of the last onChangeText the component has seen.
 * Shift-Return and the software keyboard are untouched.
 */
export function useComposerReturnKey(options: {
  testID: string;
  isFocused: () => boolean;
  onReturn: (composerText: string | undefined) => void;
  enabled?: boolean;
}): void {
  const { testID, enabled = true } = options;
  const latest = useLatest(options);
  useEffect(() => {
    if (!enabled) return undefined;
    return register(composerEntries, {
      id: nextId++,
      testID,
      isFocused: () => latest.current.isFocused(),
      onReturn: (composerText) => latest.current.onReturn(composerText),
    });
  }, [enabled, latest, testID]);
}
