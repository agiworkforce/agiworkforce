'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  agiCodeSetting,
  getHostBridge,
  type AgiCodeAction,
  type AgiCodeAsk,
  type AgiCodeBounds,
  type AgiCodeSetting,
  type AgiCodeState,
  type HostPreferences,
} from '@agiworkforce/local-runtime-contract';
import { invokeDesktopRuntime } from './runtime-client';

export function showAgiCode(bounds: AgiCodeBounds, focus: boolean): Promise<AgiCodeState> {
  return invokeDesktopRuntime<AgiCodeState>('agi_code_show', { bounds, focus });
}

export function hideAgiCode(): Promise<AgiCodeState> {
  return invokeDesktopRuntime<AgiCodeState>('agi_code_hide', {});
}

export function openAgiCodeThread(bounds: AgiCodeBounds, threadId: string): Promise<AgiCodeState> {
  return invokeDesktopRuntime<AgiCodeState>('agi_code_open_thread', { bounds, threadId });
}

export function openAgiCodeSettings(bounds: AgiCodeBounds): Promise<AgiCodeState> {
  return invokeDesktopRuntime<AgiCodeState>('agi_code_open_settings', { bounds });
}

export function actOnAgiCode(action: AgiCodeAction): Promise<AgiCodeState> {
  return invokeDesktopRuntime<AgiCodeState>('agi_code_act', { action });
}

export function onAgiCodeState(listener: (state: AgiCodeState) => void): () => void {
  const host = getHostBridge();
  if (!host) return () => undefined;
  return host.onRuntimeEvent((event) => {
    if (event.kind === 'agi-code') listener(event.state);
  });
}

/** AGI Code asked for a place outside it: the app's home, or its settings. */
export function onAgiCodeAsk(listener: (place: AgiCodeAsk) => void): () => void {
  const host = getHostBridge();
  if (!host) return () => undefined;
  return host.onRuntimeEvent((event) => {
    if (event.kind === 'agi-code-ask') listener(event.place);
  });
}

/** `reading` until the app has answered once. A browser is `absent` from the start. */
export type AgiCodePresence = AgiCodeSetting | 'reading';

let presence: AgiCodePresence = 'reading';
const listeners = new Set<() => void>();

function publish(next: AgiCodePresence): void {
  if (presence === next) return;
  presence = next;
  for (const listener of listeners) listener();
}

/** For whoever read or wrote the app's preferences, so the Code tab follows at once. */
export function noteAgiCodeSetting(preferences: Pick<HostPreferences, 'agiCode'>): void {
  publish(agiCodeSetting(preferences));
}

function read(): void {
  const host = getHostBridge();
  if (!host) {
    publish('absent');
    return;
  }
  host.readPreferences().then(
    ({ preferences }) => noteAgiCodeSetting(preferences),
    // An app that cannot say keeps the hosted screens, which work without it.
    () => publish(presence === 'reading' ? 'absent' : presence),
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const readPresence = (): AgiCodePresence => presence;
const readServerPresence = (): AgiCodePresence => 'reading';

/** Whether AGI Code opens in the Code tab here, as the app says. */
export function useAgiCodePresence(): AgiCodePresence {
  const known = useSyncExternalStore(subscribe, readPresence, readServerPresence);
  useEffect(() => {
    read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, []);
  return known;
}
