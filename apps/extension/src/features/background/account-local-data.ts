import {
  clearAutofillProfile,
  readLocalAccount,
  writeLocalAccount,
} from '../content/autofill/profile-storage';
import { writeAllSitesApproval } from '../computer-use/browserControlConsent';

let settling: Promise<void> = Promise.resolve();

async function settle(signedInAccountId: string | null): Promise<void> {
  const noted = await readLocalAccount();
  if (signedInAccountId === null) {
    if (noted && !noted.signedIn) return;
    await writeAllSitesApproval(false);
    if (!noted) await clearAutofillProfile();
    await writeLocalAccount({ accountId: noted?.accountId ?? null, signedIn: false });
    return;
  }
  if (noted?.accountId && noted.accountId !== signedInAccountId) {
    await writeAllSitesApproval(false);
    await clearAutofillProfile();
  }
  if (noted?.accountId !== signedInAccountId || !noted.signedIn)
    await writeLocalAccount({ accountId: signedInAccountId, signedIn: true });
}

/**
 * The approval to work on websites and the autofill profile belong to one person, so they follow the
 * signed-in account however it changed, a sign-out or switch made on the web included. A sign-out
 * ends the approval and hides the profile, because an expired session reads the same as a sign-out
 * and the person may be back; another account erases it. Data from before any account was noted goes to
 * the account signed in when it is first noted, and is erased when nobody is, because nothing says whose
 * it is. The account is noted last, so a failed erasure is tried again.
 */
export function settleAccountLocalData(signedInAccountId: string | null): Promise<void> {
  const settled = settling.then(() => settle(signedInAccountId));
  settling = settled.catch(() => undefined);
  return settled;
}
