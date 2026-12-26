import type { JobApplicationProfile } from '../../../types';
import {
  CONTACT_PROFILE_FIELDS,
  parseContactAutofillProfile,
  type ContactAutofillProfile,
} from './contactProfile';

export const AUTOFILL_PROFILE_STORAGE_KEY = 'agi_autofill_profile';
const LOCAL_ACCOUNT_STORAGE_KEY = 'agi_local_data_account';

/** The account the personal data on this device belongs to, or null for none, and whether it is signed in. */
export interface LocalAccount {
  accountId: string | null;
  signedIn: boolean;
}

function parseLocalAccount(stored: unknown): LocalAccount | null {
  if (!stored || typeof stored !== 'object') return null;
  const { accountId, signedIn } = stored as Record<string, unknown>;
  return accountId === null || (typeof accountId === 'string' && accountId)
    ? { accountId, signedIn: signedIn === true }
    : null;
}

const hidesProfile = (account: LocalAccount | null): boolean =>
  account !== null && account.accountId !== null && !account.signedIn;

export async function readLocalAccount(): Promise<LocalAccount | null> {
  const stored = await chrome.storage.local.get(LOCAL_ACCOUNT_STORAGE_KEY);
  return parseLocalAccount(stored[LOCAL_ACCOUNT_STORAGE_KEY]);
}

export async function writeLocalAccount(account: LocalAccount): Promise<void> {
  await chrome.storage.local.set({ [LOCAL_ACCOUNT_STORAGE_KEY]: account });
}

export async function loadAutofillProfile(
  options: { throwOnError?: boolean } = {},
): Promise<JobApplicationProfile> {
  try {
    const result = await chrome.storage.local.get([
      AUTOFILL_PROFILE_STORAGE_KEY,
      LOCAL_ACCOUNT_STORAGE_KEY,
    ]);
    if (hidesProfile(parseLocalAccount(result[LOCAL_ACCOUNT_STORAGE_KEY]))) return {};
    const stored = result[AUTOFILL_PROFILE_STORAGE_KEY];
    if (stored && typeof stored === 'object') {
      return stored as JobApplicationProfile;
    }
  } catch (error) {
    if (options.throwOnError) throw error;
  }
  return {};
}

/** Whether a saved profile is held back until the account it belongs to signs in again. */
export async function autofillProfileHidden(): Promise<boolean> {
  const stored = await chrome.storage.local.get([
    AUTOFILL_PROFILE_STORAGE_KEY,
    LOCAL_ACCOUNT_STORAGE_KEY,
  ]);
  return (
    Boolean(stored[AUTOFILL_PROFILE_STORAGE_KEY]) &&
    hidesProfile(parseLocalAccount(stored[LOCAL_ACCOUNT_STORAGE_KEY]))
  );
}

export async function saveAutofillProfile(profile: JobApplicationProfile): Promise<void> {
  // A profile saved while signed out replaces the hidden one and belongs to no account yet.
  await chrome.storage.local.set({
    ...(hidesProfile(await readLocalAccount())
      ? { [LOCAL_ACCOUNT_STORAGE_KEY]: { accountId: null, signedIn: false } }
      : {}),
    [AUTOFILL_PROFILE_STORAGE_KEY]: profile,
  });
}

export async function clearAutofillProfile(): Promise<void> {
  await chrome.storage.local.remove([AUTOFILL_PROFILE_STORAGE_KEY]);
}

export async function loadContactAutofillProfile(): Promise<ContactAutofillProfile | null> {
  const profile = await loadAutofillProfile({ throwOnError: true });
  const entries = Object.keys(CONTACT_PROFILE_FIELDS).flatMap((key) => {
    const parsed = parseContactAutofillProfile({
      [key]: profile[key as keyof JobApplicationProfile],
    });
    return parsed ? Object.entries(parsed) : [];
  });
  return entries.length ? Object.fromEntries(entries) : null;
}
