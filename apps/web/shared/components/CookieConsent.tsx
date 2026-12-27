'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@agiworkforce/ui/button';
import { getHostBridge } from '@agiworkforce/local-runtime-contract';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@agiworkforce/ui/dialog';
import { Label } from '@agiworkforce/ui/label';
import { Switch } from '@agiworkforce/ui/switch';
import { clerkSessionSubject, subscribeToClerkSessionChange } from '@/lib/clerk-session';
import {
  ALL_ACCEPTED_PREFERENCES,
  COOKIE_CONSENT_OPEN_EVENT,
  COOKIE_CONSENT_STORAGE_KEY,
  COOKIE_CONSENT_UPDATED_EVENT,
  COOKIE_PREFERENCES_LABEL,
  NECESSARY_ONLY_PREFERENCES,
  adoptAccountCookieConsent,
  isAnalyticsLockedByOptOutSignal,
  readAccountCookieConsent,
  readCookiePreferences,
  reconcileCookieConsentWithAccount,
  retryCookieConsentPersistence,
  writeCookiePreferences,
  type CookiePreferences,
} from '@shared/lib/cookie-consent';

const CLOSE_ICON_SIZE = 16;
const PROMPT_DELAY_MS = 1000;
const ACTION_CLASS = 'h-11 rounded-md px-4 text-sm font-medium';
const BAR_ACTION_CLASS =
  'h-11 rounded-menu px-4 text-sm font-medium max-[24rem]:px-2.5 sm:h-9 sm:px-3.5';
const BAR_LINK_CLASS =
  'whitespace-nowrap text-card-foreground underline underline-offset-2 hover:no-underline';

export const CookieConsent = () => {
  const reducedMotion = useReducedMotion();
  const [showBanner, setShowBanner] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [preferences, setPreferences] = useState<CookiePreferences>(NECESSARY_ONLY_PREFERENCES);
  const [optedOutBySignal, setOptedOutBySignal] = useState(false);
  const [persistFailed, setPersistFailed] = useState(false);
  const bannerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOptedOutBySignal(isAnalyticsLockedByOptOutSignal());
  }, []);

  useEffect(() => {
    const stored = readCookiePreferences();
    if (stored) setPreferences(stored);
    let cancelled = false;
    let latestLookup = 0;
    const lookUpAccountDecision = (promptWhenAbsent: boolean) => {
      latestLookup += 1;
      const lookup = latestLookup;
      void readAccountCookieConsent().then((accountDecision) => {
        if (cancelled || lookup !== latestLookup || readCookiePreferences()) return;
        if (accountDecision) {
          adoptAccountCookieConsent(accountDecision);
          return;
        }
        if (promptWhenAbsent && !getHostBridge()) setShowBanner(true);
      });
    };
    // The session watcher also fires on every focus, and one check per account is enough for a page.
    let reconciledFor: string | null | undefined;
    const reconcileOncePerAccount = () => {
      const subject = clerkSessionSubject();
      if (subject === reconciledFor) return;
      reconciledFor = subject;
      void reconcileCookieConsentWithAccount();
    };
    const timer = setTimeout(() => {
      if (readCookiePreferences()) reconcileOncePerAccount();
      else lookUpAccountDecision(true);
    }, PROMPT_DELAY_MS);
    const unsubscribe = subscribeToClerkSessionChange(() => {
      if (readCookiePreferences()) reconcileOncePerAccount();
      else lookUpAccountDecision(false);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const syncPreferences = () => {
      const stored = readCookiePreferences();
      setPreferences(stored ?? NECESSARY_ONLY_PREFERENCES);
      setShowBanner(stored === null && !getHostBridge());
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === COOKIE_CONSENT_STORAGE_KEY || event.key === null) syncPreferences();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(COOKIE_CONSENT_UPDATED_EVENT, syncPreferences);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(COOKIE_CONSENT_UPDATED_EVENT, syncPreferences);
    };
  }, []);

  useEffect(() => {
    const openSettings = () => {
      setPreferences(readCookiePreferences() ?? NECESSARY_ONLY_PREFERENCES);
      setShowSettings(true);
    };
    window.addEventListener(COOKIE_CONSENT_OPEN_EVENT, openSettings);
    return () => window.removeEventListener(COOKIE_CONSENT_OPEN_EVENT, openSettings);
  }, []);

  const savePreferences = useCallback((prefs: CookiePreferences) => {
    setPreferences(prefs);
    setShowBanner(false);
    setShowSettings(false);
    setPersistFailed(!writeCookiePreferences(prefs));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const { body } = document;
    if (!showBanner) {
      root.style.removeProperty('--agi-consent-inset');
      body.style.removeProperty('padding-bottom');
      return;
    }
    const publish = () => {
      const height = bannerRef.current?.getBoundingClientRect().height ?? 0;
      const inset = `${Math.round(height)}px`;
      root.style.setProperty('--agi-consent-inset', inset);
      body.style.paddingBottom = inset;
    };
    publish();
    const node = bannerRef.current;
    const observer = node ? new ResizeObserver(publish) : null;
    if (node && observer) observer.observe(node);
    window.addEventListener('resize', publish);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', publish);
      root.style.removeProperty('--agi-consent-inset');
      body.style.removeProperty('padding-bottom');
    };
  }, [showBanner]);

  return (
    <>
      {persistFailed && !showBanner && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[var(--z-notification)] flex justify-center p-3 sm:justify-end sm:p-6"
        >
          <div className="pointer-events-auto flex w-full max-w-[32rem] flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4 text-base text-card-foreground shadow-e3">
            <p className="min-w-0 flex-1 leading-6">
              Your cookie choice applies to this page but could not be saved on this device.
            </p>
            <Button
              variant="outline"
              className={ACTION_CLASS}
              onClick={() => setPersistFailed(!retryCookieConsentPersistence())}
            >
              Retry saving
            </Button>
          </div>
        </div>
      )}
      <AnimatePresence>
        {showBanner && (
          <motion.div
            ref={bannerRef}
            initial={reducedMotion ? false : { y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="pointer-events-none fixed inset-x-0 bottom-0 z-[var(--z-notification)] flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-4 short:px-2 short:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
            data-cookie-banner
            data-site="part"
            role="region"
            aria-label="Cookie consent"
          >
            <div
              data-cookie-card
              className="pointer-events-auto relative flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-3 ps-4 text-card-foreground shadow-e2 sm:w-auto sm:flex-row sm:items-center sm:gap-5 sm:p-2 sm:ps-4 short:flex short:max-w-none short:flex-row short:items-center short:py-1.5"
            >
              <h3 className="sr-only">Cookies on this site</h3>
              <p className="min-w-0 pe-9 text-sm leading-5 text-muted-foreground sm:pe-0 short:pe-0">
                Analytics is opt-in. We set no advertising cookies.{' '}
                <PageLink
                  href="/cookies"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-inline-link="true"
                  className={BAR_LINK_CLASS}
                >
                  Cookie policy
                </PageLink>
              </p>
              <div
                data-cookie-actions
                className="flex items-center gap-2 max-[22.25rem]:flex-wrap short:shrink-0 short:flex-nowrap"
              >
                <Button
                  variant="outline"
                  data-variant="primary"
                  className={`${BAR_ACTION_CLASS} flex-1 max-[22.25rem]:basis-full sm:flex-none`}
                  onClick={() => savePreferences(NECESSARY_ONLY_PREFERENCES)}
                >
                  Necessary only
                </Button>
                <Button
                  variant="outline"
                  data-variant="secondary"
                  className={`${BAR_ACTION_CLASS} flex-1 sm:flex-none`}
                  onClick={() => savePreferences(ALL_ACCEPTED_PREFERENCES)}
                >
                  Allow analytics
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  data-variant="secondary"
                  className="h-11 w-11 shrink-0 rounded-menu text-muted-foreground hover:text-foreground sm:h-9 sm:w-9"
                  aria-label="Customise"
                  title="Customise"
                  onClick={() => setShowSettings(true)}
                >
                  <SlidersHorizontal size={CLOSE_ICON_SIZE} aria-hidden="true" />
                </Button>
              </div>
              <button
                type="button"
                onClick={() => savePreferences(NECESSARY_ONLY_PREFERENCES)}
                className="absolute end-0.5 top-0.5 flex h-11 w-11 items-center justify-center rounded-menu text-muted-foreground hover:bg-muted hover:text-foreground sm:static sm:-ms-4 sm:h-9 sm:w-9 short:hidden"
                aria-label="Close and reject non-essential cookies"
              >
                <X size={CLOSE_ICON_SIZE} aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog open={showSettings} onOpenChange={setShowSettings}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{COOKIE_PREFERENCES_LABEL}</DialogTitle>
            <DialogDescription>
              These are the only cookie categories this site uses. See the{' '}
              <PageLink
                href="/cookies"
                target="_blank"
                rel="noopener noreferrer"
                data-inline-link="true"
                className="underline underline-offset-2"
              >
                cookie policy
              </PageLink>{' '}
              for what each one covers.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between space-x-2">
              <div className="flex-1">
                <Label className="font-medium">Necessary</Label>
                <p className="text-sm text-muted-foreground">
                  Sign-in session, a request-integrity marker for signed-out browsers, and your
                  language. Required for the site to work, so this cannot be switched off.
                </p>
              </div>
              <Switch checked disabled aria-label="Necessary cookies (always on)" />
            </div>

            <div className="flex items-center justify-between space-x-2">
              <div className="flex-1">
                <Label className="font-medium" htmlFor="cookie-analytics">
                  Analytics
                </Label>
                <p className="text-sm text-muted-foreground" id="cookie-analytics-description">
                  Aggregated page views (Google Analytics 4) and, when you are signed in, product
                  usage events from the AGI apps recorded against your account, such as a stopped
                  response. Never your messages or files. Off by default.
                  {optedOutBySignal
                    ? ' Your browser is sending Global Privacy Control, so this stays off here and the switch cannot be turned on.'
                    : ''}
                </p>
              </div>
              <Switch
                id="cookie-analytics"
                checked={optedOutBySignal ? false : preferences.analytics}
                disabled={optedOutBySignal}
                onCheckedChange={(checked) =>
                  setPreferences({ necessary: true, analytics: checked })
                }
                aria-label="Analytics cookies"
                aria-describedby="cookie-analytics-description"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setShowSettings(false)}>
              Cancel
            </Button>
            <Button onClick={() => savePreferences(preferences)}>Save preferences</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
