'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { onDemand } from '@shared/components/OnDemand';
import {
  buildSettingsHash,
  parseSettingsHash,
  replaceSettingsHash,
} from '@/features/directory/routing';

import { canonicalWebSettingsSection } from '../lib/web-settings-sections';

const WebSettingsModal = onDemand(() =>
  import('./WebSettingsModal').then((m) => m.WebSettingsModal),
);

interface SettingsModalContextValue {
  isOpen: boolean;
  openSettings: (section?: string) => void;
  closeSettings: () => void;
}

const SettingsModalContext = createContext<SettingsModalContextValue>({
  isOpen: false,
  openSettings: () => undefined,
  closeSettings: () => undefined,
});

export function SettingsModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  /** What the dialog shows, as it reports it; null while it is closed or loading. */
  const shownSectionRef = useRef<string | null>(null);
  const reportShownSection = useCallback((section: string | null) => {
    shownSectionRef.current = section;
  }, []);
  /**
   * A request to show a section, not the section on screen: the dialog moves on
   * its own as the user clicks its entries. A request naming both the section
   * shown and the section asked for last changes nothing and must not
   * re-render: a caller that opens Settings from an effect runs again on that
   * render and would loop. Any other request counts: one naming the last
   * request brings the dialog back after the user moved on, and one naming the
   * section shown while a request for another is still on its way to the dialog
   * replaces that request instead of being lost behind it. While the dialog
   * loads, what it will show is the last request.
   */
  const [request, setRequest] = useState<{ section: string; count: number }>({
    section: 'general',
    count: 0,
  });
  const requestSection = useCallback((section: string) => {
    setRequest((previous) => {
      const shown =
        shownSectionRef.current ??
        (isOpenRef.current ? canonicalWebSettingsSection(previous.section) : null);
      const wanted = canonicalWebSettingsSection(section);
      if (shown === wanted && canonicalWebSettingsSection(previous.section) === wanted)
        return previous;
      return { section, count: previous.count + 1 };
    });
  }, []);

  const openSettings = useCallback(
    (section = 'general') => {
      requestSection(section);
      setIsOpen(true);
      const hash = buildSettingsHash(section);
      if (hash && parseSettingsHash(window.location.hash)?.section !== section) {
        replaceSettingsHash(hash);
      }
    },
    [requestSection],
  );

  const closeSettings = useCallback(() => {
    setIsOpen(false);
    if (parseSettingsHash(window.location.hash)) replaceSettingsHash('');
  }, []);

  useEffect(() => {
    const sync = () => {
      const route = parseSettingsHash(window.location.hash);
      if (!route) return;
      requestSection(route.section);
      setIsOpen(true);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [requestSection]);

  /**
   * Radix marks the dialog aria-modal and hides its body-level siblings, but
   * #main-content (app/layout.tsx) is not among the elements it reaches, so the
   * whole chat surface stayed exposed to a screen reader's virtual cursor while
   * Settings was open: measured live: 1178 characters readable behind the
   * dialog. Focus is trapped, which covers keyboard users but not AT browsing.
   *
   * The dialog portals to <body>, outside #main-content, so hiding that subtree
   * cannot hide the dialog itself.
   */
  useEffect(() => {
    if (!isOpen) return undefined;
    const main = document.getElementById('main-content');
    if (!main) return undefined;
    const previous = main.getAttribute('aria-hidden');
    main.setAttribute('aria-hidden', 'true');
    return () => {
      if (previous === null) main.removeAttribute('aria-hidden');
      else main.setAttribute('aria-hidden', previous);
    };
  }, [isOpen]);

  return (
    <SettingsModalContext.Provider value={{ isOpen, openSettings, closeSettings }}>
      {children}
      {isOpen ? (
        <WebSettingsModal
          open={isOpen}
          onClose={closeSettings}
          initialSection={request.section}
          sectionRequest={request.count}
          onSectionShown={reportShownSection}
          onPartFailed={closeSettings}
        />
      ) : null}
    </SettingsModalContext.Provider>
  );
}

export function useSettingsModal() {
  return useContext(SettingsModalContext);
}
