import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import type { UserScopedDb } from '@/lib/server/rls-db';
import { AGENT_ID, OWNER } from '@/lib/agents/__tests__/agent-fixtures';
import { generateCsrfToken, resetCsrfCache } from '@/lib/csrf';
import { agentContext, ORGANIZATION_ID } from '@/app/api/custom-agents/__tests__/agent-route-kit';

/**
 * The cloud computer routes reach CSRF through openComputerAgent → openAgentWrite →
 * requireCsrfToken. Nothing on that path is mocked here: only the identity, the bearer
 * verifiers the helper consults, the database, the switch and the sandbox are. test/setup.ts
 * stubs requireCsrfToken to pass for every suite, so this one puts the real helper back.
 */

type CsrfModule = typeof import('@/lib/csrf');

type RateLimitModule = typeof import('@/lib/rate-limit');
type IdentityModule = typeof import('@/lib/server/identity');
type NativeSessionTokenModule = typeof import('@/lib/server/native-session-token');
type DeveloperTokenModule = typeof import('@/lib/server/developer-token');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type AgentHomeControlModule = typeof import('@/lib/e2b/agent-home-control');
type AgentHomeViewModule = typeof import('@/lib/e2b/agent-home-view');
type AgentHomeCredentialModule = typeof import('@/lib/e2b/agent-home-credential');
type RulesServiceModule = typeof import('@/lib/services/agent-computer-rules-service');
type ComputerResumeModule = typeof import('@/lib/agents/agent-computer-resume');

const mocks = vi.hoisted(() => ({
  scopedDb: vi.fn(),
  verifySession: vi.fn(),
  recordAudit: vi.fn(),
  logCsrfFailure: vi.fn(),
  plan: vi.fn(),
  allowed: vi.fn(),
  available: vi.fn(),
  wake: vi.fn(),
  sleep: vi.fn(),
  recreate: vi.fn(),
  status: vi.fn(),
  touch: vi.fn(),
  readControl: vi.fn(),
  setControl: vi.fn(),
  markOwed: vi.fn(),
  settle: vi.fn(),
  clearControl: vi.fn(),
  renewLease: vi.fn(),
  restart: vi.fn(),
  typeCredential: vi.fn(),
  writeRules: vi.fn(),
  resumeWaiting: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', async () => vi.importActual<CsrfModule>('@/lib/csrf'));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: async () => null,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getRequestIdentity: async () => ({ subject: OWNER }),
}));
vi.mock('@/lib/server/native-session-token', async (importOriginal) => ({
  ...(await importOriginal<NativeSessionTokenModule>()),
  verifySessionTokenWithSurfaceProof: mocks.verifySession,
}));
vi.mock('@/lib/server/developer-token', async (importOriginal) => ({
  ...(await importOriginal<DeveloperTokenModule>()),
  verifyDeveloperTokenSignature: () => null,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.scopedDb,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.recordAudit,
  logCsrfFailure: mocks.logCsrfFailure,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: mocks.plan,
}));
vi.mock('@/lib/feature-flags/cloud-computer-gate', () => ({
  readCloudComputerAllowed: mocks.allowed,
}));
vi.mock('@/lib/e2b/agent-home', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeModule>()),
  agentHomeAvailable: mocks.available,
  agentHomeStatus: mocks.status,
  wakeAgentHome: mocks.wake,
  sleepAgentHome: mocks.sleep,
  recreateAgentHome: mocks.recreate,
  touchAgentHome: mocks.touch,
}));
vi.mock('@/lib/e2b/agent-home-control', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeControlModule>()),
  readAgentHomeControl: mocks.readControl,
  setAgentHomeControl: mocks.setControl,
  markContinuationOwed: mocks.markOwed,
  settleOwedContinuation: mocks.settle,
  clearAgentHomeControl: mocks.clearControl,
  renewControlLease: mocks.renewLease,
}));
vi.mock('@/lib/e2b/agent-home-view', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeViewModule>()),
  restartAgentHomeStream: mocks.restart,
}));
vi.mock('@/lib/e2b/agent-home-credential', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeCredentialModule>()),
  typeCredentialIntoAgentHome: mocks.typeCredential,
}));
vi.mock('@/lib/services/agent-computer-rules-service', async (importOriginal) => ({
  ...(await importOriginal<RulesServiceModule>()),
  writeAgentComputerRules: mocks.writeRules,
}));
vi.mock('@/lib/agents/agent-computer-resume', async (importOriginal) => ({
  ...(await importOriginal<ComputerResumeModule>()),
  resumeWaitingRun: mocks.resumeWaiting,
}));

const root = await import('./route');
const control = await import('./control/route');
const credential = await import('./credential/route');
const rules = await import('./rules/route');
const view = await import('./view/route');

const ORIGINAL_SECRET = process.env['CSRF_SECRET'];
const BEARER = `Bearer ${'s'.repeat(40)}`;
const SECRET_VALUE = 'correct horse battery staple';

type Handler = (
  request: NextRequest,
  context: ReturnType<typeof agentContext>,
) => Promise<Response>;

interface MutatingRoute {
  name: string;
  leaf: string;
  method: 'POST' | 'PUT';
  handler: Handler;
  body: unknown;
  status: string;
  /** The side effect that must not happen when the request is refused. */
  effect: ReturnType<typeof vi.fn>;
}

const ROUTES: MutatingRoute[] = [
  {
    name: 'computer (sleep)',
    leaf: '',
    method: 'POST',
    handler: root.POST as Handler,
    body: { action: 'sleep' },
    status: 'paused',
    effect: mocks.sleep,
  },
  {
    name: 'control (take)',
    leaf: '/control',
    method: 'POST',
    handler: control.POST as Handler,
    body: { action: 'take' },
    status: 'control_taken',
    effect: mocks.setControl,
  },
  {
    name: 'credential',
    leaf: '/credential',
    method: 'POST',
    handler: credential.POST as Handler,
    body: { origin: 'https://accounts.example.com/signin', value: SECRET_VALUE },
    status: 'credential_typed',
    effect: mocks.typeCredential,
  },
  {
    name: 'rules',
    leaf: '/rules',
    method: 'PUT',
    handler: rules.PUT as Handler,
    body: { rules: { purchase: 'never' } },
    status: 'rules_replaced',
    effect: mocks.writeRules,
  },
  {
    name: 'view',
    leaf: '/view',
    method: 'POST',
    handler: view.POST as Handler,
    body: {},
    status: 'view_opened',
    effect: mocks.wake,
  },
];

function request(route: MutatingRoute, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(
    `https://agiworkforce.test/api/custom-agents/${AGENT_ID}/computer${route.leaf}`,
    {
      method: route.method,
      body: JSON.stringify(route.body),
      headers: { 'Content-Type': 'application/json', ...headers },
    },
  );
}

function scope(): UserScopedDb {
  return {
    db: { query: vi.fn(async () => [{ environment: 'computer', status: 'active' }]) },
    userId: OWNER,
    organizationId: ORGANIZATION_ID,
  } as unknown as UserScopedDb;
}

describe('cloud computer routes: CSRF, audit and the switch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['CSRF_SECRET'] = 'qF7T3vJL92zXp8MeB6sNcW1uHk5RyG4DaPoZ';
    resetCsrfCache();
    mocks.scopedDb.mockImplementation(async () => scope());
    mocks.verifySession.mockResolvedValue(false);
    mocks.plan.mockResolvedValue('max');
    mocks.allowed.mockResolvedValue(true);
    mocks.available.mockReturnValue(true);
    mocks.status.mockResolvedValue({ state: 'paused' });
    mocks.sleep.mockResolvedValue(true);
    mocks.wake.mockResolvedValue({ ok: true, sandbox: { sandboxId: 'sbx' }, created: false });
    mocks.readControl.mockResolvedValue({
      ok: true,
      control: { holder: 'person', epoch: 4, sinceMs: 0 },
    });
    mocks.setControl.mockResolvedValue({ holder: 'person', epoch: 5, sinceMs: 1 });
    mocks.markOwed.mockResolvedValue(true);
    mocks.resumeWaiting.mockResolvedValue('none');
    mocks.restart.mockResolvedValue({
      ok: true,
      stream: { websocketUrl: 'wss://6080-sbx.e2b.app/websockify', password: 'p', viewOnly: false },
    });
    mocks.typeCredential.mockResolvedValue({ ok: true });
    mocks.writeRules.mockResolvedValue({ purchase: 'never' });
  });

  afterAll(() => {
    if (ORIGINAL_SECRET === undefined) delete process.env['CSRF_SECRET'];
    else process.env['CSRF_SECRET'] = ORIGINAL_SECRET;
    resetCsrfCache();
  });

  describe.each(ROUTES)('$name', (route) => {
    it('refuses a cookie request with no CSRF token before touching the computer', async () => {
      const response = await route.handler(request(route), agentContext());

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'CSRF_VALIDATION_FAILED' });
      expect(mocks.logCsrfFailure).toHaveBeenCalledTimes(1);
      expect(mocks.scopedDb).not.toHaveBeenCalled();
      expect(route.effect).not.toHaveBeenCalled();
      expect(mocks.recordAudit).not.toHaveBeenCalled();
    });

    it('refuses a cross-site request carrying a token minted for another session', async () => {
      const response = await route.handler(
        request(route, {
          Origin: 'https://attacker.example',
          'Sec-Fetch-Site': 'cross-site',
          Cookie: '__session=victim',
          'x-csrf-token': generateCsrfToken('user_attacker'),
        }),
        agentContext(),
      );

      expect(response.status).toBe(403);
      expect(route.effect).not.toHaveBeenCalled();
      expect(mocks.recordAudit).not.toHaveBeenCalled();
    });

    it('refuses an invalid bearer without a token, since it falls through to the token check', async () => {
      const response = await route.handler(
        request(route, { Authorization: BEARER }),
        agentContext(),
      );

      expect(response.status).toBe(403);
      expect(mocks.verifySession).toHaveBeenCalled();
      expect(route.effect).not.toHaveBeenCalled();
    });

    it('admits a verified bearer caller without a CSRF token and records the action', async () => {
      mocks.verifySession.mockResolvedValue(true);
      const response = await route.handler(
        request(route, { Authorization: BEARER }),
        agentContext(),
      );

      expect(response.status).toBe(200);
      expect(route.effect).toHaveBeenCalled();
      expect(mocks.recordAudit).toHaveBeenCalledTimes(1);
    });

    it('admits the cookie caller with its own token and writes the audit record', async () => {
      const response = await route.handler(
        request(route, { 'x-csrf-token': generateCsrfToken(OWNER) }),
        agentContext(),
      );

      expect(response.status).toBe(200);
      expect(mocks.recordAudit).toHaveBeenCalledTimes(1);
      const event = mocks.recordAudit.mock.calls[0]![0];
      expect(event).toMatchObject({
        userId: OWNER,
        organizationId: ORGANIZATION_ID,
        eventType: 'agent_computer_changed',
        detail: {
          resourceType: 'agent_computer',
          resourceId: AGENT_ID,
          status: route.status,
        },
      });
      expect(JSON.stringify(event.detail)).not.toContain(SECRET_VALUE);
    });

    it('refuses while the cloud computer switch is off for the account', async () => {
      mocks.allowed.mockResolvedValue(false);
      const response = await route.handler(
        request(route, { 'x-csrf-token': generateCsrfToken(OWNER) }),
        agentContext(),
      );

      expect(response.status).toBe(403);
      expect(route.effect).not.toHaveBeenCalled();
      expect(mocks.wake).not.toHaveBeenCalled();
      expect(mocks.recordAudit).not.toHaveBeenCalled();
    });

    it('refuses while the deployment has no cloud computer configured', async () => {
      mocks.available.mockReturnValue(false);
      const response = await route.handler(
        request(route, { 'x-csrf-token': generateCsrfToken(OWNER) }),
        agentContext(),
      );

      expect(response.status).toBe(503);
      expect(route.effect).not.toHaveBeenCalled();
      expect(mocks.recordAudit).not.toHaveBeenCalled();
    });
  });

  it('records the origin of a typed credential, never its value, and a failed typing too', async () => {
    mocks.typeCredential.mockResolvedValue({ ok: false, message: 'No password field is focused.' });
    const route = ROUTES.find((entry) => entry.name === 'credential')!;
    const response = await route.handler(
      request(route, { 'x-csrf-token': generateCsrfToken(OWNER) }),
      agentContext(),
    );

    expect(response.status).toBe(409);
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failure',
        detail: expect.objectContaining({ source: 'https://accounts.example.com' }),
      }),
    );
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain(SECRET_VALUE);
  });

  it('records a take-over even when the computer then fails to wake', async () => {
    mocks.wake.mockResolvedValue({ ok: false, message: 'The cloud computer could not start.' });
    const route = ROUTES.find((entry) => entry.name === 'control (take)')!;
    const response = await route.handler(
      request(route, { 'x-csrf-token': generateCsrfToken(OWNER) }),
      agentContext(),
    );

    expect(response.status).toBe(503);
    expect(mocks.setControl).toHaveBeenCalled();
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'agent_computer_changed',
        detail: expect.objectContaining({ status: 'control_taken' }),
      }),
    );
    expect(mocks.recordAudit.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.wake.mock.invocationCallOrder[0]!,
    );
  });

  it('does not record the keep-alive wake the open view sends on a timer', async () => {
    const route: MutatingRoute = { ...ROUTES[0]!, body: { action: 'wake' } };
    const response = await route.handler(
      request(route, { 'x-csrf-token': generateCsrfToken(OWNER) }),
      agentContext(),
    );

    expect(response.status).toBe(200);
    expect(mocks.wake).toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });
});
