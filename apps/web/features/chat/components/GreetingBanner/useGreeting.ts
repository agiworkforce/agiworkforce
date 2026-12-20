'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  GREETING_BAND_GROUP,
  GREETING_TIME_BANDS,
  greetingFirstName,
  greetingHeadline,
  greetingTimeBand,
  greetingVariantIndex,
} from '@agiworkforce/unified-chat';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useNameOptedOut } from './useNameOptedOut';

interface GreetingResult {
  headline: string;
  /** The normalized first name the headline used, absent when none is known. */
  firstName: string | undefined;
  /**
   * False until the headline is final: while the account is still loading, and
   * while a known name waits on the greet-by-name preference. A caller must hold
   * the headline until then, or the name pops in or is taken away after paint.
   */
  nameResolved: boolean;
  /**
   * Every headline the line can still settle on, the current one included. A
   * caller holding the line lays them all out in one cell, so whichever one is
   * shown, the space below never moves.
   */
  candidateHeadlines: string[];
}

export function useGreeting(): GreetingResult {
  const { t, i18n } = useTranslation('chat');
  const { user: compatibilityUser, isLoading, initialized } = useAuthStore();
  const billingUser = useBillingStore((state) => state.user);
  // The two stores can name different accounts for a moment after a switch, or
  // longer when one has not refreshed: greet by neither until they agree.
  const accountsAgree =
    !billingUser?.id || !compatibilityUser?.id || billingUser.id === compatibilityUser.id;
  const canonicalUser = accountsAgree ? billingUser : null;
  const accountUser = accountsAgree ? compatibilityUser : null;
  const nameChoice = useNameOptedOut(canonicalUser?.id ?? accountUser?.id);
  const canonicalPreferredName = nameChoice.accountNameCurrent
    ? canonicalUser?.profile?.preferred_name
    : undefined;
  // A stored answer wins, so a just-saved opt-out beats a stale account name.
  // Before it, a preferred name the account already returned means names are
  // on (the server derives it from the same preference); without one, a read
  // that failed or stalled leaves the name out.
  let nameOptedOut: boolean | null = nameChoice.optedOut;
  if (nameOptedOut === null && canonicalPreferredName) nameOptedOut = false;
  if (nameOptedOut === null && nameChoice.unavailable) nameOptedOut = true;

  const knownName =
    canonicalPreferredName ||
    canonicalUser?.name ||
    accountUser?.preferredName ||
    accountUser?.name;
  const userName = nameOptedOut === false ? knownName : undefined;

  const [snapshot] = React.useState(() => {
    const now = new Date();
    return { hour: now.getHours(), variantIndex: greetingVariantIndex(now.getDate()) };
  });

  const band = greetingTimeBand(snapshot.hour);
  const firstName = greetingFirstName(userName);
  const knownFirstName = greetingFirstName(knownName);

  const language = i18n?.language ?? 'en';
  const localized = !language.toLowerCase().startsWith('en');
  const headlineFor = (name: string | undefined): string => {
    if (!localized) return greetingHeadline(band, snapshot.variantIndex, name);
    const group = GREETING_BAND_GROUP[band];
    const fallback = GREETING_TIME_BANDS[band].variants[0];
    return name
      ? t(`greeting.${group}Named`, { name, defaultValue: `${fallback}, {{name}}` })
      : t(`greeting.${group}`, { defaultValue: fallback ?? 'Hello' });
  };
  const headline = headlineFor(firstName);
  const candidateHeadlines = knownFirstName
    ? Array.from(new Set([headline, headlineFor(knownFirstName), headlineFor(undefined)]))
    : [headline];

  return {
    headline,
    candidateHeadlines,
    firstName,
    nameResolved: knownFirstName ? nameOptedOut !== null : Boolean(initialized && !isLoading),
  };
}
