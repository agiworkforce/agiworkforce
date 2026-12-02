import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserScopedDb } from '@/lib/server/rls-db';
import { AGENT_ID } from '@/lib/agents/__tests__/agent-fixtures';
import {
  agentContext,
  agentRequest,
  agentScope,
  opened,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type LoggerModule = typeof import('@/lib/logger');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type AgentHomeControlModule = typeof import('@/lib/e2b/agent-home-control');
type CloudHostInspectModule = typeof import('@/lib/device-steps/cloud-host-inspect');

type AgentRouteModule = typeof import('@/lib/agents/agent-route');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  openWrite: vi.fn(),
  plan: vi.fn(),
  allowed: vi.fn(),
  readControl: vi.fn(),
  wake: vi.fn(),
  inspect: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: mocks.warn, error: mocks.warn, info: vi.fn() },
}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentRead: mocks.openRead,
  openAgentWrite: mocks.openWrite,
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
  AGENT_HOME_DISPLAY: ':0',
  agentHomeAvailable: () => true,
  wakeAgentHome: mocks.wake,
  touchAgentHome: vi.fn(async () => undefined),
}));
vi.mock('@/lib/e2b/agent-home-control', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeControlModule>()),
  readAgentHomeControl: mocks.readControl,
}));
vi.mock('@/lib/device-steps/cloud-host-inspect', async (importOriginal) => ({
  ...(await importOriginal<CloudHostInspectModule>()),
  inspectCloudHostPage: mocks.inspect,
}));

const { GET, POST } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/computer/credential`;
const SECRET = 'correct horse battery staple';
const ORIGIN = 'https://accounts.example';

function computerScope(): UserScopedDb {
  const scope = agentScope();
  (scope.db.query as ReturnType<typeof vi.fn>).mockResolvedValue([
    { environment: 'computer', status: 'active' },
  ]);
  return scope;
}

function focusedOn(focused: Record<string, unknown> | null, origin = ORIGIN) {
  return {
    ok: true,
    facts: {
      url: `${origin}/signin`,
      origin,
      title: 'Sign in',
      viewport: { left: 0, top: 87, zoom: 1 },
      pointInViewport: false,
      pointAboveViewport: false,
      pageHasFocus: true,
      target: null,
      focused: focused && {
        tag: 'input',
        type: '',
        role: '',
        autocomplete: '',
        name: '',
        text: '',
        href: null,
        editable: true,
        frameOrigin: null,
        captchaFrame: false,
        form: null,
        ...focused,
      },
      captchaOnPage: false,
      filledPassword: false,
    },
  };
}

describe('/api/custom-agents/[id]/computer/credential', () => {
  const run = vi.fn();
  const write = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    run.mockResolvedValue({ exitCode: 0, stdout: '', stderr: '' });
    write.mockResolvedValue({});
    mocks.openWrite.mockResolvedValue(opened(computerScope()));
    mocks.openRead.mockResolvedValue(opened(computerScope()));
    mocks.plan.mockResolvedValue('max');
    mocks.allowed.mockResolvedValue(true);
    mocks.readControl.mockResolvedValue({
      ok: true,
      control: { holder: 'person', epoch: 3, sinceMs: 0 },
    });
    mocks.wake.mockResolvedValue({
      ok: true,
      sandbox: { sandboxId: 'sbx', commands: { run }, files: { write } },
      created: false,
    });
    mocks.inspect.mockResolvedValue(focusedOn({ type: 'password' }));
  });

  it('types the value into the focused password field from a root-only file, never a command line', async () => {
    const response = await POST(
      agentRequest(PATH, 'POST', { origin: ORIGIN, value: SECRET }),
      agentContext(),
    );

    expect(response.status).toBe(200);
    const [path, value, options] = write.mock.calls[0]!;
    expect(path).toMatch(/^\/root\/\.agi-credential-/);
    expect(value).toBe(SECRET);
    expect(options).toEqual({ user: 'root' });
    for (const [command] of run.mock.calls) {
      expect(command).not.toContain(SECRET);
    }
    expect(run.mock.calls[0]![0]).toContain(`--file ${path}`);
    expect(run.mock.calls[0]![0]).toContain(`shred -u ${path}`);
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain(SECRET);
  });

  it('refuses while the agent holds the computer', async () => {
    mocks.readControl.mockResolvedValue({
      ok: true,
      control: { holder: 'agent', epoch: 4, sinceMs: 0 },
    });
    const response = await POST(
      agentRequest(PATH, 'POST', { origin: ORIGIN, value: SECRET }),
      agentContext(),
    );
    expect(response.status).toBe(409);
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a field that is not a password or code field, and a page that changed origin', async () => {
    mocks.inspect.mockResolvedValue(focusedOn({ type: 'text', name: 'comment' }));
    expect(
      (await POST(agentRequest(PATH, 'POST', { origin: ORIGIN, value: SECRET }), agentContext()))
        .status,
    ).toBe(409);
    mocks.inspect.mockResolvedValue(focusedOn({ type: 'password' }, 'https://evil.example'));
    expect(
      (await POST(agentRequest(PATH, 'POST', { origin: ORIGIN, value: SECRET }), agentContext()))
        .status,
    ).toBe(409);
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a value with a line break, which would submit the form', async () => {
    const response = await POST(
      agentRequest(PATH, 'POST', { origin: ORIGIN, value: `${SECRET}\n` }),
      agentContext(),
    );
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain(SECRET);
  });

  it('shows the form what it would fill before the person types', async () => {
    const response = await GET(agentRequest(PATH), agentContext());
    expect(await response.json()).toEqual({
      target: { ready: true, origin: ORIGIN, field: 'password', reason: null },
    });
  });
});
