import { createHmac } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { createDatabaseClient } from '@agiworkforce/data-layer';

import { findDevAccountUserId } from '../scripts/dev-accounts/clerk';
import { mintSignInTicketFor } from './qa-capability-harness';
import { completeAgeConfirmation } from './stripe-test-helpers';

/**
 * Personas for the support ecosystem journeys: two isolated customers, a
 * Support-role specialist, a Finance-role specialist and the CEO (platform
 * admin), each signed in through a development-instance sign-in ticket.
 *
 * What staff access needs (lib/server/staff-access.ts), and how each is met:
 * - an active staff_roles row: grantStaffRole writes it in the LOCAL database;
 * - a verified primary email on a domain in AGI_STAFF_EMAIL_DOMAINS: the
 *   dev accounts' +clerk_test addresses are on the dev-account domain, which
 *   the dev server lists for local runs only;
 * - two-factor sign-in on: enrollTotp turns on the authenticator factor through
 *   Clerk's own user API in the browser and keeps the secret in a private
 *   directory outside the repository, so sign-in and step-up can answer it.
 * The CEO is a dev account named in AGI_PLATFORM_ADMIN_USER_IDS.
 *
 * Nothing here creates an account: a persona whose dev account does not exist
 * is reported, and the accounts are provisioned by `pnpm dev:accounts seed`.
 */

export type SupportPersona =
  'customer' | 'customer2' | 'customer-paid-a' | 'customer-paid-b' | 'support' | 'finance' | 'ceo';

/**
 * The dev account each persona signs in as. Override with
 * SUPPORT_HARNESS_<PERSONA>_ACCOUNT (a dev-account name) or
 * SUPPORT_HARNESS_<PERSONA>_USER_ID (a development-instance user id, for a
 * user outside the catalog). Purchases, refunds, cancellations and plan changes
 * run only on the paid personas, whose users exist in no other local database
 * (the Stripe test account is shared, and its events reach every forwarder).
 */
const DEFAULT_ACCOUNT: Readonly<Record<SupportPersona, string | null>> = {
  customer: 'free',
  customer2: 'premium',
  'customer-paid-a': null,
  'customer-paid-b': null,
  support: 'support-specialist',
  finance: 'support-finance',
  ceo: 'max',
};

function envKey(persona: SupportPersona, suffix: 'ACCOUNT' | 'USER_ID'): string {
  return `SUPPORT_HARNESS_${persona.toUpperCase().replace(/-/g, '_')}_${suffix}`;
}

const STAFF_ROLE: Partial<Record<SupportPersona, 'support' | 'finance'>> = {
  support: 'support',
  finance: 'finance',
};

const PRIVATE_DIR_ENV = 'AGI_QA_PRIVATE_DIR';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function personaAccount(persona: SupportPersona): string | null {
  return process.env[envKey(persona, 'ACCOUNT')] ?? DEFAULT_ACCOUNT[persona];
}

function requireClerkSecret(): string {
  const secret = process.env['CLERK_SECRET_KEY'];
  if (!secret) throw new Error('CLERK_SECRET_KEY missing from process.env (.env.local not loaded)');
  if (!secret.startsWith('sk_test_')) {
    throw new Error(
      'The support harness runs only against a Clerk development instance (sk_test_).',
    );
  }
  return secret;
}

/** Where storage states and TOTP secrets go: outside the repository, never committed. */
function privateDir(...parts: string[]): string {
  const root = process.env[PRIVATE_DIR_ENV];
  if (!root)
    throw new Error(`${PRIVATE_DIR_ENV} must name a private directory outside the repository`);
  const dir = join(root, 'support-harness', ...parts);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export async function personaUserId(persona: SupportPersona): Promise<string> {
  const explicit = process.env[envKey(persona, 'USER_ID')];
  if (explicit) return explicit;
  const name = personaAccount(persona);
  if (!name) {
    throw new Error(
      `Persona ${persona} needs ${envKey(persona, 'USER_ID')} (a development user id).`,
    );
  }
  const userId = await findDevAccountUserId(requireClerkSecret(), name);
  if (!userId) {
    throw new Error(
      `No development account named "${name}" for persona ${persona}. Provision it with ` +
        `\`pnpm dev:accounts seed\` or set ${envKey(persona, 'ACCOUNT')} or ${envKey(persona, 'USER_ID')}.`,
    );
  }
  return userId;
}

// --- Staff role in the local database ------------------------------------------

function localDatabaseUrl(): string {
  const url = process.env['DATABASE_URL'] ?? process.env['AGI_DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is not set');
  if (!LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error('grantStaffRole writes only to a local database.');
  }
  return url;
}

/** Grants the persona its staff role in the local database (idempotent). */
export async function grantStaffRole(persona: SupportPersona): Promise<void> {
  const role = STAFF_ROLE[persona];
  if (!role) return;
  const userId = await personaUserId(persona);
  const db = createDatabaseClient({
    provider: 'postgres',
    connectionString: localDatabaseUrl(),
    poolSize: 1,
  });
  try {
    await db.query(
      `insert into public.staff_roles (user_id, role, granted_by)
       select $1, $2, 'support-harness'
        where not exists (
          select 1 from public.staff_roles where user_id = $1 and revoked_at is null)`,
      [userId, role],
    );
  } finally {
    await db.dispose();
  }
}

// --- TOTP ----------------------------------------------------------------------

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(secret: string): Buffer {
  const clean = secret.replace(/=+$/u, '').replace(/\s+/gu, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error('The TOTP secret is not base32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 with the authenticator defaults: SHA-1, 30-second steps, six digits. */
export function totpCode(secret: string, nowMs = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(nowMs / 30_000)));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

function totpSecretPath(persona: SupportPersona): string {
  return join(privateDir('totp'), `${personaAccount(persona) ?? persona}.json`);
}

function readTotpSecret(persona: SupportPersona): string | null {
  const path = totpSecretPath(persona);
  if (!existsSync(path)) return null;
  return (JSON.parse(readFileSync(path, 'utf8')) as { secret: string }).secret;
}

/**
 * Completes the product's own step-up dialog (StepUpDialog) the way a person would:
 * the authenticator code when the persona has one enrolled, otherwise the emailed
 * one-time code, which a Clerk development instance fixes at 424242 for +clerk_test
 * addresses. Returns once the dialog has closed.
 *
 * No dialog appears when the session's last sign-in is still inside the action's
 * freshness window: the server grants the step-up at once. Pass `done`, the state the
 * action reaches when it succeeds, and the helper returns 'not_needed' when that state
 * arrives before any dialog.
 */
export async function completeStepUpDialog(
  page: Page,
  persona: SupportPersona,
  options: { done?: Locator; timeoutMs?: number } = {},
): Promise<'completed' | 'not_needed'> {
  const timeout = options.timeoutMs ?? 120_000;
  const dialog = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('button', { name: 'Cancel' }) });
  // Each wait settles to a value, so the one that loses the race never rejects unhandled.
  const shown = dialog.waitFor({ state: 'visible', timeout }).then(
    () => 'dialog' as const,
    () => 'timeout' as const,
  );
  const reached = options.done
    ? options.done.waitFor({ state: 'visible', timeout }).then(
        () => 'done' as const,
        () => 'timeout' as const,
      )
    : null;
  const first = reached ? await Promise.race([shown, reached]) : await shown;
  if (first === 'done') return 'not_needed';
  if (first === 'timeout') {
    throw new Error('Neither the step-up dialog nor the finished action appeared in time');
  }
  await dialog
    .getByLabel('Preparing the confirmation')
    .waitFor({ state: 'detached', timeout: 30_000 })
    .catch(() => undefined);
  const secret = readTotpSecret(persona);
  const authenticator = dialog.getByLabel('Code from your authenticator app');
  if (secret && (await authenticator.isVisible().catch(() => false))) {
    await authenticator.fill(totpCode(secret));
  } else {
    const emailInstead = dialog.getByRole('button', { name: 'Email me a code instead' });
    if (await emailInstead.isVisible().catch(() => false)) await emailInstead.click();
    const send = dialog.getByRole('button', { name: 'Send code' });
    if (await send.isVisible().catch(() => false)) await send.click();
    const code = dialog.getByLabel(/^Code sent to /);
    await code.waitFor({ state: 'visible', timeout: 30_000 });
    await code.fill('424242');
  }
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
  return 'completed';
}

/**
 * Turns on the authenticator factor for a signed-in staff persona through
 * Clerk's user API and keeps the secret privately. Needs the authenticator
 * factor enabled for the development instance.
 */
export async function enrollTotp(page: Page, persona: SupportPersona): Promise<void> {
  if (readTotpSecret(persona)) return;
  const secret = await page.evaluate(async () => {
    const clerk = (
      window as unknown as {
        Clerk: {
          user: { createTOTP: () => Promise<{ secret?: string }>; twoFactorEnabled: boolean };
        };
      }
    ).Clerk;
    const totp = await clerk.user.createTOTP();
    if (!totp.secret) throw new Error('Clerk returned no TOTP secret');
    return totp.secret;
  });
  writeFileSync(totpSecretPath(persona), JSON.stringify({ secret }), { mode: 0o600 });
  await page.evaluate(async (code) => {
    const clerk = (
      window as unknown as {
        Clerk: {
          user: {
            verifyTOTP: (p: { code: string }) => Promise<unknown>;
            reload: () => Promise<unknown>;
          };
        };
      }
    ).Clerk;
    await clerk.user.verifyTOTP({ code });
    await clerk.user.reload();
  }, totpCode(secret));
}

// --- Sign-in, step-up, contexts --------------------------------------------------

/** Signs the page in as the persona, answering a second-factor challenge with its TOTP. */
export async function signInAsPersona(page: Page, persona: SupportPersona): Promise<string> {
  const userId = await personaUserId(persona);
  const ticket = await mintSignInTicketFor(userId);
  await page.goto('/sign-in', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => Boolean((window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded),
    undefined,
    { timeout: 20_000 },
  );
  const secret = readTotpSecret(persona);
  const status = await page.evaluate(
    async ({ ticket, code }) => {
      type SignIn = {
        status: string;
        createdSessionId?: string | null;
        attemptSecondFactor: (p: { strategy: 'totp'; code: string }) => Promise<SignIn>;
      };
      const clerk = (
        window as unknown as {
          Clerk: {
            client: { signIn: { create: (p: unknown) => Promise<SignIn> } };
            setActive: (p: { session: string }) => Promise<void>;
          };
        }
      ).Clerk;
      let attempt = await clerk.client.signIn.create({ strategy: 'ticket', ticket });
      if (attempt.status === 'needs_second_factor' && code) {
        attempt = await attempt.attemptSecondFactor({ strategy: 'totp', code });
      }
      if (attempt.createdSessionId) await clerk.setActive({ session: attempt.createdSessionId });
      return attempt.status;
    },
    { ticket, code: secret ? totpCode(secret) : null },
  );
  if (status !== 'complete') {
    throw new Error(`Sign-in for persona ${persona} stopped at ${status}`);
  }
  // setActive redirects away from /sign-in; settle on a page that stays put so
  // later calls do not run in a context the redirect destroys.
  await page
    .waitForURL((url) => !url.pathname.startsWith('/sign-in'), { timeout: 20_000 })
    .catch(() => undefined);
  // A persona's first sign-in passes the age and terms steps; the helper
  // returns at once when neither shows.
  await completeAgeConfirmation(page);
  // /settings mounts Clerk in the browser, so it keeps refreshing the short-lived
  // session token; /help and /support do not.
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  return userId;
}

/** A fresh browser context signed in as the persona, its storage state kept privately for scripts. */
export async function openPersonaContext(
  browser: Browser,
  persona: SupportPersona,
  baseURL: string,
): Promise<{ context: BrowserContext; page: Page; userId: string; storageStatePath: string }> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const userId = await signInAsPersona(page, persona);
  const storageStatePath = join(privateDir('storage'), `${persona}.json`);
  await context.storageState({ path: storageStatePath });
  // A signed-in session: readable by its owner only.
  chmodSync(storageStatePath, 0o600);
  return { context, page, userId, storageStatePath };
}

/** A CSRF token bound to the page's session, for API calls made from the page. */
export async function csrfToken(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const response = await fetch('/api/csrf', { credentials: 'include' });
    const body = (await response.json()) as { token?: string; csrfToken?: string };
    const token = body.token ?? body.csrfToken;
    if (!token) throw new Error('No CSRF token');
    return token;
  });
}

/**
 * Re-verifies the persona in this session (TOTP when enrolled, else the
 * development instance's fixed email code for +clerk_test addresses) and asks
 * the server for a step-up grant for `action`. Returns the x-step-up-token value.
 */
export async function stepUp(
  page: Page,
  persona: SupportPersona,
  action: string,
  resourceId?: string,
): Promise<string> {
  const secret = readTotpSecret(persona);
  await page.evaluate(
    async ({ code, emailCode }) => {
      type Verification = {
        status: string;
        supportedFirstFactors?: { strategy: string; emailAddressId?: string }[] | null;
      };
      const session = (
        window as unknown as {
          Clerk: {
            session: {
              startVerification: (p: { level: string }) => Promise<Verification>;
              prepareFirstFactorVerification: (p: unknown) => Promise<Verification>;
              attemptFirstFactorVerification: (p: unknown) => Promise<Verification>;
              attemptSecondFactorVerification: (p: unknown) => Promise<Verification>;
            };
          };
        }
      ).Clerk.session;
      if (code) {
        await session.startVerification({ level: 'second_factor' });
        const done = await session.attemptSecondFactorVerification({ strategy: 'totp', code });
        if (done.status !== 'complete') throw new Error(`Reverification stopped at ${done.status}`);
        return;
      }
      const started = await session.startVerification({ level: 'first_factor' });
      const email = started.supportedFirstFactors?.find((f) => f.strategy === 'email_code');
      if (!email?.emailAddressId) throw new Error('No email code factor to re-verify with');
      await session.prepareFirstFactorVerification({
        strategy: 'email_code',
        emailAddressId: email.emailAddressId,
      });
      const done = await session.attemptFirstFactorVerification({
        strategy: 'email_code',
        code: emailCode,
      });
      if (done.status !== 'complete') throw new Error(`Reverification stopped at ${done.status}`);
    },
    // 424242 is the fixed code a Clerk development instance accepts for +clerk_test addresses.
    { code: secret ? totpCode(secret) : null, emailCode: '424242' },
  );
  const csrf = await csrfToken(page);
  return page.evaluate(
    async ({ action, resourceId, csrf }) => {
      const response = await fetch('/api/auth/step-up', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify(resourceId ? { action, resourceId } : { action }),
      });
      const body = (await response.json()) as { token?: string; grant?: string };
      const token = body.token ?? body.grant;
      if (!response.ok || !token) throw new Error(`Step-up refused: HTTP ${response.status}`);
      return token;
    },
    { action, resourceId: resourceId ?? null, csrf },
  );
}

/** The values the dev server needs for these personas, for the lead to set in .env.local. */
export async function personaEnvironment(): Promise<Record<string, string>> {
  return {
    AGI_STAFF_EMAIL_DOMAINS: 'example.com',
    AGI_PLATFORM_ADMIN_USER_IDS: await personaUserId('ceo'),
  };
}
