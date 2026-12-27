'use client';

import { createContext, useContext } from 'react';
import { localSessionFromSearch } from '@agiworkforce/local-runtime-contract';
import { CODE_MISSING_SESSION_PARAM, CODE_ROUTES } from './code-surface';

export const AGI_CODE_THREAD_PARAM = 'agi-code-thread';
export const AGI_CODE_SETTINGS_PARAM = 'agi-code-settings';
const EARLIER_PARAM = 'earlier';

export const AGI_CODE_SETTINGS_PATH = `${CODE_ROUTES.root}?${AGI_CODE_SETTINGS_PARAM}=1`;

export const EARLIER_CODE_SESSIONS_PATH = `${CODE_ROUTES.root}?${EARLIER_PARAM}=1`;

/**
 * An address made for the hosted Code screens. They stay readable in an app
 * that opens AGI Code in this tab, and the notices they show belong to them.
 */
export function asksForEarlierSessions(search: string): boolean {
  const params = new URLSearchParams(search);
  return (
    [EARLIER_PARAM, CODE_MISSING_SESSION_PARAM, 'github'].some((name) => params.has(name)) ||
    localSessionFromSearch(search) !== null
  );
}

const OpenAgiCode = createContext<(() => void) | null>(null);

export const OpenAgiCodeProvider = OpenAgiCode.Provider;

/** Leads from the hosted Code screens to AGI Code, or null where the tab does not have it. */
export function useOpenAgiCode(): (() => void) | null {
  return useContext(OpenAgiCode);
}
