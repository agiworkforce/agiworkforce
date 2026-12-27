import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';
import { activate, deactivate } from '../extension';
import type { LocalRuntimeClient, SpawnLocalRuntime } from '../integrations/localRuntimeClient';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';

type LocalRuntimePoolModule = typeof import('../integrations/localRuntimePool');

const opened = vi.hoisted(() => ({ pools: [] as unknown[] }));

vi.mock('../integrations/localRuntimePool', async (importOriginal) => {
  const original = await importOriginal<LocalRuntimePoolModule>();
  return {
    ...original,
    LocalRuntimePool: class extends original.LocalRuntimePool {
      constructor(...args: ConstructorParameters<typeof original.LocalRuntimePool>) {
        super(...args);
        opened.pools.push(this);
      }
    },
  };
});

type Child = EventEmitter & {
  stdin: PassThrough;
  stdout: PassThrough;
  stderr: PassThrough;
  kill: () => boolean;
};

const REPLY = 'AGI Code: Restarting the AGI CLI now stops 1 running reply.';
const UNKNOWN_COMMANDS = ' Commands still running in the background stop too.';

function activeTurn(turnId: string) {
  return {
    turnId,
    partialResponse: '',
    nextDeltaIndex: 0,
    nextEventSequence: 0,
    pendingApprovals: [],
  };
}

function turnCompleted(threadId: string | undefined, turnId: string): string {
  return `${JSON.stringify({
    jsonrpc: '2.0',
    method: 'turn/completed',
    params: {
      threadId,
      turnId,
      status: 'completed',
      response: 'done',
      inputTokens: 1,
      outputTokens: 1,
    },
  })}\n`;
}

function fakeCli() {
  const said = {
    capabilities: {} as Record<string, boolean>,
    running: new Map<string, string>(),
    commands: 0,
    answers: true,
    aroundReconnect: undefined as { before?: string; after?: string } | undefined,
  };
  const children: Child[] = [];
  const args: string[][] = [];
  let turns = 0;
  const spawn = ((_command: string, childArgs: readonly string[]) => {
    args.push([...childArgs]);
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: () => true,
    }) as Child;
    children.push(child);
    let buffer = '';
    child.stdin.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim() === '') continue;
        const { id, method, params } = JSON.parse(line) as {
          id: number;
          method: string;
          params?: { threadId?: string };
        };
        const result =
          method === 'initialize'
            ? {
                serverInfo: { name: 'agiworkforce-app-server', title: 'AGI', version: '1.7.1' },
                protocolVersion: 8,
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
                  ...said.capabilities,
                },
              }
            : method === 'turn/start'
              ? {
                  turn: { id: `turn-${++turns}`, threadId: params?.threadId, status: 'running' },
                }
              : method === 'thread/reconnect'
                ? {
                    thread: threadOf(params?.threadId ?? ''),
                    ...(said.running.has(params?.threadId ?? '')
                      ? { activeTurn: activeTurn(said.running.get(params?.threadId ?? '')!) }
                      : {}),
                  }
                : method === 'backgroundCommand/list'
                  ? {
                      commands: Array.from({ length: said.commands }, (_, index) => ({
                        id: `job-${index}`,
                        command: 'npm run dev',
                        state: 'running',
                        startedAt: '2026-12-26T10:00:00.000Z',
                      })),
                    }
                  : { acknowledged: true };
        if (method === 'thread/reconnect' && !said.answers) continue;
        const around = method === 'thread/reconnect' ? said.aroundReconnect : undefined;
        child.stdout.write(
          `${around?.before ?? ''}${JSON.stringify({ jsonrpc: '2.0', id, result })}\n${around?.after ?? ''}`,
        );
        if (method === 'shutdown') setImmediate(() => child.emit('exit', 0, null));
      }
    });
    return child;
  }) as unknown as SpawnLocalRuntime;
  return {
    said,
    spawn,
    children,
    args,
    endTurn(threadId: string, turnId: string) {
      children.at(-1)!.stdout.write(turnCompleted(threadId, turnId));
    },
  };
}

function threadOf(id: string) {
  return {
    id,
    title: id,
    cwd: '/workspace',
    model: 'auto',
    trustMode: 'byok',
    status: 'running',
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-26T10:00:00.000Z',
    createdBy: 'vscode',
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

function changeSetting(key: string): void {
  const listeners = vi
    .mocked(vscode.workspace.onDidChangeConfiguration)
    .mock.calls.map(([listener]) => listener);
  for (const listener of listeners) {
    listener({ affectsConfiguration: (section) => section === `agiWorkforce.${key}` });
  }
}

describe('a setting that restarts the local runtime', () => {
  let cli: ReturnType<typeof fakeCli>;
  let pool: LocalRuntimePool;
  let client: LocalRuntimeClient;

  const startTurn = (threadId = 'thread-1') =>
    client.startTurn({
      threadId,
      cwd: '/workspace',
      input: [{ type: 'text', text: 'Fix the clock', text_elements: [] }],
      agentMode: 'ask',
    });

  beforeEach(() => {
    vi.clearAllMocks();
    __resetSubsystemHealthForTests();
    opened.pools.length = 0;
    vscode.workspace.isTrusted = true;
    vi.mocked(vscode.window.showWarningMessage).mockReset().mockResolvedValue(undefined);
    vi.mocked(vscode.window.showInformationMessage).mockReset().mockResolvedValue(undefined);
    activate(new vscode.ExtensionContext());
    pool = opened.pools[0] as LocalRuntimePool;
    client = pool.forWorkspace('/workspace');
    cli = fakeCli();
    Object.assign((client as unknown as { options: Record<string, unknown> }).options, {
      spawn: cli.spawn,
      cliPath: 'agi',
    });
  });

  afterEach(async () => {
    await deactivate();
    vi.restoreAllMocks();
    __resetSubsystemHealthForTests();
  });

  it('switches memory after the running reply has ended, says so, and asks nothing', async () => {
    const { id } = await startTurn();

    changeSetting('memory.enabled');
    await settle();

    expect(cli.children).toHaveLength(1);
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      `AGI Code: This takes effect when 1 running reply has ended. New messages wait until then.${UNKNOWN_COMMANDS}`,
    );

    cli.endTurn('thread-1', id);
    await vi.waitFor(() => expect(cli.children).toHaveLength(2));
  });

  it('waits for every running reply, not only the first', async () => {
    const first = await startTurn('thread-1');
    const second = await startTurn('thread-2');

    changeSetting('memory.enabled');
    cli.endTurn('thread-1', first.id);
    await settle();
    expect(cli.children).toHaveLength(1);

    cli.endTurn('thread-2', second.id);
    await vi.waitFor(() => expect(cli.children).toHaveLength(2));
  });

  it('starts the next message only after the waiting restart, with the new setting', async () => {
    const { id } = await startTurn();
    changeSetting('memory.enabled');

    let ready = false;
    const lease = pool.startingTurn('/workspace').then((turn) => {
      ready = true;
      return turn;
    });
    await settle();
    expect(ready).toBe(false);

    cli.endTurn('thread-1', id);
    (await lease).done();
    expect(cli.children).toHaveLength(2);
    await expect(startTurn('thread-2')).resolves.toMatchObject({ id: 'turn-2' });
  });

  it('lets a waiting message be stopped without touching the running reply', async () => {
    await startTurn();
    changeSetting('memory.enabled');
    const stop = new AbortController();
    const waiting = pool.startingTurn('/workspace', stop.signal);
    stop.abort();
    await expect(waiting).rejects.toThrow();
    expect(cli.children).toHaveLength(1);
  });

  it('does not restart under a message that is still being prepared', async () => {
    const lease = await pool.startingTurn('/workspace');
    changeSetting('memory.enabled');
    await settle();
    expect(cli.children).toHaveLength(0);

    const { id } = await startTurn();
    lease.started();
    expect(pool.runningReplies()).toBe(1);
    cli.endTurn('thread-1', id);
    await settle();
    expect(cli.children).toHaveLength(1);

    lease.done();
    await vi.waitFor(() => expect(cli.children).toHaveLength(2));
  });

  it.each(['cliPath', 'apiEndpoint'])(
    'asks before %s stops a running reply, and keeps the reply unless the answer is to restart',
    async (key) => {
      if (key === 'apiEndpoint') {
        vi.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
          get: (name: string, fallback: unknown) =>
            name === 'apiEndpoint' ? 'http://localhost:3000/api/llm/v1' : fallback,
          update: vi.fn(),
          has: () => true,
          inspect: () => ({ globalValue: 'http://localhost:3000/api/llm/v1' }),
        } as never);
      }
      const { id } = await startTurn();

      changeSetting(key);
      await settle();

      expect(vscode.window.showWarningMessage).toHaveBeenCalledExactlyOnceWith(
        `${REPLY}${UNKNOWN_COMMANDS}`,
        'Restart now',
        'When replies end',
      );
      expect(cli.children).toHaveLength(1);
      cli.endTurn('thread-1', id);
      await vi.waitFor(() => expect(cli.children).toHaveLength(2));
    },
  );

  it('restarts at once when that is the answer', async () => {
    await startTurn();
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Restart now' as never);

    changeSetting('cliPath');

    await vi.waitFor(() => expect(cli.children).toHaveLength(2));
    await settle();
    expect(cli.children).toHaveLength(2);
  });

  it('asks before the restart command stops a running reply', async () => {
    const restart = vi
      .mocked(vscode.commands.registerCommand)
      .mock.calls.find(([id]) => id === 'agi-workforce.restartLocalRuntime')![1];
    await startTurn();

    await restart();

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      `${REPLY}${UNKNOWN_COMMANDS}`,
      'Restart now',
      'When replies end',
    );
    expect(cli.children).toHaveLength(1);
  });

  it('restarts at once, without a question, when nothing runs', async () => {
    await client.initialize();
    changeSetting('memory.enabled');
    await vi.waitFor(() => expect(cli.children).toHaveLength(2));
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  describe('counts the running replies the way the CLI does', () => {
    beforeEach(() => {
      cli.said.capabilities = { reconnect: true };
      Object.assign(pool, { runningWorkCheckMs: 30 });
    });

    it.each(['before', 'after'] as const)(
      'when the end of a reply arrives just %s the answer to a reconnect',
      async (side) => {
        cli.said.running.set('thread-9', 'turn-x');
        cli.said.aroundReconnect = { [side]: turnCompleted('thread-9', 'turn-x') };
        await expect(client.reconnectThread('thread-9')).resolves.toMatchObject({
          turnId: 'turn-x',
        });
        cli.said.running.clear();
        cli.said.aroundReconnect = undefined;
        expect(pool.runningReplies()).toBe(0);

        changeSetting('memory.enabled');
        await vi.waitFor(() => expect(cli.children).toHaveLength(2));
      },
    );

    it('when a reply ends while a reconnect to it is open', async () => {
      const { id } = await startTurn();
      cli.said.running.set('thread-1', id);
      cli.said.aroundReconnect = { before: turnCompleted('thread-1', id) };
      await client.reconnectThread('thread-1');
      expect(pool.runningReplies()).toBe(0);
    });

    it('when the message that ended a reply was lost', async () => {
      const { id } = await startTurn();
      const lease = await pool.startingTurn('/workspace');
      lease.started();
      cli.said.running.set('thread-1', id);
      changeSetting('memory.enabled');
      const next = pool.startingTurn('/workspace');
      await settle();
      await settle();
      expect(cli.children).toHaveLength(1);

      cli.said.running.clear();

      await vi.waitFor(() => expect(cli.children).toHaveLength(2));
      (await next).done();
    });

    it('as soon as the CLI says that it left messages out', async () => {
      Object.assign(pool, { runningWorkCheckMs: 60_000 });
      const { id } = await startTurn();
      cli.said.running.set('thread-1', id);
      changeSetting('memory.enabled');
      await settle();
      cli.said.running.clear();
      await settle();
      expect(cli.children).toHaveLength(1);
      cli.children[0]!.stdout.write(
        `${JSON.stringify({ jsonrpc: '2.0', method: 'server/warning', params: { code: 'notification_lag', skipped: 3 } })}\n`,
      );
      await vi.waitFor(() => expect(cli.children).toHaveLength(2));
    });

    it('and does not wait for a CLI that answers nothing any more', async () => {
      await startTurn();
      vi.spyOn(client, 'reconnectThread').mockRejectedValue(new Error('request timed out'));
      changeSetting('memory.enabled');
      await vi.waitFor(() => expect(cli.children).toHaveLength(2));
      expect(client.reconnectThread).toHaveBeenCalledTimes(3);
    });

    it('and restarts once for two changes in a row', async () => {
      const { id } = await startTurn();
      cli.said.running.set('thread-1', id);
      changeSetting('memory.enabled');
      await settle();
      vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Restart now' as never);
      changeSetting('cliPath');
      await vi.waitFor(() => expect(cli.children).toHaveLength(2));
      await settle();
      await settle();
      expect(cli.children).toHaveLength(2);
    });

    it('and never asks about a reply that is over', async () => {
      await startTurn();
      changeSetting('cliPath');
      await vi.waitFor(() => expect(cli.children).toHaveLength(2));
      expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    });
  });

  describe('with commands in the background', () => {
    const restartCommand = () =>
      vi
        .mocked(vscode.commands.registerCommand)
        .mock.calls.find(([id]) => id === 'agi-workforce.restartLocalRuntime')![1];

    beforeEach(() => {
      cli.said.capabilities = { reconnect: true, backgroundCommands: true };
    });

    it.each([
      [0, ''],
      [1, ' 1 command still running in the background stops too.'],
      [2, ' 2 commands still running in the background stop too.'],
    ])('says in the question that %i of them stop', async (commands, sentence) => {
      const { id } = await startTurn();
      cli.said.running.set('thread-1', id);
      cli.said.commands = commands;
      changeSetting('cliPath');
      await vi.waitFor(() =>
        expect(vscode.window.showWarningMessage).toHaveBeenCalledExactlyOnceWith(
          `${REPLY}${sentence}`,
          'Restart now',
          'When replies end',
        ),
      );
    });

    it('asks before it stops them when no reply runs, and leaves them alone on Not now', async () => {
      const { id } = await startTurn();
      cli.endTurn('thread-1', id);
      cli.said.commands = 1;
      await settle();

      for (const change of [
        () => changeSetting('cliPath'),
        () => changeSetting('memory.enabled'),
        () => void restartCommand()(),
      ]) {
        vi.mocked(vscode.window.showWarningMessage)
          .mockClear()
          .mockResolvedValueOnce('Not now' as never);
        change();
        await vi.waitFor(() =>
          expect(vscode.window.showWarningMessage).toHaveBeenCalledExactlyOnceWith(
            'AGI Code: Restarting the AGI CLI now stops 1 command that is still running in the background.',
            'Restart now',
            'Not now',
          ),
        );
        await settle();
        expect(cli.children).toHaveLength(1);
      }
      expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
        'AGI Code: Nothing was stopped. The change takes effect the next time the AGI CLI starts.',
      );

      vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce('Restart now' as never);
      changeSetting('cliPath');
      await vi.waitFor(() => expect(cli.children).toHaveLength(2));
    });
  });
});
