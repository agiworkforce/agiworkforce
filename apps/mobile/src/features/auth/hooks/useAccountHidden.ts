import { createContext, useContext } from 'react';

export const AccountHiddenContext = createContext(false);

/** The inactivity limit is up: Local stays open, and shows nothing of the account. */
export function useAccountHidden(): boolean {
  return useContext(AccountHiddenContext);
}
