'use client';

import { useEffect } from 'react';
import {
  DEFAULT_HOST_ZOOM_FACTOR,
  isHostZoomFactor,
  type HostBridge,
} from '@agiworkforce/local-runtime-contract';

const ZOOM_PROPERTY = '--agi-window-zoom';

/**
 * Publishes the window's zoom factor to the stylesheet.
 *
 * The strip the shell reserves is measured in CSS pixels, and the window
 * buttons the platform floats over it are not: zooming out shrinks the strip
 * out from under them and the brand mark slides back under the close button,
 * which is the defect that made the first attempt at a hidden title bar
 * unshippable. Dividing the reserved sizes by this keeps the reserved band the
 * same number of real pixels at every zoom level.
 *
 * The shell holds the zoom factor, so the page asks it and listens for the
 * changes it makes. The ratio of `outerWidth` to `innerWidth` is only the
 * answer for a shell that predates `HostBridge.zoom`: the two are measured at
 * different moments, so after a window resize the ratio is stale until the
 * next resize, which put the title-strip controls over the window buttons.
 */
export function useWindowZoom(host: HostBridge | null): void {
  useEffect(() => {
    if (!host || typeof window === 'undefined') return undefined;

    const root = document.documentElement;
    const publish = (zoom: number) => {
      root.style.setProperty(ZOOM_PROPERTY, String(isHostZoomFactor(zoom) ? zoom : 1));
    };

    let stopListening: (() => void) | undefined;
    let active = true;

    if (host.zoom) {
      const shellZoom = host.zoom;
      // A change the shell pushes while the first read is in flight is newer
      // than that read, so the read must not overwrite it.
      let heardChange = false;
      stopListening = shellZoom.onChange((factor) => {
        heardChange = true;
        publish(factor);
      });
      publish(DEFAULT_HOST_ZOOM_FACTOR);
      void shellZoom
        .read()
        .then((factor) => {
          if (active && !heardChange) publish(factor);
        })
        .catch(() => undefined);
    } else {
      const apply = () => {
        publish(window.innerWidth > 0 ? window.outerWidth / window.innerWidth : 1);
      };
      apply();
      window.addEventListener('resize', apply);
      stopListening = () => window.removeEventListener('resize', apply);
    }

    return () => {
      active = false;
      stopListening?.();
      root.style.removeProperty(ZOOM_PROPERTY);
    };
  }, [host]);
}
