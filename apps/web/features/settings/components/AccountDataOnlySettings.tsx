'use client';

import { createContext, useContext, type ReactNode } from 'react';

const AccountDataOnlyContext = createContext(false);

/** The sections an account keeps while the rest of the product is closed to it. */
export const ACCOUNT_DATA_SECTIONS = ['account', 'security', 'privacy', 'billing'] as const;

export type AccountDataSection = (typeof ACCOUNT_DATA_SECTIONS)[number];

export function AccountDataOnlySettings({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <AccountDataOnlyContext.Provider value={enabled}>{children}</AccountDataOnlyContext.Provider>
  );
}

/** The section to open on its own page, or null when settings opens inside the chat app. */
export function useAccountDataSection(section: string): AccountDataSection | null {
  const enabled = useContext(AccountDataOnlyContext);
  if (!enabled) return null;
  return ACCOUNT_DATA_SECTIONS.find((candidate) => candidate === section) ?? null;
}
