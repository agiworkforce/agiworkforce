import { MCP_APPROVAL_STALE_ERROR_CODE } from '@agiworkforce/local-runtime-contract';
import { EventEmitter } from 'node:events';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LocalRuntimeClient,
  WorkspaceNotTrustedError,
  type SpawnLocalRuntime,
} from '../integrations/localRuntimeClient';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  MINIMUM_SUPPORTED_RUNTIME_VERSION,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import {
  SYNTHETIC_LOCAL_MODEL_ID,
  SYNTHETIC_LOCAL_MODEL_ID_SECONDARY,
} from './catalogModelFixtures';

const SYNTHETIC_RUNTIME_MODEL_ID = 'fixture-runtime-model';

// One canonical answer per protocol 8 method, so every client method is
// exercised against the shape the CLI documents rather than a hand-written
// object per test.
const V8_RESULTS = {
  'checkpoint/list': {
    threadId: 'thread-1',
    available: true,
    turns: [
      { turnId: 'edited', finishedAt: '2026-11-23T00:00:00Z', files: [{ path: 'src/changed.ts' }] },
      { turnId: 'no-edits', finishedAt: '2026-11-23T00:01:00Z', files: [] },
      { turnId: 'unfinished', files: [{ path: 'src/pending.ts' }] },
    ],
  },
  'checkpoint/diff': {
    threadId: 'thread-1',
    turnId: 'turn-1',
    index: 1,
    files: [],
  },
  'thread/archiveInactive': { archived: false },
  'account/status': {
    signedIn: true,
    email: 'developer@example.com',
    tier: 'max',
    balanceCredits: 120.5,
    cached: true,
    source: 'cli',
  },
  'account/login': {
    loginId: 'login-1',
    verificationUrl: 'https://agiworkforce.com/auth/device',
    userCode: 'ABCD-EFGH',
    expiresAt: '2026-09-14T12:15:00Z',
  },
  'account/login/wait': {
    outcome: 'completed',
    account: {
      signedIn: true,
      email: 'developer@example.com',
      tier: 'max',
      cached: false,
      source: 'cli',
    },
  },
  'account/token': { token: 'fixture-token', expiresAt: '2026-09-14T13:00:00Z' },
  'context/instructions': {
    files: [
      { path: '/workspace/AGENTS.md', kind: 'AGENTS.md', bytes: 42, root: '/workspace' },
      {
        path: '/workspace/apps/web/CLAUDE.md',
        kind: 'CLAUDE.md',
        bytes: 12,
        root: '/workspace/apps/web',
      },
    ],
    projectRoot: '/workspace',
    truncated: false,
  },
  'skills/list': {
    skills: [
      {
        name: 'release-notes',
        description: 'Draft release notes',
        scope: 'user',
        path: '/home/dev/.agiworkforce/skills/release-notes/SKILL.md',
        enabled: true,
        consented: true,
      },
    ],
    projectSkillsDigest: 'digest-of-the-listed-skills',
  },
  'skills/setEnabled': {
    skills: [
      {
        name: 'release-notes',
        description: 'Draft release notes',
        scope: 'user',
        path: '/home/dev/.agiworkforce/skills/release-notes/SKILL.md',
        enabled: false,
        consented: true,
      },
    ],
  },
  'skills/consent': { consented: true, path: '/workspace/.agiworkforce/skills/.consent' },
  'plugins/list': {
    plugins: [
      {
        id: 'reviewer',
        name: 'Reviewer',
        version: '1.2.0',
        enabled: true,
        source: 'user',
        path: '/home/dev/.agiworkforce/plugins/reviewer',
        format: 'agi',
      },
    ],
  },
  'plugins/setEnabled': {
    plugins: [
      {
        id: 'reviewer',
        name: 'Reviewer',
        version: '1.2.0',
        enabled: false,
        source: 'user',
        path: '/home/dev/.agiworkforce/plugins/reviewer',
        format: 'agi',
      },
    ],
  },
  'mcp/list': {
    servers: [
      {
        name: 'github',
        transport: 'http',
        scope: 'user',
        status: 'needs_auth',
        url: 'https://api.githubcopilot.com/mcp',
      },
    ],
  },
  'mcp/login': { name: 'github', status: 'authorized' },
  'mcp/setEnabled': {
    servers: [
      {
        name: 'github',
        transport: 'http',
        scope: 'user',
        status: 'configured',
        url: 'https://api.githubcopilot.com/mcp',
        disabled: true,
      },
    ],
  },
  'hooks/list': {
    hooks: [
      {
        event: 'PreToolUse',
        command: './scripts/audit.sh',
        scope: 'user',
        trusted: true,
        source: '/home/dev/.agiworkforce/hooks.json',
      },
    ],
  },
  'agents/list': {
    agents: [
      {
        name: 'reviewer',
        description: 'Reads a change',
        scope: 'project',
        path: '/workspace/.agiworkforce/agents/reviewer.md',
        tools: ['read_file'],
        trusted: false,
        overridden: false,
      },
    ],
  },
  'settings/read': {
    defaultModel: SYNTHETIC_RUNTIME_MODEL_ID,
    defaultEffort: 'high',
    permissionMode: 'ask',
    userInstructions: 'Be brief',
    userInstructionsPath: '/home/dev/.agiworkforce/instructions.md',
    projectInstructionsPath: '/workspace/.agiworkforce/instructions.md',
    configPath: '/home/dev/.agiworkforce/config.toml',
  },
  'settings/write': {
    defaultModel: SYNTHETIC_RUNTIME_MODEL_ID,
    defaultEffort: 'low',
    permissionMode: 'plan',
    userInstructionsPath: '/home/dev/.agiworkforce/instructions.md',
    projectInstructionsPath: '/workspace/.agiworkforce/instructions.md',
    configPath: '/home/dev/.agiworkforce/config.toml',
  },
  'commands/list': {
    commands: [
      {
        name: 'skills',
        description: 'List skills',
        source: 'builtin',
        aliases: [],
        runnable: true,
      },
    ],
  },
  'commands/run': { kind: 'skills', text: 'release-notes', payload: { skills: [] } },
} as const;

// A shape no v8 method declares: every client method must reject it rather
// than hand an unvalidated object to the UI.
const MALFORMED_V8_RESULT = { unexpected: 'shape' };

function fakeRuntime(
  protocolVersion = 8,
  options: {
    approvals?: boolean;
    ignoreMethods?: readonly string[];
    legacyInitialize?: boolean;
    omitTranscriptTruncated?: boolean;
    provider?: string;
    serverVersion?: string;
    exitOnShutdown?: boolean;
    shutdownResult?: unknown;
    malformedV8?: boolean;
    mcpServers?: unknown;
    initializeExtra?: Record<string, unknown>;
    initializeError?: { code: number; message: string; data?: unknown };
    trustMode?: string;
    createdBy?: string;
    threadStatus?: string;
    threadPin?: boolean;
    cloudProjectInstructions?: boolean;
    accountStanding?: unknown;
    childTasks?: unknown;
    /** Fixed replies by method, ahead of every default. */
    replies?: Record<
      string,
      { result?: unknown; error?: { code: number; message: string; data?: unknown } }
    >;
  } = {},
): {
  spawn: SpawnLocalRuntime;
  requests: Array<Record<string, unknown>>;
  stdout: PassThrough;
  children: EventEmitter[];
} {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const requests: Array<Record<string, unknown>> = [];
  const children: EventEmitter[] = [];
  let activeChild: EventEmitter | undefined;
  let buffer = '';

  stdin.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    while (buffer.includes('\n')) {
      const newline = buffer.indexOf('\n');
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (line.trim() === '') continue;
      const request = JSON.parse(line) as Record<string, unknown>;
      requests.push(request);
      const method = request.method;
      if (typeof method === 'string' && options.ignoreMethods?.includes(method) === true) continue;
      const fixed = typeof method === 'string' ? options.replies?.[method] : undefined;
      if (fixed !== undefined) {
        stdout.write(
          `${JSON.stringify(
            fixed.error === undefined
              ? { jsonrpc: '2.0', id: request.id, result: fixed.result }
              : { jsonrpc: '2.0', id: request.id, error: fixed.error },
          )}\n`,
        );
        continue;
      }
      if (method === 'thread/pin') {
        const { pinned } = request.params as { pinned: boolean };
        stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { pinned } })}\n`);
        continue;
      }
      const result =
        method === 'initialize'
          ? options.legacyInitialize === true
            ? {
                serverInfo: { name: 'agiworkforce-app-server', version: '0.1.0' },
                capabilities: { streaming: true, tools: true },
              }
            : {
                serverInfo: {
                  name: 'agiworkforce-app-server',
                  title: 'AGI',
                  version: options.serverVersion ?? '1.7.1',
                },
                protocolVersion,
                capabilities: {
                  threads: true,
                  turns: true,
                  streaming: true,
                  approvals: options.approvals ?? true,
                  tools: true,
                  mcp: true,
                  checkpoints: false,
                  worktrees: false,
                  models: true,
                  ...(options.threadPin ? { threadPin: true } : {}),
                  ...(options.cloudProjectInstructions ? { cloudProjectInstructions: true } : {}),
                },
                ...options.initializeExtra,
              }
          : method === 'thread/start' || method === 'thread/resume'
            ? {
                thread: {
                  id: 'thread-1',
                  title: 'Test',
                  model: SYNTHETIC_RUNTIME_MODEL_ID,
                  cwd: '/workspace',
                  provider: options.provider ?? 'anthropic',
                  trustMode: options.trustMode ?? 'byok',
                  createdAt: '2026-07-14T00:00:00Z',
                  updatedAt: '2026-07-14T00:00:00Z',
                  createdBy: 'vscode',
                  status: 'idle',
                  ...(options.accountStanding === undefined
                    ? {}
                    : { accountStanding: options.accountStanding }),
                },
              }
            : method === 'model/list'
              ? {
                  models: [
                    { id: SYNTHETIC_LOCAL_MODEL_ID, provider: 'ollama' },
                    { id: SYNTHETIC_LOCAL_MODEL_ID_SECONDARY, provider: 'lmstudio' },
                  ],
                }
              : method === 'thread/list'
                ? {
                    threads: [
                      {
                        id: 'thread-1',
                        title: 'Test',
                        model: SYNTHETIC_RUNTIME_MODEL_ID,
                        cwd: '/workspace',
                        provider: options.provider ?? 'anthropic',
                        trustMode: options.trustMode ?? 'byok',
                        createdAt: '2026-07-14T00:00:00Z',
                        updatedAt: '2026-07-14T00:00:00Z',
                        createdBy: options.createdBy ?? 'vscode',
                        status: options.threadStatus ?? 'idle',
                      },
                    ],
                  }
                : method === 'thread/read'
                  ? {
                      thread: {
                        id: 'thread-1',
                        title: 'Test',
                        model: SYNTHETIC_RUNTIME_MODEL_ID,
                        cwd: '/workspace',
                        provider: options.provider ?? 'anthropic',
                        trustMode: options.trustMode ?? 'byok',
                        createdAt: '2026-07-14T00:00:00Z',
                        updatedAt: '2026-07-14T00:00:00Z',
                        createdBy: 'vscode',
                        status: 'idle',
                        ...(options.accountStanding === undefined
                          ? {}
                          : { accountStanding: options.accountStanding }),
                      },
                      messages: [{ role: 'user', text: 'Fix it' }],
                      ...(options.omitTranscriptTruncated === true
                        ? {}
                        : { transcriptTruncated: false }),
                      ...(options.childTasks === undefined
                        ? {}
                        : { childTasks: options.childTasks }),
                    }
                  : method === 'turn/start' || method === 'turn/steer'
                    ? { turn: { id: 'turn-1', threadId: 'thread-1', status: 'running' } }
                    : method === 'shutdown' && options.shutdownResult !== undefined
                      ? options.shutdownResult
                      : typeof method === 'string' && method in V8_RESULTS
                        ? options.malformedV8 === true
                          ? MALFORMED_V8_RESULT
                          : method === 'mcp/list' && options.mcpServers !== undefined
                            ? options.mcpServers
                            : V8_RESULTS[method as keyof typeof V8_RESULTS]
                        : { acknowledged: true };
      const reply =
        method === 'initialize' && options.initializeError !== undefined
          ? { jsonrpc: '2.0', id: request.id, error: options.initializeError }
          : { jsonrpc: '2.0', id: request.id, result };
      stdout.write(`${JSON.stringify(reply)}\n`);
      if (method === 'shutdown' && options.exitOnShutdown !== false) {
        setImmediate(() => activeChild?.emit('exit', 0, null));
      }
    }
  });

  const spawn = vi.fn(() => {
    const child = new EventEmitter() as EventEmitter & {
      stdin: PassThrough;
      stdout: PassThrough;
      stderr: PassThrough;
      kill: ReturnType<typeof vi.fn>;
    };
    child.stdin = stdin;
    child.stdout = stdout;
    child.stderr = stderr;
    child.kill = vi.fn(() => true);
    children.push(child);
    activeChild = child;
    return child;
  }) as unknown as SpawnLocalRuntime;

  return { spawn, requests, stdout, children };
}

describe('LocalRuntimeClient', () => {
  afterEach(() => vi.useRealTimers());

  it('never starts the CLI for a folder in Restricted Mode, whichever caller asks', async () => {
    const runtime = fakeRuntime();
    let trusted = false;
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => trusted,
      cliPath: '/usr/local/bin/agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.listThreads({ cwd: '/workspace' })).rejects.toBeInstanceOf(
      WorkspaceNotTrustedError,
    );
    await expect(client.listLocalModels()).rejects.toThrow('Restricted Mode');
    await expect(client.initialize()).rejects.toBeInstanceOf(WorkspaceNotTrustedError);
    expect(runtime.spawn).not.toHaveBeenCalled();

    trusted = true;
    await client.initialize();
    expect(runtime.spawn).toHaveBeenCalledOnce();
    await client.dispose();
  });

  it('points the CLI at the service the editor is configured for, not the inherited one', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: '/usr/local/bin/agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      serviceOrigin: () => 'http://localhost:3000',
      spawn: runtime.spawn,
    });

    await client.initialize();

    const options = vi.mocked(runtime.spawn).mock.calls[0]?.[2] as { env: NodeJS.ProcessEnv };
    expect(options.env['AGIWORKFORCE_API_BASE']).toBe('http://localhost:3000');
    expect(options.env['AGI_AUTH_BASE']).toBe('http://localhost:3000/api');
    await client.dispose();
  });

  it('refuses an unresolved CLI instead of spawning a bare name', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: () => ({ ok: false, configured: 'agi', reason: 'not-found' }),
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).rejects.toThrow(
      /^AGI_CLI_NOT_FOUND: The AGI CLI could not be started\. "agi" was not found/u,
    );
    expect(runtime.spawn).not.toHaveBeenCalled();
    await client.dispose();
  });

  it('passes bypass launch authority only from the trusted consent callback', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      bypassPermissionsAvailable: () => true,
      spawn: runtime.spawn,
    });
    try {
      await client.initialize();
      expect(vi.mocked(runtime.spawn).mock.calls[0]?.slice(0, 2)).toEqual([
        'agi',
        ['--allow-dangerously-skip-permissions', 'app-server'],
      ]);
    } finally {
      await client.dispose();
    }
  });

  it('keeps launch authority off when the consent callback refuses it', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      bypassPermissionsAvailable: () => false,
      spawn: runtime.spawn,
    });
    try {
      await client.initialize();
      expect(vi.mocked(runtime.spawn).mock.calls[0]?.[1]).toEqual(['app-server']);
    } finally {
      await client.dispose();
    }
  });

  it('blocks new turns until a consent transition is explicitly restarted', async () => {
    const runtime = fakeRuntime();
    let consented = false;
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      bypassPermissionsAvailable: () => consented,
      spawn: runtime.spawn,
    });
    const turn = {
      threadId: 'thread-1',
      input: [{ type: 'text' as const, text: 'Continue', text_elements: [] }],
    };
    try {
      await client.initialize();
      consented = true;
      await expect(client.startTurn(turn)).rejects.toThrow('Restart Local Runtime');
      expect(runtime.requests.map((request) => request.method)).toEqual(['initialize']);
      await client.restart();
      expect(vi.mocked(runtime.spawn).mock.calls[1]?.[1]).toEqual([
        '--allow-dangerously-skip-permissions',
        'app-server',
      ]);
      await expect(client.startTurn(turn)).resolves.toMatchObject({ status: 'running' });
      consented = false;
      await expect(client.startTurn(turn)).rejects.toThrow('Restart Local Runtime');
      await client.restart();
      expect(vi.mocked(runtime.spawn).mock.calls[2]?.[1]).toEqual(['app-server']);
      await expect(client.startTurn(turn)).resolves.toMatchObject({ status: 'running' });
    } finally {
      await client.dispose();
    }
  });

  it('keeps interruption and approvals available while a permission restart is deferred', async () => {
    const runtime = fakeRuntime();
    let consented = false;
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      bypassPermissionsAvailable: () => consented,
      spawn: runtime.spawn,
    });
    try {
      await client.initialize();
      consented = true;
      await client.interruptTurn({ threadId: 'thread-1', turnId: 'turn-1' });
      await client.respondToApproval({
        threadId: 'thread-1',
        turnId: 'turn-1',
        requestId: 'approval-1',
        decision: 'denied',
      });
      expect(runtime.requests.map((request) => request.method)).toEqual([
        'initialize',
        'turn/interrupt',
        'approval/respond',
      ]);
      expect(vi.mocked(runtime.spawn).mock.calls).toHaveLength(1);
    } finally {
      await client.dispose();
    }
  });

  it('rejects servers that can silently ignore security-sensitive turn controls', async () => {
    const runtime = fakeRuntime(4);
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).rejects.toThrow('requires exactly protocol 8');
    await client.dispose();
  });

  it('rejects a future protocol until the extension explicitly supports it', async () => {
    const runtime = fakeRuntime(9);
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).rejects.toThrow(
      'uses developer-session protocol 9; this extension requires exactly protocol 8',
    );
    await client.dispose();
  });

  it.each(['0.0.0', `${MINIMUM_SUPPORTED_RUNTIME_VERSION}-beta.1`, 'not-semver'])(
    'rejects an incompatible owning CLI version %s even when protocol 8 is claimed',
    async (serverVersion) => {
      const runtime = fakeRuntime(8, { serverVersion });
      const client = new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: 'agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        spawn: runtime.spawn,
      });

      await expect(client.initialize()).rejects.toThrow(
        `version ${MINIMUM_SUPPORTED_RUNTIME_VERSION} or newer is required`,
      );
      await client.dispose();
    },
  );

  it('names the CLI as the side to update when an older server answers protocol 7', async () => {
    const runtime = fakeRuntime(7);
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).rejects.toThrow(
      'uses developer-session protocol 7; this extension requires exactly protocol 8. Install a compatible AGI CLI',
    );
    await client.dispose();
  });

  it.each([
    [[7], 7, 'Update the AGI CLI or set agiWorkforce.cliPath to a current binary.'],
    [[10, 9], 9, `Update ${PRODUCT_NAMES.code}.`],
  ])(
    'turns a structured version refusal from a server speaking %j into the side to update',
    async (supportedProtocolVersions, minimumProtocolVersion, action) => {
      const runtime = fakeRuntime(8, {
        initializeError: {
          code: -32005,
          message: 'Client requested developer-session protocol 8',
          data: {
            requestedProtocolVersion: 8,
            supportedProtocolVersions,
            minimumProtocolVersion,
          },
        },
      });
      const client = new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: 'agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        spawn: runtime.spawn,
      });

      await expect(client.initialize()).rejects.toThrow(
        `this extension requires protocol 8. ${action}`,
      );
      await client.dispose();
    },
  );

  // Both sides of the negotiated version come from the shared constant: a bump
  // is a contract change, and this suite should follow it rather than pin a
  // number that quietly becomes the wrong one.
  it.each([
    [AGENT_EVENT_SCHEMA_VERSION + 1, `Update ${PRODUCT_NAMES.code}.`],
    [AGENT_EVENT_SCHEMA_VERSION - 1, 'Update the AGI CLI'],
  ])('refuses a handshake declaring agent event schema %i', async (schemaVersion, action) => {
    const runtime = fakeRuntime(8, { initializeExtra: { agentEventSchemaVersion: schemaVersion } });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).rejects.toThrow(
      `streams agent events in schema ${schemaVersion}; this extension reads schema ${AGENT_EVENT_SCHEMA_VERSION}. ${action}`,
    );
    await client.dispose();
  });

  it('accepts a handshake that declares the schema and minimum it negotiates', async () => {
    const runtime = fakeRuntime(8, {
      initializeExtra: {
        agentEventSchemaVersion: AGENT_EVENT_SCHEMA_VERSION,
        minimumProtocolVersion: 7,
      },
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).resolves.toMatchObject({
      agentEventSchemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      minimumProtocolVersion: 7,
    });
    await client.dispose();
  });

  it('reads a trust mode it does not know as unknown rather than dropping the thread', async () => {
    const runtime = fakeRuntime(8, { trustMode: 'sovereign_cloud' });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    const listed = await client.listThreads({});
    expect(listed.threads.map((thread) => thread.trustMode)).toEqual(['unknown']);
    await client.dispose();
  });

  it('reads an origin and a status it does not know as unknown, on the same terms', async () => {
    const runtime = fakeRuntime(8, { createdBy: 'phone', threadStatus: 'hibernating' });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    const listed = await client.listThreads({});
    expect(listed.threads.map((thread) => thread.createdBy)).toEqual(['unknown']);
    expect(listed.threads.map((thread) => thread.status)).toEqual(['unknown']);
    await client.dispose();
  });

  it('rejects a runtime that cannot carry approval decisions', async () => {
    const runtime = fakeRuntime(8, { approvals: false });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).rejects.toThrow('required developer-session protocol');
    await client.dispose();
  });

  it('gives an actionable upgrade error for the legacy CLI handshake', async () => {
    const runtime = fakeRuntime(8, { legacyInitialize: true });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.initialize()).rejects.toThrow(
      'Update the AGI CLI or set agiWorkforce.cliPath to a current binary',
    );
    await client.dispose();
  });

  it('launches the configured CLI in the workspace and uses typed thread/turn methods', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: '/opt/agi/bin/agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    const thread = await client.startThread({ cwd: '/workspace', title: 'Test' });
    const turn = await client.startTurn({
      threadId: thread.id,
      input: [{ type: 'text', text: 'Fix it', text_elements: [] }],
      cwd: '/workspace',
    });

    expect(runtime.spawn).toHaveBeenCalledWith(
      '/opt/agi/bin/agi',
      ['app-server'],
      expect.objectContaining({ cwd: '/workspace' }),
    );
    expect(runtime.requests.map((request) => request.method)).toEqual([
      'initialize',
      'thread/start',
      'turn/start',
    ]);
    expect(runtime.requests).toEqual(
      expect.arrayContaining([expect.objectContaining({ jsonrpc: '2.0', id: expect.any(Number) })]),
    );
    expect(turn.id).toBe('turn-1');
    await client.dispose();
  });

  it('surfaces a standard null-id JSON-RPC parse error from the runtime', async () => {
    const runtime = fakeRuntime(8, { ignoreMethods: ['initialize'] });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    const initialization = client.initialize();
    runtime.stdout.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      })}\n`,
    );

    await expect(initialization).rejects.toMatchObject({
      name: 'LocalRuntimeProtocolError',
      code: -32700,
      message: 'Parse error',
    });
    await client.dispose();
  });

  it('forwards streamed notifications and rejects server errors', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const notifications: string[] = [];
    client.onNotification((notification) => notifications.push(notification.method));
    await client.initialize();

    runtime.stdout.write(
      `${JSON.stringify({ method: 'turn/output_delta', params: { delta: 'hello' } })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(notifications).toEqual(['turn/output_delta']);

    await client.dispose();
  });

  it('validates developer-session events before exposing them to UI code', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const deltas: string[] = [];
    client.onEvent((event) => {
      if (event.type === 'output_delta') deltas.push(event.delta);
    });
    await client.initialize();

    runtime.stdout.write(
      `${JSON.stringify({ method: 'turn/output_delta', params: { threadId: 't', turnId: 'r', delta: 'ok' } })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({ method: 'turn/output_delta', params: { threadId: 't', delta: 42 } })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(deltas).toEqual(['ok']);
    await client.dispose();
  });

  it('uses the runtime pin capability for both pinning and unpinning', async () => {
    const runtime = fakeRuntime(8, { threadPin: true });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    try {
      await client.setThreadPinned({ threadId: 'thread-1', pinned: true });
      await client.setThreadPinned({ threadId: 'thread-1', pinned: false });
      expect(
        runtime.requests
          .filter(({ method }) => method === 'thread/pin')
          .map(({ params }) => params),
      ).toEqual([
        { threadId: 'thread-1', pinned: true },
        { threadId: 'thread-1', pinned: false },
      ]);
    } finally {
      await client.dispose();
    }
  });

  it('carries the measured context apart from the turn’s summed tokens, and nothing from an older CLI', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const ended: Array<{ inputTokens: number; contextTokens?: number }> = [];
    client.onEvent((event) => {
      if (event.type === 'turn_completed') ended.push(event);
    });
    await client.initialize();

    const turnEnd = (extra: Record<string, unknown>) =>
      `${JSON.stringify({
        method: 'turn/completed',
        params: {
          threadId: 't',
          turnId: 'r',
          status: 'completed',
          response: 'done',
          inputTokens: 20_100,
          outputTokens: 200,
          error: null,
          failure: null,
          ...extra,
        },
      })}\n`;
    runtime.stdout.write(turnEnd({ contextTokens: 10_200 }));
    runtime.stdout.write(turnEnd({}));
    runtime.stdout.write(turnEnd({ contextTokens: -1 }));
    await new Promise((resolve) => setImmediate(resolve));

    expect(ended.map((event) => [event.inputTokens, event.contextTokens])).toEqual([
      [20_100, 10_200],
      [20_100, undefined],
      [20_100, undefined],
    ]);
    await client.dispose();
  });

  it('passes on the to-do list of a chat and drops one it cannot read', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const events: unknown[] = [];
    client.onEvent((event) => events.push(event));
    await client.initialize();

    const todos = [{ content: 'Fix the bound', status: 'in_progress', priority: 'high' }];
    for (const params of [
      { threadId: 't', todos },
      { threadId: 't', todos: [{ ...todos[0], status: 'someday' }] },
      { todos },
    ]) {
      runtime.stdout.write(`${JSON.stringify({ method: 'thread/plan', params })}\n`);
    }
    await new Promise((resolve) => setImmediate(resolve));

    expect(events).toEqual([{ type: 'thread_todos', threadId: 't', todos }]);
    await client.dispose();
  });

  it('exposes canonical progress and tool execution events and ignores malformed envelopes', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const events: Array<{ type: string; id?: string }> = [];
    client.onEvent((event) => {
      if (event.type === 'tool_execution_start' || event.type === 'tool_execution_end') {
        events.push({ type: event.type, id: event.toolCallId });
      }
      if (event.type === 'progress_update') {
        events.push({ type: event.type, id: event.progressId });
      }
    });
    await client.initialize();

    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/agent_event',
        params: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'thread-1',
          turnId: 'turn-1',
          sequence: 0,
          emittedAtMs: 1_784_335_200_000,
          event: {
            type: 'tool-execution-start',
            toolCallId: 'tool-1',
            name: 'web_search',
            category: 'web-search',
            summary: 'Searching official sources',
            input: { query: 'AGI Code' },
          },
        },
      })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/agent_event',
        params: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'thread-1',
          turnId: 'turn-1',
          sequence: 1,
          emittedAtMs: 1_784_335_200_100,
          event: {
            type: 'tool-execution-end',
            toolCallId: 'tool-1',
            name: 'web_search',
            output: { results: 4 },
            isError: false,
            elapsedMs: 100,
          },
        },
      })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/agent_event',
        params: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'thread-1',
          turnId: 'turn-1',
          sequence: 2,
          emittedAtMs: 1_784_335_200_200,
          event: {
            type: 'progress-update',
            progressId: 'turn-work',
            summary: 'Preparing the response',
            detail: 'The agent is reviewing completed tool results.',
            status: 'running',
          },
        },
      })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/agent_event',
        params: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'thread-1',
          turnId: 'turn-1',
          sequence: 3,
          emittedAtMs: 1_784_335_200_300,
          event: { type: 'tool-execution-start', toolCallId: 42 },
        },
      })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(events).toEqual([
      { type: 'tool_execution_start', id: 'tool-1' },
      { type: 'tool_execution_end', id: 'tool-1' },
      { type: 'progress_update', id: 'turn-work' },
    ]);
    await client.dispose();
  });

  it('passes on that earlier steps of the chat were summarized', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const events: unknown[] = [];
    client.onEvent((event) =>
      events.push(event.type === 'agent_event' ? event.envelope.event : event.type),
    );
    await client.initialize();
    const compacted = { type: 'context-compacted', beforeTokens: 9_016, afterTokens: 4_100 };
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/agent_event',
        params: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'thread-1',
          turnId: 'turn-1',
          sequence: 0,
          emittedAtMs: 1_784_335_200_000,
          event: compacted,
        },
      })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(events).toEqual([compacted]);
    await client.dispose();
  });

  it('passes on what a local model was loaded with, and drops what it cannot read of it', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const events: unknown[] = [];
    client.onEvent((event) => {
      if (event.type === 'progress_update') events.push(event.localContext ?? event.summary);
      if (event.type === 'turn_failed') events.push(event.failure?.localContext);
    });
    await client.initialize();
    const localContext = {
      provider: 'lmstudio',
      model: 'fixture-model',
      state: 'small',
      loadedTokens: 8_192,
      remedy: 'raise-context',
    };
    const said = (sequence: number, context: unknown): string =>
      `${JSON.stringify({
        method: 'turn/agent_event',
        params: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'thread-1',
          turnId: 'turn-1',
          sequence,
          emittedAtMs: 1_784_335_200_000,
          event: {
            type: 'progress-update',
            progressId: `notice-${sequence}`,
            summary: 'It holds little.',
            status: 'completed',
            localContext: context,
          },
        },
      })}\n`;
    runtime.stdout.write(said(0, localContext));
    runtime.stdout.write(said(1, { ...localContext, remedy: 'a-later-one' }));
    const exceeded = { ...localContext, state: 'exceeded', neededTokens: 12_800 };
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/failed',
        params: {
          threadId: 'thread-1',
          turnId: 'turn-1',
          status: 'failed',
          response: '',
          inputTokens: 0,
          outputTokens: 0,
          failure: {
            code: 'context_window_exceeded',
            message: 'Too long.',
            provider: 'lmstudio',
            retryable: false,
            action: 'none',
            localContext: exceeded,
          },
        },
      })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(events).toEqual([localContext, 'It holds little.', exceeded]);
    await client.dispose();
  });

  it('skips an agent event kind it does not know and files an unknown tool category under other', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const events: Array<{ type: string; category?: string }> = [];
    client.onEvent((event) =>
      events.push(
        event.type === 'tool_execution_start'
          ? { type: event.type, category: event.category }
          : { type: event.type },
      ),
    );
    await client.initialize();

    const envelope = (sequence: number, event: Record<string, unknown>) =>
      `${JSON.stringify({
        method: 'turn/agent_event',
        params: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'thread-1',
          turnId: 'turn-1',
          sequence,
          emittedAtMs: 1_784_335_200_000 + sequence,
          event,
        },
      })}\n`;
    runtime.stdout.write(envelope(0, { type: 'hologram-rendered', frame: 1 }));
    runtime.stdout.write(
      envelope(1, {
        type: 'tool-execution-start',
        toolCallId: 'tool-1',
        name: 'teleport',
        category: 'teleportation',
        summary: 'Teleporting',
        input: {},
      }),
    );
    runtime.stdout.write(
      `${JSON.stringify({ method: 'turn/output_delta', params: { threadId: 'thread-1', turnId: 'turn-1', delta: 'still here' } })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(events).toEqual([
      { type: 'tool_execution_start', category: 'other' },
      { type: 'output_delta' },
    ]);
    await client.dispose();
  });

  it('emits MCP lifecycle status and ignores unrelated notifications without closing the stream', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const events: string[] = [];
    client.onEvent((event) => events.push(event.type));
    await client.initialize();

    runtime.stdout.write(
      `${JSON.stringify({ method: 'mcp/loading', params: { threadId: 'thread-1' } })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({ method: 'future/status', params: { value: true } })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({ method: 'mcp/unavailable', params: { threadId: 'thread-1', message: 'timed out' } })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({ method: 'turn/output_delta', params: { threadId: 'thread-1', turnId: 'turn-1', delta: 'still running' } })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(events).toEqual(['mcp_status', 'mcp_status', 'output_delta']);
    await client.dispose();
  });

  it('exposes interrupted turns as terminal runtime events', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const events: string[] = [];
    client.onEvent((event) => events.push(event.type));
    await client.initialize();
    runtime.stdout.write(
      `${JSON.stringify({ method: 'turn/interrupted', params: { threadId: 't', turnId: 'r', status: 'interrupted' } })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(events).toEqual(['turn_interrupted']);
    await client.dispose();
  });

  it('reads how many steered messages a turn ended without', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const unsent: unknown[] = [];
    client.onEvent((event) => unsent.push('unsentSteers' in event ? event.unsentSteers : null));
    await client.initialize();
    const turn = { threadId: 't', turnId: 'r' };
    const failed = { response: '', inputTokens: 0, outputTokens: 0, error: 'No answer' };
    for (const [method, params] of [
      ['turn/interrupted', { ...turn, status: 'interrupted', unsentSteers: 2 }],
      ['turn/failed', { ...turn, ...failed, status: 'failed', unsentSteers: 1 }],
      ['turn/interrupted', { ...turn, status: 'interrupted', unsentSteers: -1 }],
    ] as const) {
      runtime.stdout.write(`${JSON.stringify({ method, params })}\n`);
    }
    await new Promise((resolve) => setImmediate(resolve));
    expect(unsent).toEqual([2, 1, undefined]);
    await client.dispose();
  });

  it('keeps a failed turn whose failure names a plan-first code, and one it has never seen', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const failures: Array<{ code: string; action: string } | null | undefined> = [];
    client.onEvent((event) => {
      if (event.type === 'turn_failed') failures.push(event.failure);
    });
    await client.initialize();
    const terminal = {
      threadId: 't',
      turnId: 'r',
      status: 'failed',
      response: '',
      inputTokens: 0,
      outputTokens: 0,
    };
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/failed',
        params: {
          ...terminal,
          error: 'No AGI Code session.',
          failure: {
            code: 'account_signed_out',
            message: 'No AGI Code session.',
            retryable: false,
            action: 'sign_in_account',
          },
        },
      })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/failed',
        params: {
          ...terminal,
          error: 'Something new.',
          failure: {
            code: 'a_code_from_a_newer_cli',
            message: 'Something new.',
            retryable: false,
            action: 'an_action_from_a_newer_cli',
          },
        },
      })}\n`,
    );
    runtime.stdout.write(
      `${JSON.stringify({ method: 'turn/failed', params: { ...terminal, error: 'Malformed.', failure: { code: 'unknown' } } })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(failures).toEqual([
      expect.objectContaining({ code: 'account_signed_out', action: 'sign_in_account' }),
      expect.objectContaining({ code: 'unknown', action: 'none' }),
      null,
    ]);
    await client.dispose();
  });

  it('carries a wait and a reference the runtime sent, and leaves both out when it sent neither', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const failures: Array<Record<string, unknown> | null | undefined> = [];
    client.onEvent((event) => {
      if (event.type === 'turn_failed')
        failures.push(event.failure as Record<string, unknown> | null | undefined);
    });
    await client.initialize();
    const terminal = {
      threadId: 't',
      turnId: 'r',
      status: 'failed',
      response: '',
      inputTokens: 0,
      outputTokens: 0,
    };
    const failure = {
      code: 'provider_rate_limited',
      message: 'Rate limited.',
      retryable: true,
      action: 'retry',
    };
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/failed',
        params: {
          ...terminal,
          error: 'Rate limited.',
          failure: { ...failure, retryAfterSeconds: 45, requestId: 'req_7f3a' },
        },
      })}\n`,
    );
    // A runtime built before the fields existed sends the same failure without
    // them, and must still parse rather than dropping the whole turn.
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/failed',
        params: { ...terminal, error: 'Rate limited.', failure },
      })}\n`,
    );
    // A figure no sentence should be built on is refused here rather than
    // reaching the reader as "try again in 11 days".
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'turn/failed',
        params: {
          ...terminal,
          error: 'Rate limited.',
          failure: { ...failure, retryAfterSeconds: -5, requestId: '' },
        },
      })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(failures[0]).toMatchObject({ retryAfterSeconds: 45, requestId: 'req_7f3a' });
    expect(failures[1]).toMatchObject({ code: 'provider_rate_limited' });
    expect(failures[1]?.['retryAfterSeconds']).toBeUndefined();
    expect(failures[1]?.['requestId']).toBeUndefined();
    expect(failures[2]?.['retryAfterSeconds']).toBeUndefined();
    expect(failures[2]?.['requestId']).toBeUndefined();
    await client.dispose();
  });

  it('carries the risk the runtime classified, and stays silent for one that classified none', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const approvals: Array<Record<string, unknown>> = [];
    client.onEvent((event) => {
      if (event.type === 'approval_requested')
        approvals.push(event as unknown as Record<string, unknown>);
    });
    await client.initialize();
    const request = {
      threadId: 't',
      turnId: 'r',
      requestId: 'approval-1',
      kind: 'Exec',
      summary: 'Allow this command?',
      detail: 'rm -rf build',
    };
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'approval/requested',
        params: { ...request, riskLevel: 'high', reversible: false },
      })}\n`,
    );
    // An older runtime sends the four fields it always sent; the card has to
    // keep working and say the risk was not rated.
    runtime.stdout.write(`${JSON.stringify({ method: 'approval/requested', params: request })}\n`);
    // A level this build does not know is not a level it may show.
    runtime.stdout.write(
      `${JSON.stringify({
        method: 'approval/requested',
        params: { ...request, riskLevel: 'catastrophic', reversible: true },
      })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(approvals[0]).toMatchObject({ riskLevel: 'high', reversible: false });
    expect(approvals[1]?.['riskLevel']).toBeUndefined();
    expect(approvals[1]?.['reversible']).toBeUndefined();
    expect(approvals[2]?.['riskLevel']).toBeUndefined();
    expect(approvals[2]?.['reversible']).toBe(true);
    await client.dispose();
  });

  it('routes steering, cancellation, and approvals through the same runtime', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await client.steerTurn({
      threadId: 'thread-1',
      expectedTurnId: 'turn-1',
      input: [{ type: 'text', text: 'Use the smaller change', text_elements: [] }],
    });
    await client.respondToApproval({
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'approval-1',
      decision: 'approved_for_session',
    });
    await client.interruptTurn({ threadId: 'thread-1', turnId: 'turn-1' });

    expect(runtime.requests.map((request) => request.method)).toEqual([
      'initialize',
      'turn/steer',
      'approval/respond',
      'turn/interrupt',
    ]);
    await client.dispose();
  });

  it('deletes a thread only on a runtime that says it can', async () => {
    const capabilities = {
      threads: true,
      turns: true,
      streaming: true,
      approvals: true,
      tools: true,
      mcp: true,
      checkpoints: false,
      worktrees: false,
      models: true,
    };
    const capable = fakeRuntime(8, {
      initializeExtra: { capabilities: { ...capabilities, threadDelete: true } },
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: capable.spawn,
    });
    await client.deleteThread('thread-1');
    expect(capable.requests.map((request) => request.method)).toEqual([
      'initialize',
      'thread/delete',
    ]);
    expect(capable.requests[1]?.params).toEqual({ threadId: 'thread-1' });
    await client.dispose();

    const older = fakeRuntime();
    const olderClient = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: older.spawn,
    });
    await expect(olderClient.deleteThread('thread-1')).rejects.toThrow(/cannot delete/u);
    expect(older.requests.map((request) => request.method)).toEqual(['initialize']);
    await olderClient.dispose();
  });

  it('lists only completed checkpoints with changes for the requested session', async () => {
    const runtime = fakeRuntime(8, {
      initializeExtra: {
        capabilities: {
          threads: true,
          turns: true,
          streaming: true,
          approvals: true,
          tools: true,
          mcp: true,
          checkpoints: true,
          worktrees: false,
          models: true,
        },
      },
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    try {
      await expect(client.listReviewableTurnFiles('thread-1')).resolves.toEqual(
        new Map([['edited', ['src/changed.ts']]]),
      );
      await expect(client.listReviewableTurnFiles('other-thread')).rejects.toThrow(
        'The CLI returned saved changes for a different session.',
      );
    } finally {
      await client.dispose();
    }
  });

  it('rejects a saved diff returned for a different turn', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    try {
      await expect(client.readTurnCheckpointDiff('thread-1', 'turn-1')).resolves.toEqual(
        V8_RESULTS['checkpoint/diff'],
      );
      await expect(client.readTurnCheckpointDiff('thread-1', 'turn-2')).rejects.toThrow(
        'The CLI returned a checkpoint for a different turn.',
      );
    } finally {
      await client.dispose();
    }
  });

  it('reads and archives runtime-owned thread history', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    const page = await client.listThreads({ cwd: '/workspace', includeArchived: false });
    const history = await client.readThread('thread-1');
    await client.archiveThread('thread-1');

    expect(page.threads).toHaveLength(1);
    expect(history.messages).toEqual([{ role: 'user', text: 'Fix it' }]);
    expect(history.transcriptTruncated).toBe(false);
    expect(runtime.requests.map((request) => request.method)).toEqual([
      'initialize',
      'thread/list',
      'thread/read',
      'thread/archive',
    ]);
    await client.dispose();
  });

  it('uses the inactivity-aware RPC only when the host advertises it', async () => {
    const params = { threadId: 'thread-1', inactiveBefore: '2026-11-01T00:00:00Z' };
    const older = fakeRuntime();
    const newer = fakeRuntime(8, {
      initializeExtra: {
        capabilities: {
          threads: true,
          turns: true,
          streaming: true,
          approvals: true,
          tools: true,
          mcp: true,
          checkpoints: true,
          worktrees: true,
          models: true,
          inactiveThreadArchive: true,
        },
      },
    });
    for (const [runtime, expected] of [
      [older, undefined],
      [newer, { archived: false }],
    ] as const) {
      const client = new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: 'agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        spawn: runtime.spawn,
      });
      expect(await client.archiveInactiveThread(params)).toEqual(expected);
      await client.dispose();
    }
    expect(older.requests.map(({ method }) => method)).toEqual(['initialize', 'shutdown']);
    expect(newer.requests.map(({ method }) => method)).toEqual([
      'initialize',
      'thread/archiveInactive',
      'shutdown',
    ]);
    expect(newer.requests[1]?.params).toEqual(params);
  });

  it('passes shell approval to new turns and refuses older hosts without starting the turn', async () => {
    const capable = fakeRuntime(8, {
      initializeExtra: {
        capabilities: {
          threads: true,
          turns: true,
          streaming: true,
          approvals: true,
          tools: true,
          mcp: true,
          checkpoints: true,
          worktrees: true,
          models: true,
          requireShellApproval: true,
        },
      },
    });
    const older = fakeRuntime();
    const turn = { threadId: 'thread-1', input: [], agentMode: 'auto' } as const;
    const clientFor = (runtime: typeof older) =>
      new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: 'agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        requireShellApproval: () => true,
        spawn: runtime.spawn,
      });
    const newerClient = clientFor(capable);
    const olderClient = clientFor(older);
    try {
      await newerClient.startTurn({ ...turn, input: [] });
      expect(capable.requests.at(-1)).toMatchObject({
        method: 'turn/start',
        params: { requireShellApproval: true },
      });
      await expect(olderClient.startTurn({ ...turn, input: [] })).rejects.toThrow(
        'Update the AGI CLI to require approval for every shell command.',
      );
      expect(older.requests.map(({ method }) => method)).toEqual(['initialize']);
    } finally {
      await newerClient.dispose();
      await olderClient.dispose();
    }
  });

  it('keeps the subagent tasks a thread read reports, and drops a malformed list', async () => {
    const child = {
      id: 'subagent_a',
      parentSessionId: 'thread-1',
      title: 'Read the tests',
      state: 'completed',
    };
    const runtime = fakeRuntime(8, { childTasks: [child] });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    expect((await client.readThread('thread-1')).childTasks).toEqual([child]);
    await client.dispose();

    const malformed = fakeRuntime(8, { childTasks: [{ ...child, state: 'invented' }] });
    const malformedClient = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: malformed.spawn,
    });
    const read = await malformedClient.readThread('thread-1');
    expect(read.childTasks).toBeUndefined();
    expect(read.messages).toEqual([{ role: 'user', text: 'Fix it' }]);
    await malformedClient.dispose();
  });

  it('rejects thread history that omits the protocol-v7 truncation signal', async () => {
    const runtime = fakeRuntime(8, { omitTranscriptTruncated: true });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.readThread('thread-1')).rejects.toThrow();
    await client.dispose();
  });

  it.each([`${'p'.repeat(201)}`, 'anthropic\nspoofed'])(
    'rejects unsafe provider metadata from runtime IPC',
    async (provider) => {
      const runtime = fakeRuntime(8, { provider });
      const client = new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: 'agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        spawn: runtime.spawn,
      });

      await expect(client.listThreads({ cwd: '/workspace' })).rejects.toThrow();
      await client.dispose();
    },
  );

  it('discovers local model ids and providers through the shared runtime', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.listLocalModels()).resolves.toEqual({
      models: [
        { id: SYNTHETIC_LOCAL_MODEL_ID, provider: 'ollama' },
        { id: SYNTHETIC_LOCAL_MODEL_ID_SECONDARY, provider: 'lmstudio' },
      ],
    });
    expect(runtime.requests.map((request) => request.method)).toEqual(['initialize', 'model/list']);
    await client.dispose();
  });

  it('asks the host to re-resolve reachability only when told to refresh', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await client.listLocalModels();
    await client.listLocalModels({ refresh: true });

    expect(
      runtime.requests
        .filter((request) => request['method'] === 'model/list')
        .map((request) => request['params']),
    ).toEqual([{}, { refresh: true }]);
    await client.dispose();
  });

  it('resumes a persisted thread through the runtime owner', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    const thread = await client.resumeThread('thread-1');

    expect(thread.id).toBe('thread-1');
    expect(runtime.requests.map((request) => request.method)).toEqual([
      'initialize',
      'thread/resume',
    ]);
    await client.dispose();
  });

  it.each([
    [{ kind: 'not_shown' }, { kind: 'not_shown' }],
    [
      { kind: 'not_in_project', projectId: 'project-a' },
      { kind: 'not_in_project', projectId: 'project-a' },
    ],
    [
      { kind: 'not_saved', projectId: 'project-a' },
      { kind: 'not_saved', projectId: 'project-a' },
    ],
    [
      { kind: 'project_unavailable', projectId: 'project-a' },
      { kind: 'project_unavailable', projectId: 'project-a' },
    ],
    [{ kind: 'from_a_newer_runtime' }, undefined],
    [undefined, undefined],
  ])(
    'reads how a thread stands with the account, and keeps the thread (%o)',
    async (sent, read) => {
      const runtime = fakeRuntime(8, { accountStanding: sent });
      const client = new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: 'agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        spawn: runtime.spawn,
      });

      const { thread } = await client.readThread('thread-1');

      expect(thread.id).toBe('thread-1');
      expect(thread.accountStanding).toEqual(read);
      expect((await client.resumeThread('thread-1')).accountStanding).toEqual(read);
      await client.dispose();
    },
  );

  it.each([true, false])(
    'knows whether the CLI adds the instructions of a project itself (%s)',
    async (cloudProjectInstructions) => {
      const runtime = fakeRuntime(8, { cloudProjectInstructions });
      const client = new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: 'agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        spawn: runtime.spawn,
      });

      expect(await client.offers('cloudProjectInstructions')).toBe(cloudProjectInstructions);
      await client.dispose();
    },
  );

  it('launches a replacement app-server after the workspace process exits', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await client.initialize();
    runtime.children[0]?.emit('exit', 1, null);
    const page = await client.listThreads({ cwd: '/workspace' });

    expect(page.threads).toHaveLength(1);
    expect(runtime.spawn).toHaveBeenCalledTimes(2);
    await client.dispose();
  });

  it('restarts the owned process in place and waits for the current CLI path to initialize', async () => {
    const runtime = fakeRuntime();
    let cliPath = '/opt/agi/bin/agi-old';
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: () => ({ ok: true, path: cliPath }),
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    await client.initialize();
    cliPath = '/opt/agi/bin/agi-current';

    await client.restart();

    expect(runtime.spawn).toHaveBeenNthCalledWith(
      1,
      '/opt/agi/bin/agi-old',
      ['app-server'],
      expect.any(Object),
    );
    expect(runtime.spawn).toHaveBeenNthCalledWith(
      2,
      '/opt/agi/bin/agi-current',
      ['app-server'],
      expect.any(Object),
    );
    expect(runtime.requests.map((request) => request.method)).toEqual([
      'initialize',
      'shutdown',
      'initialize',
    ]);
    await client.dispose();
  });

  it('preserves existing event subscriptions across an in-place restart', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const output = vi.fn();
    client.onEvent((event) => {
      if (event.type === 'output_delta') output(event.delta);
    });
    await client.initialize();

    await client.restart();
    runtime.stdout.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        method: 'turn/output_delta',
        params: { threadId: 'thread-1', turnId: 'turn-1', delta: 'after restart' },
      })}\n`,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(output).toHaveBeenCalledWith('after restart');
    await client.dispose();
  });

  it('notifies active UI adapters when the app-server disconnects', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const disconnected = vi.fn();
    client.onEvent((event) => {
      if (event.type === 'runtime_disconnected') disconnected(event.error);
    });
    await client.initialize();

    runtime.children[0]?.emit('exit', 1, null);

    expect(disconnected).toHaveBeenCalledWith(expect.stringContaining('exited'));
  });

  it('tells listeners the runtime stopped, not that it is restarting, when it is disposed', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const disconnected = vi.fn();
    client.onEvent((event) => {
      if (event.type === 'runtime_disconnected') disconnected(event.error);
    });
    await client.initialize();

    await client.dispose('The folder workspace was closed, so its AGI local runtime stopped.');

    expect(disconnected).toHaveBeenCalledWith(expect.stringContaining('was closed'));
    expect(disconnected).not.toHaveBeenCalledWith(expect.stringContaining('restarting'));
  });

  it('treats a closed stdout stream as a runtime disconnect', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const disconnected = vi.fn();
    client.onEvent((event) => {
      if (event.type === 'runtime_disconnected') disconnected(event.error);
    });
    await client.initialize();

    runtime.stdout.end();
    await vi.waitFor(
      () => expect(disconnected).toHaveBeenCalledWith(expect.stringContaining('closed stdout')),
      { timeout: 3_000 },
    );
    const child = runtime.children[0] as EventEmitter & { kill: ReturnType<typeof vi.fn> };
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it('reports the CLI stderr when it closes stdout and exits during startup', async () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const child = Object.assign(new EventEmitter(), {
      stdin,
      stdout,
      stderr,
      kill: vi.fn(() => true),
    });
    const spawn = vi.fn(() => {
      setImmediate(() => {
        stderr.write('Error: Current project is not trusted. Run `agi init`.\n');
        stdout.end();
        setTimeout(() => child.emit('exit', 1, null), 20);
      });
      return child;
    }) as unknown as SpawnLocalRuntime;
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn,
    });

    await expect(client.initialize()).rejects.toThrow('Current project is not trusted');
    await client.dispose();
  });

  it('forwards the workspace consent the editor recorded for the folder', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      workspaceConsentAtMs: () => 1_760_000_000_000,
      spawn: runtime.spawn,
    });
    try {
      await client.initialize();
      expect(vi.mocked(runtime.spawn).mock.calls[0]?.[1]).toEqual([
        'app-server',
        '--workspace-consent',
        '/workspace',
        '--workspace-consent-at-ms',
        '1760000000000',
      ]);
    } finally {
      await client.dispose();
    }
  });

  it('forwards no workspace consent when the editor withholds it', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      workspaceConsentAtMs: () => undefined,
      spawn: runtime.spawn,
    });
    try {
      await client.initialize();
      expect(vi.mocked(runtime.spawn).mock.calls[0]?.[1]).toEqual(['app-server']);
    } finally {
      await client.dispose();
    }
  });

  it('force-terminates a runtime that does not acknowledge shutdown', async () => {
    const runtime = fakeRuntime(8, { ignoreMethods: ['shutdown'] });
    const terminateProcessTree = vi.fn(async (child: ChildProcessWithoutNullStreams) => {
      child.emit('exit', null, 'SIGKILL');
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
      terminateProcessTree,
    });
    await client.initialize();
    vi.useFakeTimers();

    const disposing = client.dispose();
    await vi.advanceTimersByTimeAsync(10_000);
    await disposing;

    expect(terminateProcessTree).toHaveBeenCalledOnce();
  });

  it('closes the runtime input and lets it reap its own command trees before any hard kill', async () => {
    const runtime = fakeRuntime(8, { ignoreMethods: ['shutdown'] });
    const terminateProcessTree = vi.fn(async () => undefined);
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
      terminateProcessTree,
    });
    await client.initialize();
    const child = runtime.children[0] as EventEmitter & { stdin: PassThrough };
    child.stdin.once('finish', () => child.emit('exit', 0, null));
    vi.useFakeTimers();

    const disposing = client.dispose();
    await vi.advanceTimersByTimeAsync(7_000);
    await disposing;

    expect(terminateProcessTree).not.toHaveBeenCalled();
  });

  it('validates the shutdown acknowledgment before trusting a graceful exit', async () => {
    const runtime = fakeRuntime(8, {
      exitOnShutdown: false,
      shutdownResult: { acknowledged: 'yes' },
    });
    const terminateProcessTree = vi.fn(async (child: ChildProcessWithoutNullStreams) => {
      child.emit('exit', null, 'SIGKILL');
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
      terminateProcessTree,
    });
    await client.initialize();

    await client.dispose();

    expect(terminateProcessTree).toHaveBeenCalledOnce();
  });

  it('does not finish graceful disposal until the acknowledged child actually exits', async () => {
    const runtime = fakeRuntime(8, { exitOnShutdown: false });
    const terminateProcessTree = vi.fn(async () => undefined);
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
      terminateProcessTree,
    });
    await client.initialize();
    let settled = false;

    const disposing = client.dispose().then(() => {
      settled = true;
    });
    await new Promise((resolve) => setImmediate(resolve));

    expect(settled).toBe(false);
    expect(terminateProcessTree).not.toHaveBeenCalled();
    runtime.children[0]?.emit('exit', 0, null);
    await disposing;
    expect(settled).toBe(true);
  });

  it('notifies active UI adapters synchronously when configuration disposes the client', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    const disconnected = vi.fn();
    client.onEvent((event) => {
      if (event.type === 'runtime_disconnected') disconnected(event.error);
    });
    await client.initialize();

    const disposing = client.dispose();

    expect(disconnected).toHaveBeenCalledWith(expect.stringContaining('stopped'));
    expect(disconnected).not.toHaveBeenCalledWith(expect.stringContaining('restarting'));
    await disposing;
  });
  it('names the missing binary, the setting, and the required version on ENOENT', async () => {
    const enoent = Object.assign(new Error('spawn agi ENOENT'), { code: 'ENOENT' });
    const spawn = vi.fn(() => {
      const child = new EventEmitter() as EventEmitter & {
        stdin: PassThrough;
        stdout: PassThrough;
        stderr: PassThrough;
        pid?: number;
        kill: () => boolean;
      };
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = () => true;
      setImmediate(() => child.emit('error', enoent));
      return child as unknown as ChildProcessWithoutNullStreams;
    }) as unknown as SpawnLocalRuntime;

    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn,
    });

    await expect(client.initialize()).rejects.toThrow(/AGI_CLI_NOT_FOUND/u);
    await expect(client.initialize()).rejects.toThrow(/agiWorkforce\.cliPath/u);
    await expect(client.initialize()).rejects.toThrow(MINIMUM_SUPPORTED_RUNTIME_VERSION);
    await expect(client.initialize()).rejects.toThrow(/not on the PATH/u);
  });

  it('says the path does not exist when the setting points at a file', async () => {
    const enoent = Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
    const spawn = vi.fn(() => {
      const child = new EventEmitter() as EventEmitter & {
        stdin: PassThrough;
        stdout: PassThrough;
        stderr: PassThrough;
        kill: () => boolean;
      };
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = () => true;
      setImmediate(() => child.emit('error', enoent));
      return child as unknown as ChildProcessWithoutNullStreams;
    }) as unknown as SpawnLocalRuntime;

    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: '/opt/missing/agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn,
    });

    await expect(client.initialize()).rejects.toThrow(/No file exists at "\/opt\/missing\/agi"/u);
  });

  it('refuses an empty cliPath with a message that names the setting', async () => {
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: '   ',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: vi.fn() as unknown as SpawnLocalRuntime,
    });

    await expect(client.initialize()).rejects.toThrow(/agiWorkforce\.cliPath is empty/u);
  });

  it('explains an unrunnable binary instead of surfacing a bare EACCES', async () => {
    const denied = Object.assign(new Error('spawn EACCES'), { code: 'EACCES' });
    const spawn = vi.fn(() => {
      const child = new EventEmitter() as EventEmitter & {
        stdin: PassThrough;
        stdout: PassThrough;
        stderr: PassThrough;
        kill: () => boolean;
      };
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = () => true;
      setImmediate(() => child.emit('error', denied));
      return child as unknown as ChildProcessWithoutNullStreams;
    }) as unknown as SpawnLocalRuntime;

    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: '/opt/agi/agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn,
    });

    await expect(client.initialize()).rejects.toThrow(/AGI_CLI_NOT_EXECUTABLE/u);
    await expect(client.initialize()).rejects.toThrow(/execute permission/u);
  });
  it('retains the workspace refusal in blocked MCP list responses', async () => {
    const policyRefusal =
      "MCP server 'blocked' was not started: your workspace administrator has turned MCP servers off";
    const runtime = fakeRuntime(8, {
      mcpServers: {
        servers: [
          {
            name: 'blocked',
            transport: 'http',
            scope: 'user',
            status: 'blocked',
            policyRefusal,
            url: 'https://mcp.example.test/mcp',
          },
        ],
      },
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    expect((await client.listMcpServers()).servers[0]).toMatchObject({
      status: 'blocked',
      policyRefusal,
    });
    await client.dispose();
  });

  it('refuses blocked MCP list responses without an explanation', async () => {
    const runtime = fakeRuntime(8, {
      mcpServers: {
        servers: [
          {
            name: 'blocked',
            transport: 'http',
            scope: 'user',
            status: 'blocked',
          },
        ],
      },
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    await expect(client.listMcpServers()).rejects.toThrow();
    await client.dispose();
  });

  it('validates every protocol 8 response against its schema before returning it', async () => {
    const runtime = fakeRuntime();
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    expect(await client.accountStatus()).toMatchObject({ signedIn: true, source: 'cli' });
    const login = await client.startAccountLogin();
    expect(login.loginId).toBe('login-1');
    expect(await client.waitForAccountLogin(login.loginId, 5_000)).toMatchObject({
      outcome: 'completed',
    });
    expect((await client.accountToken()).token).toBe('fixture-token');
    const instructions = await client.contextInstructions('/workspace/apps/web');
    expect(instructions.files.map((file) => file.kind)).toEqual(['AGENTS.md', 'CLAUDE.md']);
    const listed = await client.listSkills();
    expect(listed.skills[0]?.scope).toBe('user');
    expect(listed.projectSkillsDigest).toBe('digest-of-the-listed-skills');
    expect((await client.setSkillEnabled('release-notes', false)).skills[0]?.enabled).toBe(false);
    expect(await client.setProjectSkillConsent(true, listed.projectSkillsDigest)).toMatchObject({
      consented: true,
    });
    expect((await client.listPlugins()).plugins[0]?.id).toBe('reviewer');
    expect((await client.setPluginEnabled('reviewer', false)).plugins[0]?.enabled).toBe(false);
    expect((await client.listMcpServers()).servers[0]?.status).toBe('needs_auth');
    expect(await client.loginMcpServer('github', 5_000)).toMatchObject({ status: 'authorized' });
    expect((await client.setMcpServerEnabled('github', false)).servers[0]?.disabled).toBe(true);
    expect(runtime.requests.find((request) => request.method === 'mcp/setEnabled')?.params).toEqual(
      { name: 'github', enabled: false },
    );
    expect((await client.listHooks()).hooks[0]?.scope).toBe('user');
    expect((await client.listAgents()).agents[0]?.trusted).toBe(false);
    expect((await client.readSettings()).permissionMode).toBe('ask');
    expect((await client.writeSettings({ defaultEffort: 'low' })).defaultEffort).toBe('low');
    expect((await client.listCommands()).commands[0]?.runnable).toBe(true);
    expect(await client.runCommand('skills')).toMatchObject({ kind: 'skills' });
    await expect(client.accountLogout()).resolves.toBeUndefined();

    const sent = runtime.requests.map((request) => request.method);
    expect(sent).toContain('account/status');
    expect(sent).toContain('settings/write');
    expect(
      runtime.requests.find((request) => request.method === 'initialize')?.params,
    ).toMatchObject({ protocolVersion: 8 });

    await client.dispose();
  });

  it('rejects a protocol 8 answer that does not match its declared shape', async () => {
    const runtime = fakeRuntime(8, { malformedV8: true });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.accountStatus()).rejects.toThrow();
    await expect(client.accountToken()).rejects.toThrow();
    await expect(client.contextInstructions()).rejects.toThrow();
    await expect(client.listSkills()).rejects.toThrow();
    await expect(client.listPlugins()).rejects.toThrow();
    await expect(client.listMcpServers()).rejects.toThrow();
    await expect(client.listHooks()).rejects.toThrow();
    await expect(client.listAgents()).rejects.toThrow();
    await expect(client.readSettings()).rejects.toThrow();
    await expect(client.listCommands()).rejects.toThrow();
    await expect(client.runCommand('skills')).rejects.toThrow();

    await client.dispose();
  });
});

// G4: the project MCP server approval flow (VSCODE-MCP-PROJECT-SERVER-TEST-BYPASSES-CONSENT-01).
describe('MCP server approval', () => {
  const approval = {
    name: 'repo-tools',
    scope: 'project',
    question: 'Start repo-tools from this project?',
    fingerprint: 'sha256:abc',
    launch: {
      project: '/workspace',
      program: 'node',
      args: ['server.js'],
      env: [{ name: 'TOKEN', notPassed: true }],
      files: ['.mcp.json'],
      headerNames: [],
      sandbox: 'sandboxed',
      futureField: 'ignored by this client',
    },
  };
  const client = (replies: NonNullable<Parameters<typeof fakeRuntime>[1]>['replies']) => {
    const runtime = fakeRuntime(8, { replies, initializeExtra: {} });
    return {
      runtime,
      client: new LocalRuntimeClient({
        workspaceTrusted: () => true,
        cliPath: '/usr/local/bin/agi',
        cwd: '/workspace',
        clientVersion: '0.3.0',
        spawn: runtime.spawn,
      }),
    };
  };

  it('reads the approval request by name and scope, leniently for launch details', async () => {
    const { runtime, client: c } = client({ 'mcp/approval/read': { result: approval } });
    const read = await c.readMcpApproval('repo-tools', 'project');
    expect(read.fingerprint).toBe('sha256:abc');
    expect(read.launch?.program).toBe('node');
    expect(runtime.requests.find((r) => r.method === 'mcp/approval/read')?.params).toEqual({
      name: 'repo-tools',
      scope: 'project',
    });
    await c.dispose();
  });

  it('grants by fingerprint, and returns the current request when the launch changed', async () => {
    const servers = {
      servers: [{ name: 'repo-tools', transport: 'stdio', scope: 'project', status: 'configured' }],
    };
    const granted = client({ 'mcp/approval/grant': { result: servers } });
    await expect(
      granted.client.grantMcpApproval('repo-tools', 'project', 'sha256:abc'),
    ).resolves.toEqual(expect.objectContaining({ status: 'granted' }));
    expect(granted.runtime.requests.find((r) => r.method === 'mcp/approval/grant')?.params).toEqual(
      { name: 'repo-tools', scope: 'project', fingerprint: 'sha256:abc' },
    );
    await granted.client.dispose();

    const stale = client({
      'mcp/approval/grant': {
        error: {
          code: MCP_APPROVAL_STALE_ERROR_CODE,
          message: 'stale',
          data: { ...approval, fingerprint: 'sha256:new' },
        },
      },
    });
    await expect(
      stale.client.grantMcpApproval('repo-tools', 'project', 'sha256:abc'),
    ).resolves.toEqual({
      status: 'stale',
      request: expect.objectContaining({ fingerprint: 'sha256:new' }),
    });
    await stale.client.dispose();

    const refused = client({
      'mcp/approval/grant': { error: { code: -32600, message: 'unknown server' } },
    });
    await expect(refused.client.grantMcpApproval('nope', 'project', 'x')).rejects.toThrow(
      'unknown server',
    );
    await refused.client.dispose();
  });

  it('reports whether the host offers MCP approval', async () => {
    const without = client({});
    await expect(without.client.offers('mcpApproval')).resolves.toBe(false);
    await without.client.dispose();
    const runtime = fakeRuntime(8, {
      initializeExtra: {
        capabilities: {
          threads: true,
          turns: true,
          streaming: true,
          approvals: true,
          tools: true,
          mcp: true,
          checkpoints: false,
          worktrees: false,
          models: true,
          mcpApproval: true,
        },
      },
    });
    const withCapability = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: '/usr/local/bin/agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
    await expect(withCapability.offers('mcpApproval')).resolves.toBe(true);
    await withCapability.dispose();
  });
});

// CLI-HANDOFF-RESPONSE-SHAPE-01: the host returns the handoff record and the admission bare.
describe('session handoff responses', () => {
  const record = {
    protocolVersion: 8,
    threadId: 'thread-1',
    fromEnvironment: 'local',
    toEnvironment: 'local',
  };
  const admission = { start: { kind: 'resume', threadId: 'thread-1' } };
  const clientWith = (replies: NonNullable<Parameters<typeof fakeRuntime>[1]>['replies']) => {
    const runtime = fakeRuntime(8, { replies });
    return new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: '/usr/local/bin/agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });
  };

  it('reads the record and the admission bare, as the host sends them', async () => {
    const bare = clientWith({
      'thread/handoff': { result: record },
      'thread/handoff/accept': { result: admission },
    });
    await expect(bare.handOffThread('thread-1', 'local')).resolves.toEqual(record);
    await expect(bare.acceptHandoff(record as never)).resolves.toEqual(admission);
    await bare.dispose();
  });
});

describe('moving a command to the background', () => {
  it('names the tool call and reads back the background command', async () => {
    const command = { id: 'shell_1', command: 'pnpm test', startedAt: 'now', state: 'running' };
    const stopped = { ...command, state: 'stopped', leftAProcess: true };
    const runtime = fakeRuntime(8, {
      initializeExtra: {
        capabilities: {
          threads: true,
          turns: true,
          streaming: true,
          approvals: true,
          tools: true,
          mcp: true,
          checkpoints: true,
          worktrees: true,
          models: true,
          backgroundCommands: true,
        },
      },
      replies: {
        'backgroundCommand/detach': { result: { command, output: 'so far' } },
        'backgroundCommand/stop': { result: { command: stopped, output: 'so far' } },
        'backgroundCommand/list': { result: { commands: [stopped] } },
      },
    });
    const client = new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
    });

    await expect(client.detachBackgroundCommand('thread-1', 'call-1')).resolves.toMatchObject({
      command: { id: 'shell_1', state: 'running' },
      output: 'so far',
    });
    expect(
      runtime.requests.find((request) => request.method === 'backgroundCommand/detach')?.params,
    ).toEqual({ threadId: 'thread-1', toolCallId: 'call-1' });
    // What Stop could not reach is told both in its answer and in the list.
    await expect(client.stopBackgroundCommand('thread-1', 'shell_1')).resolves.toMatchObject({
      command: { state: 'stopped', leftAProcess: true },
    });
    await expect(client.listBackgroundCommands('thread-1')).resolves.toMatchObject({
      commands: [{ id: 'shell_1', leftAProcess: true }],
    });
    await client.dispose();
  });
});

describe('questions a turn asks the editor', () => {
  const asked = (query: unknown) =>
    `${JSON.stringify({
      jsonrpc: '2.0',
      method: 'editor/requested',
      params: { threadId: 'thread-1', turnId: 'turn-1', requestId: 'request-1', query },
    })}\n`;
  const answers = (runtime: ReturnType<typeof fakeRuntime>) =>
    runtime.requests.filter((request) => request.method === 'editor/respond');
  const client = (
    runtime: ReturnType<typeof fakeRuntime>,
    answerEditor?: ConstructorParameters<typeof LocalRuntimeClient>[0]['answerEditor'],
  ) =>
    new LocalRuntimeClient({
      workspaceTrusted: () => true,
      cliPath: 'agi',
      cwd: '/workspace',
      clientVersion: '0.3.0',
      spawn: runtime.spawn,
      ...(answerEditor === undefined ? {} : { answerEditor }),
    });

  it('answers them for its own folder, whichever part of the extension runs the turn', async () => {
    const runtime = fakeRuntime(8, { replies: { 'editor/respond': { result: {} } } });
    const answerEditor = vi
      .fn()
      .mockResolvedValueOnce({ kind: 'openTabs', tabs: [], omitted: 0 })
      .mockRejectedValueOnce(new Error('tab groups are gone'));
    const editor = client(runtime, answerEditor);
    const heard = vi.fn();
    editor.onNotification(heard);
    await editor.initialize();
    expect(runtime.requests[0]?.params).toMatchObject({ editorContext: true });

    runtime.stdout.write(asked({ kind: 'openTabs' }));
    await vi.waitFor(() => expect(answers(runtime)).toHaveLength(1));
    expect(answerEditor).toHaveBeenCalledWith({ kind: 'openTabs' }, '/workspace');
    expect(answers(runtime)[0]?.params).toEqual({
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'request-1',
      answer: { kind: 'openTabs', tabs: [], omitted: 0 },
    });

    runtime.stdout.write(asked({ kind: 'problems' }));
    await vi.waitFor(() => expect(answers(runtime)).toHaveLength(2));
    expect(answers(runtime)[1]?.params).toMatchObject({ answer: { kind: 'unavailable' } });
    expect(heard).not.toHaveBeenCalled();
    await editor.dispose();
  });

  it('does not say it answers when nothing here can', async () => {
    const runtime = fakeRuntime();
    const editor = client(runtime);
    await editor.initialize();
    expect(runtime.requests[0]?.params).not.toHaveProperty('editorContext');
    await editor.dispose();
  });
});
