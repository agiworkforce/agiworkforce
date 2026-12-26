import { addCsrfHeaders } from '@/lib/client/csrf';
import { hasClerkSessionCookie } from '@/lib/clerk-session';
import type { ConsentSurface } from '@/lib/consent-purposes';
import { readBrowserGlobalPrivacyControl } from '@/lib/consent-signals';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';

export const ANALYTICS_REQUIRES_CONSENT: boolean = true;

export const COOKIE_CONSENT_STORAGE_KEY = 'cookie-consent';

export const COOKIE_CONSENT_UPDATED_EVENT = 'cookie-consent-updated';

export const COOKIE_CONSENT_OPEN_EVENT = 'cookie-consent-open';

export const COOKIE_PREFERENCES_LABEL = 'Cookie preferences';

// Only a change to the cookie notice re-asks; a privacy-policy edit does not
// change what the banner asks about. The server ledger stamps the privacy
// revision alone and rejects anything else, which is why the posted version
// differs from this one.
export const COOKIE_NOTICE_VERSION = `cookies:${POLICY_LAST_UPDATED.cookies}`;

export const CONSENT_LEDGER_NOTICE_VERSION: string = POLICY_LAST_UPDATED.privacy;

export const ANALYTICS_CONSENT_PURPOSE = 'product_analytics';

const COOKIE_BANNER_SURFACE: ConsentSurface = 'web-cookie-banner';

export interface CookiePreferences {
  necessary: true;
  analytics: boolean;
}

export interface CookieConsentRecord extends CookiePreferences {
  noticeVersion: string;
  decidedAt: string;
  /** Set once an account's consent record holds this choice; from then on that account decides. */
  onAccount?: true;
  /**
   * A workspace turned analytics off, or whether one did could not be read. Not the person's
   * answer, so it is read again until it lifts.
   */
  withheldByWorkspace?: true;
}

export const NECESSARY_ONLY_PREFERENCES: CookiePreferences = {
  necessary: true,
  analytics: false,
};

export const ALL_ACCEPTED_PREFERENCES: CookiePreferences = {
  necessary: true,
  analytics: true,
};

export function parseCookiePreferences(raw: string | null): CookiePreferences | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const analytics = (parsed as Record<string, unknown>)['analytics'];
    if (typeof analytics !== 'boolean') return null;
    return { necessary: true, analytics };
  } catch {
    return null;
  }
}

export function parseCookieConsentRecord(raw: string | null): CookieConsentRecord | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { analytics, noticeVersion, decidedAt, onAccount, withheldByWorkspace } = parsed as Record<
    string,
    unknown
  >;
  if (typeof analytics !== 'boolean') return null;
  if (typeof noticeVersion !== 'string' || typeof decidedAt !== 'string') return null;
  if (Number.isNaN(Date.parse(decidedAt))) return null;
  return {
    necessary: true,
    analytics,
    noticeVersion,
    decidedAt,
    ...(onAccount === true ? { onAccount } : {}),
    ...(withheldByWorkspace === true ? { withheldByWorkspace } : {}),
  };
}

export function isCookieConsentCurrent(record: CookieConsentRecord | null): boolean {
  return record?.noticeVersion === COOKIE_NOTICE_VERSION;
}

let unpersistedRecord: CookieConsentRecord | null = null;

export function readCookieConsentRecord(): CookieConsentRecord | null {
  if (typeof window === 'undefined') return null;
  let stored: CookieConsentRecord | null = null;
  try {
    stored = parseCookieConsentRecord(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY));
  } catch {
    stored = null;
  }
  const pending = unpersistedRecord;
  if (pending && (!stored || Date.parse(pending.decidedAt) >= Date.parse(stored.decidedAt))) {
    return pending;
  }
  return stored;
}

// A browser sending Global Privacy Control has already refused everything that
// is not needed to serve the request, so that answer stands for this browser
// whatever is stored here, and the banner has nothing left to ask.
export function isAnalyticsLockedByOptOutSignal(): boolean {
  return readBrowserGlobalPrivacyControl();
}

function resolvePreferences(preferences: CookiePreferences): CookiePreferences {
  return isAnalyticsLockedByOptOutSignal() ? NECESSARY_ONLY_PREFERENCES : preferences;
}

// A record that carries no version, or a version from a superseded notice,
// cannot prove what was agreed to, so it reads as undecided: analytics stops
// and the banner asks again.
export function readCookiePreferences(): CookiePreferences | null {
  if (isAnalyticsLockedByOptOutSignal()) return NECESSARY_ONLY_PREFERENCES;
  const record = readCookieConsentRecord();
  if (!record || !isCookieConsentCurrent(record)) return null;
  return { necessary: true, analytics: record.analytics };
}

export function buildCookieConsentRecord(
  preferences: CookiePreferences,
  decidedAt: Date = new Date(),
): CookieConsentRecord {
  return {
    necessary: true,
    analytics: preferences.analytics,
    noticeVersion: COOKIE_NOTICE_VERSION,
    decidedAt: decidedAt.toISOString(),
  };
}

export async function recordCookieConsentOnServer(record: CookieConsentRecord): Promise<boolean> {
  // A signed-out visitor has no ledger row to write; asking anyway only leaves a 401 in the
  // console of every sign-in page where the banner is answered.
  if (typeof window === 'undefined' || !hasClerkSessionCookie()) return false;
  try {
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch('/api/consent', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        decisions: [{ purpose: ANALYTICS_CONSENT_PURPOSE, granted: record.analytics }],
        surface: COOKIE_BANNER_SURFACE,
        noticeVersion: CONSENT_LEDGER_NOTICE_VERSION,
      }),
    });
    return response.ok;
  } catch {
    // The request can fail offline. The stored record still governs this browser either way.
    return false;
  }
}

function discardStoredCookieConsentRecord(): void {
  try {
    window.localStorage.removeItem(COOKIE_CONSENT_STORAGE_KEY);
  } catch {
    // Storage that refuses removal refuses reads as well, so no older record can apply.
  }
}

function storeCookieConsentRecord(record: CookieConsentRecord): boolean {
  if (typeof window === 'undefined') return true;
  const preferences: CookiePreferences = { necessary: true, analytics: record.analytics };
  let persisted = true;
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(record));
    unpersistedRecord = null;
  } catch {
    // Storage refused the write (private mode, quota). The decision still
    // governs this page through unpersistedRecord, and the older stored record
    // goes, because falling back to it on this page or after a reload would
    // restore a consent the visitor just withdrew.
    unpersistedRecord = record;
    persisted = false;
    discardStoredCookieConsentRecord();
  }
  window.dispatchEvent(
    new CustomEvent<CookiePreferences>(COOKIE_CONSENT_UPDATED_EVENT, { detail: preferences }),
  );
  return persisted;
}

export function writeCookiePreferences(preferences: CookiePreferences): boolean {
  if (typeof window === 'undefined') return true;
  const record = buildCookieConsentRecord(resolvePreferences(preferences));
  // A grant made under a known workspace block goes to the account alone; the block stays here
  // until the account read below says it has lifted.
  const blocked =
    record.analytics &&
    readCookieConsentRecord()?.withheldByWorkspace === true &&
    hasClerkSessionCookie();
  const persisted = blocked || storeCookieConsentRecord(record);
  void recordChoiceOnAccount(record).then(() =>
    record.analytics ? reconcileCookieConsentWithAccount() : undefined,
  );
  return persisted;
}

async function recordChoiceOnAccount(record: CookieConsentRecord): Promise<void> {
  const recorded = await recordCookieConsentOnServer(record);
  if (!recorded || readCookieConsentRecord()?.decidedAt !== record.decidedAt) return;
  storeCookieConsentRecord({ ...record, onAccount: true });
}

export function retryCookieConsentPersistence(): boolean {
  const pending = unpersistedRecord;
  return pending ? storeCookieConsentRecord(pending) : true;
}

// The consent centre writes its own ledger row through /api/consent, so this
// applies the same decision to the browser the gate reads without posting it
// twice. A grant waits for the workspace's answer and starts nothing without one,
// so analytics never starts under a block; a refusal applies at once.
export async function applyAnalyticsConsentLocally(granted: boolean): Promise<void> {
  if (typeof window === 'undefined') return;
  if (granted && !isAnalyticsLockedByOptOutSignal()) {
    const heldBefore = readCookieConsentRecord()?.decidedAt;
    const decision = await readAccountAnalyticsDecision();
    if (readCookieConsentRecord()?.decidedAt !== heldBefore) return;
    const unread = decision === undefined && hasClerkSessionCookie();
    if (unread && readCookiePreferences()?.analytics) return;
    if (unread || decision?.withheld) {
      storeCookieConsentRecord(buildWorkspaceBlockRecord());
      return;
    }
  }
  storeAccountChoice(granted);
}

function storeAccountChoice(granted: boolean): void {
  const effective = resolvePreferences({ necessary: true, analytics: granted });
  const current = readCookieConsentRecord();
  if (readCookiePreferences()?.analytics === effective.analytics && current?.onAccount) return;
  storeCookieConsentRecord({ ...buildCookieConsentRecord(effective), onAccount: true });
}

function buildWorkspaceBlockRecord(): CookieConsentRecord {
  return { ...buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES), withheldByWorkspace: true };
}

// The person's own refusal already stops analytics here and has to outlive the block.
export function applyWorkspaceAnalyticsBlock(): void {
  if (typeof window === 'undefined') return;
  const record = readCookieConsentRecord();
  if (record && isCookieConsentCurrent(record) && !record.analytics) return;
  storeCookieConsentRecord(buildWorkspaceBlockRecord());
}

const COOKIE_NOTICE_EFFECTIVE_AT = Date.parse(`${POLICY_LAST_UPDATED.cookies}T00:00:00Z`);

export function accountDecisionCoversCookieNotice(recordedAt: string): boolean {
  const decidedAt = Date.parse(recordedAt);
  return Number.isFinite(decidedAt) && decidedAt >= COOKIE_NOTICE_EFFECTIVE_AT;
}

interface AccountAnalyticsDecision {
  granted: boolean;
  recordedAt: string;
  /** A workspace turned analytics off for every member, whatever the account answered. */
  withheld?: true;
}

export function analyticsWithheldByWorkspace(body: { withheldByWorkspace?: unknown }): boolean {
  return (
    Array.isArray(body.withheldByWorkspace) &&
    body.withheldByWorkspace.includes(ANALYTICS_CONSENT_PURPOSE)
  );
}

/** The account's own answer, null when it never gave one, undefined when it cannot be read. */
async function readAccountAnalyticsDecision(): Promise<
  AccountAnalyticsDecision | null | undefined
> {
  if (typeof window === 'undefined' || !hasClerkSessionCookie()) return undefined;
  try {
    const response = await fetch('/api/consent', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return undefined;
    const body = (await response.json()) as { consents?: unknown; withheldByWorkspace?: unknown };
    if (analyticsWithheldByWorkspace(body)) {
      return { granted: false, recordedAt: new Date().toISOString(), withheld: true };
    }
    if (!Array.isArray(body.consents)) return undefined;
    const decision = (body.consents as Array<Record<string, unknown>>).find(
      (row) => row['purpose'] === ANALYTICS_CONSENT_PURPOSE,
    );
    const granted = decision?.['granted'];
    const recordedAt = decision?.['recordedAt'];
    if (typeof granted !== 'boolean' || typeof recordedAt !== 'string') return null;
    return { granted, recordedAt };
  } catch {
    return undefined;
  }
}

// A signed-in visitor who already answered on another browser or device has
// that answer in the account ledger. It stands here too when it was given
// under the current cookie notice, so the banner does not ask again.
export async function readAccountCookieConsent(): Promise<CookieConsentRecord | null> {
  const decision = await readAccountAnalyticsDecision();
  if (decision?.withheld) return buildWorkspaceBlockRecord();
  if (!decision || !accountDecisionCoversCookieNotice(decision.recordedAt)) return null;
  return {
    ...buildCookieConsentRecord(
      resolvePreferences({ necessary: true, analytics: decision.granted }),
      new Date(decision.recordedAt),
    ),
    onAccount: true,
  };
}

/**
 * Brings a choice this browser already holds in line with the signed-in account.
 * A choice made while signed out is recorded on the account unless the account
 * answered later, and a permission never replaces a refusal the account holds,
 * because someone else may have given it on a shared browser. A choice an
 * account already holds is that account's: a later withdrawal is followed here,
 * and permission it gave never passes to the next account, which is asked instead.
 */
export async function reconcileCookieConsentWithAccount(): Promise<void> {
  if (isAnalyticsLockedByOptOutSignal()) return;
  const record = readCookieConsentRecord();
  if (!record || !isCookieConsentCurrent(record)) return;
  if (record.onAccount && !record.analytics) return;

  const decision = await readAccountAnalyticsDecision();
  if (decision === undefined || readCookieConsentRecord()?.decidedAt !== record.decidedAt) return;

  if (decision?.withheld) {
    applyWorkspaceAnalyticsBlock();
    return;
  }
  if (record.onAccount || record.withheldByWorkspace) {
    const answered =
      decision && (!decision.granted || accountDecisionCoversCookieNotice(decision.recordedAt));
    if (answered) storeAccountChoice(decision.granted);
    else forgetCookieConsentRecord();
    return;
  }
  const accountDecides =
    decision &&
    (!decision.granted || Date.parse(decision.recordedAt) >= Date.parse(record.decidedAt));
  if (accountDecides) {
    if (record.analytics || !decision.granted) storeAccountChoice(decision.granted);
    return;
  }
  await recordChoiceOnAccount(record);
}

function forgetCookieConsentRecord(): void {
  unpersistedRecord = null;
  discardStoredCookieConsentRecord();
  window.dispatchEvent(
    new CustomEvent<CookiePreferences>(COOKIE_CONSENT_UPDATED_EVENT, {
      detail: NECESSARY_ONLY_PREFERENCES,
    }),
  );
}

export function adoptAccountCookieConsent(record: CookieConsentRecord): void {
  if (typeof window === 'undefined') return;
  storeCookieConsentRecord(record);
}

export function isAnalyticsAllowed(preferences: CookiePreferences | null): boolean {
  if (!ANALYTICS_REQUIRES_CONSENT) return true;
  return preferences?.analytics === true;
}
