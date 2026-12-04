import { useEffect, useSyncExternalStore } from 'react';
import {
  AppState,
  NativeModules,
  Platform,
  useWindowDimensions,
  type NativeEventSubscription,
} from 'react-native';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';

/**
 * The extra room, beyond the safe area, that a header needs to clear the
 * close, minimise and resize controls of an iPadOS 26 resizable window.
 */
export interface WindowControlsInset {
  top: number;
  leading: number;
  trailing: number;
}

export interface HeaderWindowInsets {
  leading: number;
  trailing: number;
}

interface AGIWindowControlsModule {
  getInsets(): Promise<unknown>;
}

export const NO_WINDOW_CONTROLS_INSET: WindowControlsInset = Object.freeze({
  top: 0,
  leading: 0,
  trailing: 0,
});

function nativeModule(): AGIWindowControlsModule | undefined {
  if (Platform.OS !== 'ios') return undefined;
  return NativeModules.AGIWindowControls as AGIWindowControlsModule | undefined;
}

function points(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

export function normalizeWindowControlsInset(raw: unknown): WindowControlsInset {
  if (!raw || typeof raw !== 'object') return NO_WINDOW_CONTROLS_INSET;
  const value = raw as Record<string, unknown>;
  return {
    top: points(value.top),
    leading: points(value.leading),
    trailing: points(value.trailing),
  };
}

// Android has no window controls, and an iOS build made before the module
// existed has nothing to ask, so both draw headers exactly as before.
export async function readWindowControlsInset(): Promise<WindowControlsInset> {
  return (await readOrFail()) ?? NO_WINDOW_CONTROLS_INSET;
}

async function readOrFail(): Promise<WindowControlsInset | null> {
  const native = nativeModule();
  if (!native) return NO_WINDOW_CONTROLS_INSET;
  try {
    return normalizeWindowControlsInset(await native.getInsets());
  } catch (error) {
    console.warn('[windowControls] Could not read the window control insets:', error);
    return null;
  }
}

let current: WindowControlsInset = NO_WINDOW_CONTROLS_INSET;
let latestRequest = 0;
let requestedKey: string | null = null;
let appStateSubscription: NativeEventSubscription | null = null;
const listeners = new Set<() => void>();

function sameInset(a: WindowControlsInset, b: WindowControlsInset): boolean {
  return a.top === b.top && a.leading === b.leading && a.trailing === b.trailing;
}

/**
 * Asks the window again. Every mounted header calls this when the window size
 * changes, so one size is asked about once, and only the newest answer is kept.
 */
export function refreshWindowControlsInset(key: string | null = null): Promise<void> {
  if (!nativeModule()) return Promise.resolve();
  if (key !== null && key === requestedKey) return Promise.resolve();
  requestedKey = key;
  const request = ++latestRequest;
  return readOrFail().then((read) => {
    if (request !== latestRequest) return;
    // A failed read must not mark this size as answered, or the next header
    // to mount at the same size would never ask again.
    if (read === null) requestedKey = null;
    const next = read ?? NO_WINDOW_CONTROLS_INSET;
    if (sameInset(current, next)) return;
    current = next;
    listeners.forEach((listener) => listener());
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!appStateSubscription && nativeModule()) {
    // The window can be resized or switched out of windowed mode while the app
    // is in the background.
    appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshWindowControlsInset();
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      appStateSubscription?.remove();
      appStateSubscription = null;
    }
  };
}

function snapshot(): WindowControlsInset {
  return current;
}

export function useWindowControlsInset(): WindowControlsInset {
  const { width, height } = useWindowDimensions();
  const inset = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void refreshWindowControlsInset(`${width}x${height}`);
  }, [width, height]);
  return inset;
}

/**
 * A header beside the pinned sidebar does not start at the window's leading
 * edge, so only its trailing side can meet the window controls.
 */
export function headerWindowInsets(
  inset: WindowControlsInset,
  besidePersistentSidebar: boolean,
): HeaderWindowInsets {
  return {
    leading: besidePersistentSidebar ? 0 : inset.leading,
    trailing: inset.trailing,
  };
}

/**
 * `coversWindow` marks a header in a full-screen modal: the modal covers the
 * pinned sidebar, so the header starts at the window's leading edge.
 */
export function useHeaderWindowInsets(coversWindow = false): HeaderWindowInsets {
  const inset = useWindowControlsInset();
  const { usesPersistentDrawer } = useResponsiveLayout();
  return headerWindowInsets(inset, usesPersistentDrawer && !coversWindow);
}

/** Test seam: forgets the cached answer between cases. */
export function resetWindowControlsInsetForTests(): void {
  current = NO_WINDOW_CONTROLS_INSET;
  latestRequest = 0;
  requestedKey = null;
  appStateSubscription?.remove();
  appStateSubscription = null;
  listeners.clear();
}
