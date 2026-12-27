'use client';

import { useEffect } from 'react';
import type { HostBridge } from '@agiworkforce/local-runtime-contract';

const FULL_SCREEN_ATTRIBUTE = 'data-host-full-screen';

/**
 * Marks the document while its window fills the screen. The stylesheet then
 * gives back the room of the window buttons, which are gone, and turns the
 * drag strip off.
 */
export function useWindowFullScreen(host: HostBridge | null): void {
  useEffect(() => {
    const shell = host?.fullScreen;
    if (!shell) return undefined;

    const root = document.documentElement;
    let active = true;
    // A change that arrives while the first read is in flight is the newer one.
    let heardChange = false;
    const stopListening = shell.onChange((fullScreen) => {
      heardChange = true;
      root.toggleAttribute(FULL_SCREEN_ATTRIBUTE, fullScreen);
    });
    shell
      .read()
      .then((fullScreen) => {
        if (active && !heardChange) root.toggleAttribute(FULL_SCREEN_ATTRIBUTE, fullScreen);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      stopListening();
      root.removeAttribute(FULL_SCREEN_ATTRIBUTE);
    };
  }, [host]);
}
