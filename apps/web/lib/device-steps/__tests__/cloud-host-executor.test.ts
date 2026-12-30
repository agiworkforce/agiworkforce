import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/e2b/agent-home', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeModule>()),
  AGENT_HOME_DISPLAY: ':0',
  AGENT_HOME_SCREEN: { width: 1280, height: 800 },
  touchAgentHome: vi.fn(),
  wakeAgentHome: vi.fn(),
  agentHomeAvailable: () => true,
}));
vi.mock('@/lib/e2b/agent-home-control', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeControlModule>()),
  readAgentHomeControl: vi.fn(),
}));
vi.mock('@/lib/feature-flags/cloud-computer-gate', () => ({ readCloudComputerAllowed: vi.fn() }));

import type { AgentHomeSandbox } from '@/lib/e2b/agent-home';
import type { AgentHomeControl } from '@/lib/e2b/agent-home-control';

import type { CloudHostDeclaration } from '../cloud-host';
import type { PageInspection } from '../cloud-host-inspect';
import {
  executeCloudHostStep as executeStep,
  homePath,
  PERSON_HOLDS_CONTROL_MESSAGE,
  shellQuote,
  xKeyCombo,
  type CloudHostStepDeps,
} from '../cloud-host-executor';

type LoggerModule = typeof import('@/lib/logger');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type AgentHomeControlModule = typeof import('@/lib/e2b/agent-home-control');

const HOST: CloudHostDeclaration = {
  userId: 'user-1',
  agentId: 'agent-1',
  conversationId: '00000000-0000-4000-8000-000000000001',
  planTier: 'max',
  rules: {},
};

const SAFETY = {
  toolApprovalPolicy: 'auto_approve_read_only' as const,
  textMayReachSite: () => true,
};

function executeCloudHostStep(
  host: CloudHostDeclaration,
  call: { qualifiedName: string; args: Record<string, unknown> },
  stepDeps: CloudHostStepDeps,
) {
  return executeStep(host, call, stepDeps, SAFETY);
}

function pageWith(target: Record<string, unknown> | null): PageInspection {
  const element = target && {
    tag: 'div',
    type: '',
    role: '',
    autocomplete: '',
    name: '',
    text: '',
    href: null,
    editable: false,
    frameOrigin: null,
    captchaFrame: false,
    form: null,
    ...target,
  };
  return {
    ok: true,
    facts: {
      url: 'https://shop.example/cart',
      origin: 'https://shop.example',
      title: 'Cart',
      viewport: { left: 0, top: 87, zoom: 1 },
      pointInViewport: true,
      pointAboveViewport: false,
      pageHasFocus: true,
      target: element as never,
      focused: element as never,
      captchaOnPage: false,
      filledPassword: false,
    },
  };
}

const ORDINARY_PAGE = pageWith({ tag: 'div', text: 'Results' });

function fakeSandbox() {
  const run = vi.fn(async (_cmd: string, _opts?: Record<string, unknown>) => ({
    exitCode: 0,
    stdout: '',
    stderr: '',
  }));
  const read = vi.fn(async (_path: string, opts?: { format?: string }) =>
    opts?.format === 'bytes' ? new Uint8Array([137, 80, 78, 71]) : 'file text',
  );
  const write = vi.fn(async () => ({}));
  const list = vi.fn(async () => [
    { name: 'Outputs', type: 'dir' },
    { name: 'notes.txt', type: 'file' },
  ]);
  const sandbox = {
    sandboxId: 'sbx-1',
    commands: { run },
    files: { read, write, list },
    setTimeout: vi.fn(async () => {}),
    getHost: () => 'host',
  } as unknown as AgentHomeSandbox;
  return { sandbox, run, read, write };
}

function deps(
  controls: AgentHomeControl[],
  sandbox: AgentHomeSandbox,
): CloudHostStepDeps & { wake: ReturnType<typeof vi.fn> } {
  const queue = [...controls];
  return {
    wake: vi.fn(async () => ({ ok: true as const, sandbox, created: false })),
    readControl: vi.fn(async () => ({
      ok: true as const,
      control: queue.shift() ?? controls.at(-1)!,
    })),
    touch: vi.fn(async () => {}),
    sleep: vi.fn(async () => {}),
    inspect: vi.fn(async () => ORDINARY_PAGE),
  };
}

const AGENT: AgentHomeControl = { holder: 'agent', epoch: 3, sinceMs: 1 };
const PERSON: AgentHomeControl = { holder: 'person', epoch: 4, sinceMs: 2 };

describe('text entered after the page in front moved to another site (S-F62)', () => {
  const safety = {
    ...SAFETY,
    textMayReachSite: (origin: string | null) => origin === 'https://forms.example',
  };
  const typed = (run: ReturnType<typeof fakeSandbox>['run']) =>
    run.mock.calls.some(([command]) => String(command).includes('xdotool'));

  it.each([
    ['device_type', { text: 'the inbox says' }],
    ['device_key', { key: 'v', modifiers: ['control'] }],
  ])('does not run %s on a site the run was not cleared for', async (qualifiedName, args) => {
    const { sandbox, run } = fakeSandbox();

    const result = await executeStep(HOST, { qualifiedName, args }, deps([AGENT], sandbox), safety);

    expect(result).toMatchObject({ isError: true });
    expect(typed(run)).toBe(false);
  });

  it('still clicks there', async () => {
    const { sandbox, run } = fakeSandbox();

    const result = await executeStep(
      HOST,
      { qualifiedName: 'device_click', args: { x: 10, y: 120 } },
      deps([AGENT], sandbox),
      safety,
    );

    expect(result.isError).not.toBe(true);
    expect(typed(run)).toBe(true);
  });
});

describe('a step on the cloud computer', () => {
  it('takes no step at all while the person holds control', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([PERSON], sandbox);
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_click', args: { x: 10, y: 20 } },
      d,
    );
    expect(result).toEqual({ content: PERSON_HOLDS_CONTROL_MESSAGE, isError: true });
    expect(d.wake).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses when the control state cannot be read', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    d.readControl = vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const }));
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_screenshot', args: {} },
      d,
    );
    expect(result.isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });

  it('discards a screenshot taken while the person took over', async () => {
    const { sandbox } = fakeSandbox();
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_screenshot', args: {} },
      deps([AGENT, PERSON], sandbox),
    );
    expect(result.isError).toBe(true);
    expect(result.screenshot).toBeUndefined();
  });

  it('returns a screenshot with the display set on the command', async () => {
    const { sandbox, run } = fakeSandbox();
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_screenshot', args: {} },
      deps([AGENT, AGENT], sandbox),
    );
    expect(result.isError).toBe(false);
    expect(result.screenshot?.base64).toBe(Buffer.from([137, 80, 78, 71]).toString('base64'));
    expect(run.mock.calls[0]![1]).toMatchObject({
      user: 'root',
      envs: { DISPLAY: ':0', XAUTHORITY: '/root/.Xauthority' },
    });
  });

  it('clicks and types as root on the locked display, never as the agent user, with the text quoted', async () => {
    const { sandbox, run } = fakeSandbox();
    await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_click', args: { x: 5, y: 6, count: 2 } },
      deps([AGENT, AGENT], sandbox),
    );
    await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_type', args: { text: "it's $(rm -rf ~)" } },
      deps([AGENT, AGENT], sandbox),
    );
    expect(run.mock.calls[0]![0]).toBe('/usr/bin/xdotool mousemove --sync 5 6 click --repeat 2 1');
    expect(run.mock.calls[1]![0]).toBe(
      `/usr/bin/xdotool type --delay 12 -- ${shellQuote("it's $(rm -rf ~)")}`,
    );
    expect(run.mock.calls[1]![1]).toMatchObject({ user: 'root' });
  });

  it('opens a page in the browser user with the address quoted', async () => {
    const { sandbox, run } = fakeSandbox();
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_browser_navigate', args: { url: 'https://example.com/' } },
      deps([AGENT, AGENT], sandbox),
    );
    expect(result.isError).toBe(false);
    expect(run.mock.calls[0]![0]).toContain(
      `/usr/sbin/runuser -u browser -- /usr/bin/env DISPLAY=:0 HOME=/home/browser XAUTHORITY=/home/browser/.Xauthority /usr/bin/google-chrome --user-data-dir=/home/browser/profile -- 'https://example.com/'`,
    );
  });

  it('refuses a non-web address before anything runs', async () => {
    const { sandbox, run } = fakeSandbox();
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_browser_navigate', args: { url: 'file:///etc/passwd' } },
      deps([AGENT, AGENT], sandbox),
    );
    expect(result.isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });

  it('keeps file steps inside the agent home', async () => {
    const { sandbox, read } = fakeSandbox();
    const escaped = await executeCloudHostStep(
      HOST,
      {
        qualifiedName: 'device_read_file',
        args: { rootId: 'home', path: '../browser/profile/Cookies' },
      },
      deps([AGENT, AGENT], sandbox),
    );
    expect(escaped.isError).toBe(true);
    expect(read).not.toHaveBeenCalled();
    const inside = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_read_file', args: { rootId: 'home', path: 'notes.txt' } },
      deps([AGENT, AGENT], sandbox),
    );
    expect(inside).toEqual({ content: 'file text', isError: false });
    expect(read).toHaveBeenCalledWith('/home/agent/notes.txt', { user: 'agent' });
  });

  it('runs a command as the agent user in its home', async () => {
    const { sandbox, run } = fakeSandbox();
    run.mockResolvedValueOnce({ exitCode: 0, stdout: 'hello', stderr: '' });
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_run_command', args: { rootId: 'home', command: 'echo hello' } },
      deps([AGENT, AGENT], sandbox),
    );
    expect(result).toEqual({ content: 'hello', isError: false });
    expect(run.mock.calls[0]![1]).toMatchObject({ user: 'agent', cwd: '/home/agent' });
  });

  it('refuses a device step the cloud computer does not carry out', async () => {
    const { sandbox, run } = fakeSandbox();
    const result = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_browser_download', args: { url: 'https://example.com/a.zip' } },
      deps([AGENT, AGENT], sandbox),
    );
    expect(result.isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('the helpers', () => {
  it('maps device keys to X key names', () => {
    expect(xKeyCombo('enter')).toBe('Return');
    expect(xKeyCombo('l', ['command'])).toBe('ctrl+l');
    expect(xKeyCombo('f5')).toBe('F5');
    expect(xKeyCombo('tab', ['shift', 'option'])).toBe('shift+alt+Tab');
  });

  it('resolves home paths and refuses escapes', () => {
    expect(homePath('Outputs/a.txt')).toBe('/home/agent/Outputs/a.txt');
    expect(homePath('/etc/passwd')).toBe('/home/agent/etc/passwd');
    expect(homePath('../../etc/passwd')).toBeNull();
    expect(homePath(undefined)).toBe('/home/agent');
  });
});

describe('the re-check just before a screen step acts', () => {
  const PLACE_ORDER = pageWith({
    tag: 'button',
    type: 'submit',
    text: 'Place order',
    form: {
      actionOrigin: 'https://shop.example',
      method: 'post',
      role: '',
      hasPassword: false,
      hasPayment: false,
      fieldTypes: ['submit'],
      fieldCount: 1,
    },
  });
  const SEND = pageWith({
    tag: 'button',
    type: 'submit',
    text: 'Send',
    form: {
      actionOrigin: 'https://mail.example',
      method: 'post',
      role: '',
      hasPassword: false,
      hasPayment: false,
      fieldTypes: ['text', 'submit'],
      fieldCount: 2,
    },
  });
  const click = { qualifiedName: 'device_click', args: { x: 100, y: 200 } };

  it('hands a click on a password field to the person even when the gate let it through', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    d.inspect = vi.fn(async () => pageWith({ tag: 'input', type: 'password', editable: true }));
    const result = await executeStep(HOST, click, d, SAFETY);
    expect(result.isError).toBe(true);
    expect(result.content).toContain('take over');
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses a click whose page now reads as a purchase, unless that is what was approved', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    d.inspect = vi.fn(async () => PLACE_ORDER);
    expect((await executeStep(HOST, click, d, SAFETY)).content).toContain('page changed');
    expect(
      (await executeStep(HOST, click, d, { ...SAFETY, approvedAction: 'send' })).content,
    ).toContain('page changed');
    expect(run).not.toHaveBeenCalled();
    const approved = await executeStep(HOST, click, d, { ...SAFETY, approvedAction: 'purchase' });
    expect(approved.isError).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs an approved Send click while the page still reads as a send', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    d.inspect = vi.fn(async () => SEND);
    const result = await executeStep(HOST, click, d, { ...SAFETY, approvedAction: 'send' });
    expect(result.isError).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses a purchase the person's rule forbids, even when approved", async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    d.inspect = vi.fn(async () => PLACE_ORDER);
    const result = await executeStep({ ...HOST, rules: { purchase: 'never' } }, click, d, {
      ...SAFETY,
      approvedAction: 'purchase',
    });
    expect(result.content).toContain('never purchase');
    expect(run).not.toHaveBeenCalled();
  });

  it('never types text holding a tab, even on a page where the step was approved', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    d.inspect = vi.fn(async () => PLACE_ORDER);
    const result = await executeStep(
      HOST,
      { qualifiedName: 'device_type', args: { text: 'x\t\n' } },
      d,
      { ...SAFETY, approvedAction: 'purchase' },
    );
    expect(result.isError).toBe(true);
    expect(result.content).toContain('key step');
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses a space typed on a focused purchase button unless the purchase was approved', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    d.inspect = vi.fn(async () => PLACE_ORDER);
    const space = { qualifiedName: 'device_type', args: { text: ' ' } };
    expect((await executeStep(HOST, space, d, SAFETY)).content).toContain('page changed');
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses a click on a page a link or redirect took outside the site rules', async () => {
    const { sandbox, run } = fakeSandbox();
    const d = deps([AGENT], sandbox);
    const siteRules = { allow: [], deny: ['shop.example'] };
    const result = await executeStep(HOST, click, d, { ...SAFETY, siteRules });
    expect(result.isError).toBe(true);
    expect(result.content).toContain('does not allow');
    expect(d.wake).toHaveBeenCalledWith(HOST, siteRules);
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses to open a private or metadata address', async () => {
    const { sandbox, run } = fakeSandbox();
    for (const url of ['http://169.254.169.254/', 'http://10.0.0.5/', 'http://localhost:3000/']) {
      const result = await executeStep(
        HOST,
        { qualifiedName: 'device_browser_navigate', args: { url } },
        deps([AGENT], sandbox),
        SAFETY,
      );
      expect(result.content, url).toContain('blocked');
    }
    expect(run).not.toHaveBeenCalled();
  });
});
