'use client';

import { useEffect, useState } from 'react';
import { browserPaneSupported } from '@/features/desktop-host';

/** Whether this window has the desktop app's browser, which a web page does not. */
export function useBrowserTab(): boolean {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    let current = true;
    void browserPaneSupported().then((value) => {
      if (current) setSupported(value);
    });
    return () => {
      current = false;
    };
  }, []);
  return supported;
}
