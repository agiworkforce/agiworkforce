import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const API_ROOT = path.resolve(import.meta.dirname, '../../app/api');
const WORKSPACE_CALLER = path.resolve(
  import.meta.dirname,
  '../../lib/server/service-principals/caller.ts',
);

const MUTATING =
  /export\s+(?:const|(?:async\s+)?function)\s+(POST|PUT|PATCH|DELETE)\b|export\s*\{[^}]*\b(?:POST|PUT|PATCH|DELETE)\b[^}]*\}/;
const REEXPORT = /export\s*\{[^}]*\b(?:POST|PUT|PATCH|DELETE)\b[^}]*\}\s*from\s*'(\.[^']+)'/;
const COOKIE_AUTH = /getClerkAuthUser\s*\(|getRequestIdentity\s*\(/;
const CSRF = /requireCsrfToken|withCsrf|requireCsrfUnlessWorkspaceApiKey\s*\(/;
const RETIRED = /ENDPOINT_RETIRED|status:\s*410|retiredManagedExecutionResponse\s*\(/;

const WEB_ROOT = path.resolve(import.meta.dirname, '../..');

/**
 * Shared route openers that run requireCsrfToken before handing a route its
 * user-scoped database. A route counts as CSRF-checked through one of these only
 * while the opener's own body still makes that call, which the last test pins.
 * openComputerAgent counts only in its 'write' mode, which opens through
 * openAgentWrite, pinned here too.
 */
const CSRF_OPENERS: ReadonlyArray<{
  file: string;
  name: string;
  call: RegExp;
  check: RegExp;
}> = [
  {
    file: 'lib/server/account-deletion-cancellation.ts',
    name: 'handleAccountDeletionCancellation',
    call: /\bhandleAccountDeletionCancellation\s*\(\s*request\s*,\s*\{\s*kind:\s*'(?:legacy|required-pair)'\s*\}\s*\)/,
    check:
      /^\s*const rateLimitResponse = await withRateLimit\(request, 'account-deletion-cancel'\);\s*if \(rateLimitResponse\) return rateLimitResponse;\s*const csrfError = await requireCsrfToken\(request\);\s*if \(csrfError\) \{\s*return csrfError as NextResponse;\s*\}/,
  },
  {
    file: 'lib/agents/agent-route.ts',
    name: 'openAgentWrite',
    call: /\bopenAgentWrite\s*\(/,
    check: /^\s*const csrfError = await requireCsrfToken\(request\);\s*if \(csrfError\) return/,
  },
  {
    file: 'lib/agents/computer-route.ts',
    name: 'openComputerAgent',
    call: /\bopenComputerAgent\s*\(\s*request\s*,\s*context\s*,\s*'write'\s*\)/,
    check:
      /^\s*const agentId = await readAgentId\(context\);\s*const opened =\s*mode === 'write' \? await openAgentWrite\(request\) : await openAgentRead\(request\);\s*if \('limited' in opened\) return opened;/,
  },
  {
    file: 'lib/developers/prompt-route.ts',
    name: 'openPromptWrite',
    call: /\bopenPromptWrite\s*\(/,
    check: /^\s*const csrfError = await requireCsrfToken\(request\);\s*if \(csrfError\) return/,
  },
  {
    file: 'features/security-scan/server/route-access.ts',
    name: 'securityScanRouteContext',
    call: /\bsecurityScanRouteContext\s*\(\s*request\s*,\s*\w+\s*,\s*\{\s*mutation:\s*true\s*\}\s*\)/,
    check:
      /if \(options\.mutation\) \{\s*const csrfError = await requireCsrfToken\(request, userId\);\s*if \(csrfError\) return/,
  },
  {
    file: 'app/api/support/staff/desk-http.ts',
    name: 'requireDeskActor',
    call: /\brequireDeskActor\s*\(\s*request\s*,\s*\{[^}]*\bwrite:\s*true\b/,
    check:
      /if \(options\.write\) \{\s*const csrf = await requireCsrfToken\(request\);\s*if \(csrf\) return csrf;/,
  },
  {
    file: 'lib/ads/route-gate.ts',
    name: 'openAdsRoute',
    call: /\bopenAdsRoute\s*\(\s*request\s*,\s*\{[^}]*\bmutating:\s*true\b/,
    check:
      /const preflight = async \(\): Promise<Response \| null> => \{\s*if \(options\.mutating\) \{\s*const csrf = await requireCsrfToken\(request\);\s*if \(csrf\) return csrf;\s*\}[\s\S]*if \(switchesPresent\) \{\s*const refused = await preflight\(\);[\s\S]*if \(!switchesPresent\) \{\s*const refused = await preflight\(\);/,
  },
];

function checksCsrf(src: string): boolean {
  return CSRF.test(src) || CSRF_OPENERS.some((opener) => opener.call.test(src));
}

const EXEMPT: Record<string, string> = {
  'stripe-webhook/route.ts':
    'Stripe signs the payload; there is no cookie principal and no browser involved.',
  'llm/v1/chat/completions/approve/route.ts':
    'runAuthGate rejects any request without a Bearer header, so a browser cannot drive it.',
  'uploads/local-project-knowledge/route.ts':
    "The bearer here is the signed `?token=`, not the cookie. verifyLocalUploadToken checks an HMAC over claims that BIND the upload to the cookie-derived userId, and additionally pins content-type, byte count and expiry; the nonce is written with the `wx` flag so a token is single-use. A cross-site page cannot mint one, the only issuer is /api/uploads/presign, which is itself cookie-authenticated AND CSRF-checked, and the whole handler throws notFound unless NODE_ENV === 'development'.",
  'voice/transcribe/route.ts':
    'The local wrapper delegates to transcriptionsHandler, which requires CSRF before resolving the Clerk principal; this file only adds the dictation capability admission check.',
  'usage/estimate/route.ts':
    'Read-only: it prices the posted chat completions body and writes nothing, so a forged request changes no state; POST only carries the body a GET cannot.',
  'auth/device/code/route.ts':
    'Two handlers, two principals. The cookie-authenticated one is the GET lookup, whose only write marks an ALREADY-expired code as expired, idempotent housekeeping an attacker gains nothing from. The POST is unauthenticated RFC 8628 device-code creation with no cookie principal at all.',
};

const COOKIE_RESOLVER = /getClerkAuthUser\s*\(|getRequestIdentity\s*\(|getUserScopedDb\s*\(/;
const BEARER_GATE = /runAuthGate\s*\(/;

/**
 * Routes that change state without a CSRF token because no cookie can act as
 * their principal. Each names the call that establishes who is asking; the
 * call has to be in the file, so deleting the check fails here.
 */
const NON_COOKIE_PRINCIPAL: Record<string, { call: RegExp; reason: string }> = {
  'mobile/intent/ask/route.ts': {
    call: /resolveMobileIntentToken\s*\(/,
    reason:
      'The principal is a dedicated Ask from Siri bearer token, resolved by its hash only while unexpired and unrevoked. Missing bearer credentials are refused before answering, regardless of session cookies.',
  },
  'auth/device/refresh/route.ts': {
    call: /hashDeviceRefreshToken\s*\(/,
    reason: 'The principal is the device refresh token in the body, matched by its hash.',
  },
  'auth/desktop/redeem/route.ts': {
    call: /redeemDesktopSignInGrant\s*\(/,
    reason:
      'The principal is the one-time sign-in code with its PKCE verifier in the body, consumed ' +
      'only when both match an unexpired grant; no session is read.',
  },
  'auth/device/token/route.ts': {
    call: /\bdevice_code\b/,
    reason: 'RFC 8628 polling: the principal is the unguessable device code in the body.',
  },
  'code/sessions/[sessionId]/provider-proxy/[...path]/route.ts': {
    call: /verifyProviderProxyToken\s*\(/,
    reason: 'A sandbox presents a signed provider proxy token as its bearer, never a cookie.',
  },
  'email/unsubscribe/route.ts': {
    call: /unsubscribeFromMarketingEmail\s*\(/,
    reason:
      'RFC 8058 one-click unsubscribe: the principal is the HMAC-signed, expiring token in the link, which can only withdraw marketing email consent for the account it names; no session is read.',
  },
  'github/webhook/route.ts': {
    call: /verifyGitHubWebhookSignature\s*\(/,
    reason: 'GitHub signs the payload; there is no browser and no cookie principal.',
  },
  'llm/v1/chat/completions/resume-caller/route.ts': {
    call: BEARER_GATE,
    reason: 'runAuthGate refuses any request without a Bearer header before identity resolves.',
  },
  'llm/v1/chat/completions/resume-device/route.ts': {
    call: BEARER_GATE,
    reason: 'runAuthGate refuses any request without a Bearer header before identity resolves.',
  },
  'improvement/runner/claim/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'improvement/runner/deployments/[deploymentId]/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'improvement/runner/history/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'improvement/runner/observations/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'improvement/runner/tasks/[taskId]/finish/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'improvement/runner/tasks/[taskId]/heartbeat/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'improvement/runner/tasks/[taskId]/steps/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'improvement/runner/watch/route.ts': {
    call: /assertRunner\s*\(/,
    reason:
      'The engineering runner authenticates with IMPROVEMENT_RUNNER_TOKEN as its Bearer token.',
  },
  'llm/v1/chat/completions/resume-input/route.ts': {
    call: BEARER_GATE,
    reason: 'runAuthGate refuses any request without a Bearer header before identity resolves.',
  },
  'llm/v1/chat/completions/route.ts': {
    call: BEARER_GATE,
    reason: 'runAuthGate refuses any request without a Bearer header before identity resolves.',
  },
  'llm/v1/chat/completions/runs/[runId]/resume/route.ts': {
    call: BEARER_GATE,
    reason: 'runAuthGate refuses any request without a Bearer header before identity resolves.',
  },
  'llm/v1/route/preview/route.ts': {
    call: BEARER_GATE,
    reason: 'runAuthGate refuses any request without a Bearer header before identity resolves.',
  },
  'media/video/openrouter-webhook/route.ts': {
    call: /verifyOpenRouterVideoWebhook\s*\(/,
    reason: 'The provider signs the callback; no user session is involved.',
  },
  'mobile/iap/apple-notifications/route.ts': {
    call: /verifyAppleStoreNotification\s*\(/,
    reason: 'Apple signs the server notification; no user session is involved.',
  },
  'mobile/iap/google-notifications/route.ts': {
    call: /verifyGooglePubSubPushIdentity\s*\(/,
    reason: 'Google Pub/Sub presents a signed push identity token; no user session is involved.',
  },
  'pair/standing/route.ts': {
    call: /isRelayCaller\s*\(/,
    reason:
      'Only the Remote Control relay calls this, with the shared SIGNALING_INTERNAL_SECRET as its Bearer token; no user session is read.',
  },
  'scim/v2/Groups/[groupId]/route.ts': {
    call: /withScim\s*\(/,
    reason: 'The identity provider authenticates with its SCIM bearer token.',
  },
  'scim/v2/Groups/route.ts': {
    call: /withScim\s*\(/,
    reason: 'The identity provider authenticates with its SCIM bearer token.',
  },
  'scim/v2/Users/[userId]/route.ts': {
    call: /withScim\s*\(/,
    reason: 'The identity provider authenticates with its SCIM bearer token.',
  },
  'scim/v2/Users/route.ts': {
    call: /withScim\s*\(/,
    reason: 'The identity provider authenticates with its SCIM bearer token.',
  },
  'trial/cancel/route.ts': {
    call: /cancelTrialFromLink\s*\(/,
    reason:
      'The principal is the HMAC-signed cancel link from the trial reminder email in the body; no session is read.',
  },
  'webhooks/connectors/[triggerId]/route.ts': {
    call: /verifyConnectorTriggerSignature\s*\(/,
    reason: 'The sender signs the trigger payload with the trigger secret.',
  },
  'webhooks/gmail/route.ts': {
    call: /verifyGooglePubSubPushIdentity\s*\(/,
    reason: 'Google Pub/Sub presents a signed push identity token; no user session is involved.',
  },
  'webhooks/google-calendar/route.ts': {
    call: /verifyGoogleCalendarChannelToken\s*\(/,
    reason: 'Google echoes the channel token this app issued for the watch.',
  },
  'webhooks/slack-interactions/route.ts': {
    call: /verifySlackSignature\s*\(/,
    reason:
      'Slack signs the interaction payload with the app signing secret; only the Slack user who started the run, linked to its account, can decide it, and no session is read.',
  },
  'webhooks/slack/route.ts': {
    call: /verifySlackSignature\s*\(/,
    reason: 'Slack signs the request with the app signing secret.',
  },
};

function handlerSource(file: string): string {
  const src = fs.readFileSync(file, 'utf8');
  const target = REEXPORT.exec(src)?.[1];
  if (!target) return src;
  const resolved = path.resolve(
    path.dirname(file),
    target.endsWith('.ts') ? target : `${target}.ts`,
  );
  return `${src}\n${fs.readFileSync(resolved, 'utf8')}`;
}

function routeFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) routeFiles(full, acc);
    else if (entry.name === 'route.ts') acc.push(full);
  }
  return acc;
}

describe('CSRF coverage on state-changing routes', () => {
  const files = routeFiles(API_ROOT);

  it('finds the API routes, so a directory move cannot silently empty this check', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('every cookie-authenticated mutating route verifies a CSRF token', () => {
    const offenders: string[] = [];

    for (const file of files) {
      const rel = path.relative(API_ROOT, file);
      const src = handlerSource(file);

      if (!MUTATING.test(src)) continue;
      if (!COOKIE_AUTH.test(src)) continue;
      if (RETIRED.test(src)) continue;
      if (rel in EXEMPT) continue;
      if (checksCsrf(src)) continue;

      offenders.push(rel);
    }

    expect(
      offenders,
      `these routes change state, authenticate via a Clerk session COOKIE, and verify no ` +
        `CSRF token, an attacker's page can drive them with the victim's cookies:\n  ` +
        `${offenders.join('\n  ')}\n\nAdd requireCsrfToken, or record a structural reason in EXEMPT.`,
    ).toEqual([]);
  });

  it('every mutating route verifies a CSRF token or has no cookie principal at all', () => {
    const unaccounted: string[] = [];
    const principalMissing: string[] = [];
    const cookieWithoutBearerGate: string[] = [];

    for (const file of files) {
      const rel = path.relative(API_ROOT, file).split(path.sep).join('/');
      const src = handlerSource(file);

      if (!MUTATING.test(src)) continue;
      if (checksCsrf(src) || RETIRED.test(src) || rel in EXEMPT) continue;

      const principal = NON_COOKIE_PRINCIPAL[rel];
      if (!principal) {
        unaccounted.push(rel);
        continue;
      }
      if (!principal.call.test(src)) principalMissing.push(rel);
      if (COOKIE_RESOLVER.test(src) && !BEARER_GATE.test(src)) cookieWithoutBearerGate.push(rel);
    }

    expect(
      unaccounted,
      'these routes change state with no CSRF check and no recorded non-cookie principal',
    ).toEqual([]);
    expect(principalMissing, 'the principal these routes are recorded under is gone').toEqual([]);
    expect(
      cookieWithoutBearerGate,
      'these routes resolve a cookie principal without first requiring a Bearer header',
    ).toEqual([]);
  });

  it('keeps the non-cookie principal list to routes that exist and still need it', () => {
    for (const rel of Object.keys(NON_COOKIE_PRINCIPAL)) {
      const full = path.join(API_ROOT, rel);
      expect(fs.existsSync(full), `stale principal entry: ${rel}`).toBe(true);
      const src = fs.readFileSync(full, 'utf8');
      expect(checksCsrf(src), `${rel} now checks CSRF; drop its principal entry`).toBe(false);
    }
  });

  it('counts the workspace API key form only while it still checks the cookie path', () => {
    const caller = fs.readFileSync(WORKSPACE_CALLER, 'utf8');
    const at = caller.indexOf('export async function requireCsrfUnlessWorkspaceApiKey');

    expect(at).toBeGreaterThan(-1);
    expect(caller.slice(at, at + 240)).toMatch(
      /presentsWorkspaceApiKey\(request\)\s*\?\s*null\s*:\s*requireCsrfToken\(request\)/,
    );
  });

  it('opens every mutating ads handler with the CSRF check switched on', () => {
    const adsRoot = path.join(API_ROOT, 'ads');
    const routes = (fs.readdirSync(adsRoot, { recursive: true }) as string[]).filter((file) =>
      file.endsWith('route.ts'),
    );
    let checked = 0;
    for (const route of routes) {
      const src = fs.readFileSync(path.join(adsRoot, route), 'utf8');
      const exported = src.matchAll(
        /export const (?:POST|PUT|PATCH|DELETE) = withErrorHandler\((\w+)\)/g,
      );
      for (const [, handler] of exported) {
        const at = src.indexOf(`async function ${handler}(`);
        expect(at, `${handler} is not declared in ads/${route}`).toBeGreaterThan(-1);
        expect(
          src.slice(at, src.indexOf('\n}\n', at)),
          `${handler} in ads/${route} opens without the CSRF check`,
        ).toMatch(/\bopenAdsRoute\s*\(\s*request\s*,\s*\{[^}]*\bmutating:\s*true\b/);
        checked += 1;
      }
      expect(src, `ads/${route} exports a mutating method this test cannot read`).not.toMatch(
        /export\s+(?:async\s+)?function\s+(?:POST|PUT|PATCH|DELETE)\b/,
      );
    }
    expect(checked).toBeGreaterThanOrEqual(4);
  });

  it('counts a shared route opener only while it still requires the CSRF token first', () => {
    for (const opener of CSRF_OPENERS) {
      const src = fs.readFileSync(path.join(WEB_ROOT, opener.file), 'utf8');
      const at = src.indexOf(`export async function ${opener.name}(`);
      expect(at, `${opener.name} is gone from ${opener.file}`).toBeGreaterThan(-1);
      const end = src.indexOf('\n}\n', at);
      const body = src.slice(src.indexOf(' {\n', src.indexOf('): Promise<', at)) + 2, end);
      expect(body, `${opener.name} no longer refuses a request without a CSRF token`).toMatch(
        opener.check,
      );
    }
  });

  it.each(['cancel', 'cancel-schedule'])(
    'includes account deletion %s in the shared-gate scan',
    (route) => {
      const src = fs.readFileSync(
        path.join(API_ROOT, 'user/delete-account', route, 'route.ts'),
        'utf8',
      );
      expect(src).toContain(
        `export async function ${route === 'cancel-schedule' ? 'PUT' : 'POST'}(`,
      );
      expect(MUTATING.test(src)).toBe(true);
      expect(src).toContain("from '@/lib/server/account-deletion-cancellation'");
      expect(checksCsrf(src)).toBe(true);
      const opener = CSRF_OPENERS.find(
        (entry) => entry.name === 'handleAccountDeletionCancellation',
      );
      expect(opener).toBeDefined();
      expect(opener!.call.test(src)).toBe(true);
    },
  );

  it('reads a synchronous handler and a re-exported handler as state-changing', () => {
    expect(MUTATING.test('export function POST(request: NextRequest) {')).toBe(true);
    expect(MUTATING.test("export { POST } from '../other/route';")).toBe(true);
    expect(MUTATING.test('export function GET(request: NextRequest) {')).toBe(false);

    const alias = files.find(
      (file) =>
        path.relative(API_ROOT, file).split(path.sep).join('/') === 'content-report/route.ts',
    );
    expect(alias, 'content-report/route.ts is the re-export this check is pinned to').toBeDefined();
    const own = fs.readFileSync(alias!, 'utf8');
    expect(checksCsrf(own)).toBe(false);
    expect(checksCsrf(handlerSource(alias!))).toBe(true);
  });

  it('keeps the exemption list honest', () => {
    for (const [rel, reason] of Object.entries(EXEMPT)) {
      const full = path.join(API_ROOT, rel);
      expect(fs.existsSync(full), `stale CSRF exemption: ${rel}`).toBe(true);
      expect(reason.length, `exemption for ${rel} needs a real reason`).toBeGreaterThan(30);
    }
  });
});
