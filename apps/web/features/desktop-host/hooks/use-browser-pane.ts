'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  CLOSED_BROWSER_PANE,
  browserPaneAddress,
  type BrowserPaneBounds,
  type BrowserPaneState,
} from '@agiworkforce/local-runtime-contract';
import { toUserMessage } from '@/lib/user-error-message';
import { placeOf, useNativeViewPlace } from '../lib/use-native-view-place';
import {
  hideBrowserPane,
  navigateBrowserPane,
  onBrowserPaneState,
  openBrowserPane,
  setBrowserPaneBounds,
  stepBrowserPane,
} from '../lib/runtime-client';

const PLACE_HANDLERS = {
  place: (bounds: BrowserPaneBounds, returning: boolean) => {
    const placed = returning ? openBrowserPane(bounds, null) : setBrowserPaneBounds(bounds);
    void placed.catch(() => undefined);
  },
  conceal: () => void hideBrowserPane().catch(() => undefined),
};

export interface BrowserPaneRequest {
  /** A page to open, such as the address a running command is serving. */
  address: string | null;
  /** Changes each time the same address is asked for again. */
  addressKey: number;
}

export interface BrowserPaneControls {
  viewportRef: RefObject<HTMLDivElement | null>;
  state: BrowserPaneState;
  error: string | null;
  shownAddress: string;
  lastAsked: string | null;
  empty: boolean;
  type: (address: string) => void;
  submit: () => void;
  step: (direction: 'back' | 'forward' | 'reload') => void;
  tryAgain: () => void;
}

/** The desktop app's browser, kept over an element of the page. */
export function useBrowserPane({
  address,
  addressKey,
  visible,
  words,
}: BrowserPaneRequest & {
  visible: boolean;
  words: { failed: string; invalid: string };
}): BrowserPaneControls {
  const viewportRef = useRef<HTMLDivElement>(null);
  const openedAddress = useRef<BrowserPaneRequest | null>(null);
  const [state, setState] = useState<BrowserPaneState>(CLOSED_BROWSER_PANE);
  const [draft, setDraft] = useState<string | null>(null);
  const [lastAsked, setLastAsked] = useState<string | null>(address);
  const [error, setError] = useState<string | null>(null);

  const failed = useRef(words.failed);
  failed.current = words.failed;
  const run = useCallback(async (work: () => Promise<BrowserPaneState>) => {
    try {
      const next = await work();
      setState(next);
      setError(null);
    } catch (cause: unknown) {
      setError(toUserMessage(cause, failed.current));
    }
  }, []);

  useEffect(() => onBrowserPaneState(setState), []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !visible) return;
    const opened = openedAddress.current;
    const changed =
      opened === null || opened.addressKey !== addressKey || opened.address !== address;
    openedAddress.current = { address, addressKey };
    void run(() => openBrowserPane(placeOf(viewport), changed ? address : null));
    if (changed && address) {
      setDraft(null);
      setLastAsked(address);
    }
  }, [address, addressKey, run, visible]);

  useNativeViewPlace(viewportRef, visible, PLACE_HANDLERS);

  const shownAddress = draft ?? state.url ?? address ?? '';
  return {
    viewportRef,
    state,
    error,
    shownAddress,
    lastAsked,
    empty: state.url === null && state.refusedHost === null,
    type: setDraft,
    submit: () => {
      const url = browserPaneAddress(shownAddress);
      if (!url) {
        setError(words.invalid);
        return;
      }
      setDraft(null);
      setLastAsked(url);
      void run(() => navigateBrowserPane(url));
    },
    step: (direction) => {
      setDraft(null);
      void run(() => stepBrowserPane(direction));
    },
    tryAgain: () => {
      if (lastAsked) void run(() => navigateBrowserPane(lastAsked));
    },
  };
}
