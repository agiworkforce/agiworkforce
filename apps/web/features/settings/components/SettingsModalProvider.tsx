'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { HOST_OPEN_SETTINGS_EVENT } from '@agiworkforce/local-runtime-contract';
import { Dialog, DialogContent, DialogTitle, Spinner } from '@agiworkforce/ui';

import { onDemand } from '@shared/components/OnDemand';
import { useAuthStore } from '@shared/stores/authentication-store';
import {
  buildSettingsHash,
  parseSettingsHash,
  replaceSettingsHash,
  settingsHashNow,
} from '@/features/directory/routing';

import { canonicalWebSettingsSection } from '../lib/web-settings-sections';

const WebSettingsModal = onDemand(
  () => import('./WebSettingsModal').then((m) => m.WebSettingsModal),
  { Loading: SettingsModalLoading },
);

/** Fetches the code of the Settings window ahead of the press that opens it. */
const prepareSettings = () => WebSettingsModal.preload();

const LOADING_WINDOW_DELAY_MS = 200;

const WaitingWindowShownContext = createContext<() => void>(() => undefined);

function SettingsModalLoading() {
  const { t } = useTranslation('settings');
  const { closeSettings } = useSettingsModal();
  const reportShown = useContext(WaitingWindowShownContext);
  const [shown, setShown] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setShown(true);
      reportShown();
    }, LOADING_WINDOW_DELAY_MS);
    return () => {
      clearTimeout(timer);
      // The Settings window that takes over in this commit remembers what has the focus as its opener.
      openerRef.current?.focus({ preventScroll: true });
    };
  }, [reportShown]);
  if (!shown) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && closeSettings()}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          const active = document.activeElement;
          openerRef.current = active instanceof HTMLElement ? active : null;
        }}
        closeLabel={t('modal.close', { defaultValue: 'Close settings' })}
        className="flex h-[100dvh] w-screen max-w-none flex-col gap-0 overflow-clip rounded-none border-border bg-background p-0 shadow-e4 cramped:max-h-none cramped:border-0 roomy:h-[min(90vh,800px)] roomy:w-[min(96vw,1024px)] roomy:rounded-xl"
      >
        <DialogTitle className="px-4 pe-12 pt-7 text-base font-semibold text-foreground cramped:flex cramped:h-12 cramped:items-center cramped:pt-0">
          {t('modal.title', { defaultValue: 'Settings' })}
        </DialogTitle>
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <Spinner size="lg" className="text-muted-foreground" />
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface SettingsModalContextValue {
  isOpen: boolean;
  openSettings: (section?: string) => void;
  closeSettings: () => void;
  /** For a menu that offers Settings: call it when the menu opens. */
  prepareSettings: () => void;
}

const SettingsModalContext = createContext<SettingsModalContextValue>({
  isOpen: false,
  openSettings: () => undefined,
  closeSettings: () => undefined,
  prepareSettings: () => undefined,
});

/**
 * How often this page went from one account to another. The forms start anew each time, so nothing
 * typed or loaded for one account can be saved to the next.
 */
function useAccountChanges(): number {
  const account = useAuthStore((state) => state.user?.id ?? null);
  const [seen, setSeen] = useState({ account, changes: 0 });
  if (account !== null && account !== seen.account) {
    setSeen({ account, changes: seen.account === null ? seen.changes : seen.changes + 1 });
  }
  return seen.changes;
}

export function SettingsModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const accountChanges = useAccountChanges();
  /** True until Settings closes, so the window that replaces the waiting one never plays an opening. */
  const [waitingWindowShown, setWaitingWindowShown] = useState(false);
  const reportWaitingWindow = useCallback(() => setWaitingWindowShown(true), []);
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
      if (hash && parseSettingsHash(settingsHashNow())?.section !== section) {
        replaceSettingsHash(hash);
      }
    },
    [requestSection],
  );

  const closeSettings = useCallback(() => {
    setIsOpen(false);
    setWaitingWindowShown(false);
    if (parseSettingsHash(settingsHashNow())) replaceSettingsHash('');
  }, []);

  useEffect(() => {
    const follow = (hash: string) => {
      const route = parseSettingsHash(hash);
      if (!route) return;
      requestSection(route.section);
      setIsOpen(true);
    };
    follow(settingsHashNow());
    const followAddress = () => follow(window.location.hash);
    window.addEventListener('hashchange', followAddress);
    return () => window.removeEventListener('hashchange', followAddress);
  }, [requestSection]);

  useEffect(() => {
    const openForHost = (event: Event) => {
      event.preventDefault();
      if (!isOpenRef.current) openSettings();
    };
    window.addEventListener(HOST_OPEN_SETTINGS_EVENT, openForHost);
    return () => window.removeEventListener(HOST_OPEN_SETTINGS_EVENT, openForHost);
  }, [openSettings]);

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
    <SettingsModalContext.Provider value={{ isOpen, openSettings, closeSettings, prepareSettings }}>
      {children}
      {isOpen ? (
        <WaitingWindowShownContext.Provider value={reportWaitingWindow}>
          <WebSettingsModal
            key={accountChanges}
            open={isOpen}
            onClose={closeSettings}
            initialSection={request.section}
            sectionRequest={request.count}
            onSectionShown={reportShownSection}
            onPartFailed={closeSettings}
            disableAnimation={waitingWindowShown}
          />
        </WaitingWindowShownContext.Provider>
      ) : null}
    </SettingsModalContext.Provider>
  );
}

export function useSettingsModal() {
  return useContext(SettingsModalContext);
}
