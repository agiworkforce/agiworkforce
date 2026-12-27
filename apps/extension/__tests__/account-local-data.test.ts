import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settleAccountLocalData } from '../src/features/background/account-local-data';
import {
  AUTOFILL_PROFILE_STORAGE_KEY,
  autofillProfileHidden,
  loadAutofillProfile,
  loadContactAutofillProfile,
  saveAutofillProfile,
} from '../src/features/content/autofill/profile-storage';
import {
  readAllSitesApproval,
  writeAllSitesApproval,
} from '../src/features/computer-use/browserControlConsent';

const store: Record<string, unknown> = {};
let failNextRemove = false;

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  failNextRemove = false;
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (keys: string | string[]) =>
          Object.fromEntries(
            [keys]
              .flat()
              .flatMap((key) => (key in store ? [[key, structuredClone(store[key])]] : [])),
          ),
        set: async (items: Record<string, unknown>) => {
          Object.assign(store, structuredClone(items));
        },
        remove: async (keys: string | string[]) => {
          if (failNextRemove) {
            failNextRemove = false;
            throw new Error('storage unavailable');
          }
          for (const key of [keys].flat()) delete store[key];
        },
      },
    },
  });
});

const ADA = { firstName: 'Ada', email: 'ada@example.test' };

describe('what one account leaves on this device', () => {
  it('ends the approval to work on websites when another account is seen', async () => {
    await settleAccountLocalData('acct_a');
    await writeAllSitesApproval(true);
    await settleAccountLocalData('acct_a');
    expect(await readAllSitesApproval()).toBe(true);

    await settleAccountLocalData('acct_b');
    expect(await readAllSitesApproval()).toBe(false);
  });

  it('ends the approval at a sign-out made on the web', async () => {
    await settleAccountLocalData('acct_a');
    await writeAllSitesApproval(true);

    await settleAccountLocalData(null);
    expect(await readAllSitesApproval()).toBe(false);
  });

  it('gives an approval recorded before the account was noted to the first account seen', async () => {
    await writeAllSitesApproval(true);

    await settleAccountLocalData('acct_a');
    expect(await readAllSitesApproval()).toBe(true);
    await settleAccountLocalData('acct_b');
    expect(await readAllSitesApproval()).toBe(false);
  });

  it('erases the autofill profile when another account is seen', async () => {
    await settleAccountLocalData('acct_a');
    await saveAutofillProfile(ADA);

    await settleAccountLocalData('acct_b');
    expect(await loadContactAutofillProfile()).toBeNull();
    expect(store[AUTOFILL_PROFILE_STORAGE_KEY]).toBeUndefined();
  });

  it('hides the autofill profile while signed out and gives it back to the same account', async () => {
    await settleAccountLocalData('acct_a');
    await saveAutofillProfile(ADA);

    await settleAccountLocalData(null);
    expect(await loadAutofillProfile()).toEqual({});
    expect(await loadContactAutofillProfile()).toBeNull();

    await settleAccountLocalData('acct_a');
    expect(await loadAutofillProfile()).toEqual(ADA);
  });

  it('erases a hidden profile when the next sign-in is another account', async () => {
    await settleAccountLocalData('acct_a');
    await saveAutofillProfile(ADA);
    await settleAccountLocalData(null);

    await settleAccountLocalData('acct_b');
    expect(await loadAutofillProfile()).toEqual({});
    expect(store[AUTOFILL_PROFILE_STORAGE_KEY]).toBeUndefined();
  });

  it('shows a profile saved while signed out, and keeps it for the first account seen', async () => {
    await settleAccountLocalData('acct_a');
    await settleAccountLocalData(null);
    await saveAutofillProfile({ firstName: 'Grace' });
    await settleAccountLocalData(null);
    expect(await loadAutofillProfile()).toEqual({ firstName: 'Grace' });

    await settleAccountLocalData('acct_b');
    expect(await loadAutofillProfile()).toEqual({ firstName: 'Grace' });
  });

  it('gives nothing saved before an account was noted to whoever signs in after a sign-out', async () => {
    store[AUTOFILL_PROFILE_STORAGE_KEY] = ADA;
    await writeAllSitesApproval(true);

    await settleAccountLocalData(null);
    expect(await readAllSitesApproval()).toBe(false);
    expect(await loadAutofillProfile()).toEqual({});

    await settleAccountLocalData('acct_b');
    expect(await readAllSitesApproval()).toBe(false);
    expect(await loadAutofillProfile()).toEqual({});
  });

  it('keeps a profile saved by a person who never signed in', async () => {
    await settleAccountLocalData(null);
    await saveAutofillProfile({ firstName: 'Grace' });

    await settleAccountLocalData(null);
    expect(await loadAutofillProfile()).toEqual({ firstName: 'Grace' });
    expect(await autofillProfileHidden()).toBe(false);
  });

  it('says that a saved profile is hidden only while there is one to give back', async () => {
    await settleAccountLocalData('acct_a');
    await settleAccountLocalData(null);
    expect(await autofillProfileHidden()).toBe(false);

    await settleAccountLocalData('acct_a');
    await saveAutofillProfile(ADA);
    expect(await autofillProfileHidden()).toBe(false);
    await settleAccountLocalData(null);
    expect(await autofillProfileHidden()).toBe(true);
  });

  it('tries again when the erasure failed', async () => {
    await settleAccountLocalData('acct_a');
    await saveAutofillProfile(ADA);
    failNextRemove = true;

    await expect(settleAccountLocalData('acct_b')).rejects.toThrow('storage unavailable');
    await settleAccountLocalData('acct_b');
    expect(store[AUTOFILL_PROFILE_STORAGE_KEY]).toBeUndefined();
  });
});
