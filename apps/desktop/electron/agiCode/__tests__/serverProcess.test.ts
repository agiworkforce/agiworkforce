import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgiCodeStatus } from '@agiworkforce/local-runtime-contract';
import { agiCodeEnvironment, agiCodeHome, agiCodeProgram } from '../program';
import { EXCHANGE_TOKEN_LIFETIME_MS, isReadinessProof, mintExchangeToken } from '../exchangeToken';
import { portMemory } from '../serverPort';
import { createAgiCodeServer, type AgiCodeServer } from '../serverProcess';

const FAKE = path.join(__dirname, 'fixtures', 'fake-agi-code-server.mjs');

let home: string;
let record: string;
let statuses: AgiCodeStatus[];
let cookies: string;
let pids: number[];
let running: AgiCodeServer | null;
/** How long a request to a server that has gone takes to fail. */
let failsAfterMs: number;

/** A cookie jar of one, as the view's partition keeps the session for the shell's requests. */
const fetchWithSession: typeof fetch = async (url, init) => {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers as Record<string, string>),
      ...(cookies && init?.credentials !== 'omit' ? { cookie: cookies } : {}),
    },
  }).catch(async (error: unknown) => {
    await new Promise((resolve) => setTimeout(resolve, failsAfterMs));
    throw error;
  });
  const given = response.headers.get('set-cookie');
  if (given) cookies = given.split(';')[0] ?? '';
  return response;
};

function make(mode = '', program: string | null = process.execPath): AgiCodeServer {
  running = createAgiCodeServer({
    program: () => (program === null ? null : { command: program, args: [FAKE] }),
    home: () => home,
    environment: () => ({
      PATH: process.env['PATH'],
      FAKE_AGI_CODE_MODE: mode,
      FAKE_AGI_CODE_RECORD: record,
    }),
    ports: portMemory(() => path.join(home, 'ports.json')),
    spawn: (command, args, options) => {
      const child = spawn(command, args, options);
      if (child.pid !== undefined) pids.push(child.pid);
      return child;
    },
    fetch: (url, init) => fetchWithSession(url, init),
    onChange: (status) => statuses.push(status),
  });
  return running;
}

interface Recorded {
  boot: Record<string, unknown>;
  args: string[];
  seen: Array<Record<string, unknown>>;
}

const recorded = (): Recorded => JSON.parse(readFileSync(record, 'utf8')) as Recorded;

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'agi-code-home-'));
  record = path.join(home, 'record.json');
  statuses = [];
  cookies = '';
  pids = [];
  running = null;
  failsAfterMs = 0;
});

afterEach(async () => {
  await running?.stop();
  rmSync(home, { recursive: true, force: true });
});

describe('the AGI Code server this app starts', () => {
  it('starts on a loopback port of its own and hands the secrets over a pipe, never in arguments', async () => {
    const server = make();
    await server.start();

    expect(statuses).toEqual(['starting', 'ready']);
    expect(server.origin()).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(server.origin()).not.toContain(':4773');
    const { boot, args } = recorded();
    expect(boot).toMatchObject({
      mode: 'desktop',
      host: '127.0.0.1',
      t3Home: home,
      noBrowser: true,
    });
    expect(args).toEqual(['--bootstrap-fd', '3']);
    expect(String(boot['desktopExchangeSecret'])).toHaveLength(64);
  });

  it('comes back on the same address, where the page keeps unsent messages and themes', async () => {
    const first = make();
    await first.start();
    const address = first.origin();
    await first.stop();

    const second = make();
    await second.start();
    expect(second.origin()).toBe(address);
  });

  it('keeps the session to itself until the program that answers has proved whose it is', async () => {
    const first = make();
    await first.start();
    await first.signIn();
    await first.stop();

    await make().start();
    const asked = recorded().seen.filter(
      (entry) => entry['path'] === '/.well-known/t3/desktop-readiness',
    );
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((entry) => entry['signedIn'] === false)).toBe(true);
  });

  it('trades a token that works once', async () => {
    const server = make();
    await server.start();
    await server.signIn();

    expect(recorded().seen).toContainEqual({ exchange: true, replay: false });
    expect(cookies).toBe('agi_code_session=yes');
    expect(await server.environmentId()).toBe('env-1');
  });

  it('counts the work that is running, and says it does not know when the server does not say', async () => {
    const server = make();
    await server.start();
    expect(await server.runningTurns()).toBe(1);
    await server.stop();

    const deaf = make('deaf');
    await deaf.start();
    expect(await deaf.runningTurns()).toBeNull();
  });

  it('sends nothing to a program that cannot prove it is the one it started', async () => {
    const server = make('impostor');
    const start = server.start();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(server.status()).toBe('starting');
    expect(server.origin()).toBeNull();
    expect(server.launchedOrigin()).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(recorded().seen.some((entry) => 'exchange' in entry)).toBe(false);
    await server.stop();
    await start;
    expect(server.status()).toBe('stopped');
    expect(server.launchedOrigin()).toBeNull();
  });

  it('says why when the server ends before it is ready, and keeps what it printed', async () => {
    const server = make('exits');
    await server.start();
    expect(server.status()).toBe('failed');
    expect(server.failure()).toBe('start-failed');
    expect(server.details()).toContain('The database could not be opened.');
    expect(server.details()).toContain('<data folder>');
    expect(server.details()).not.toContain(home);
    expect(server.details()).toMatch(/port <port>/);
  });

  it('says that the program is missing', async () => {
    const server = make('', null);
    await server.start();
    expect(server.failure()).toBe('missing');
  });

  it('shows a server that stopped by itself soon after starting, and starts it again on request', async () => {
    const server = make('crashes');
    await server.start();
    expect(server.status()).toBe('ready');
    await expect.poll(() => server.status(), { timeout: 5_000 }).toBe('failed');
    expect(server.failure()).toBe('stopped');
    expect(server.origin()).toBeNull();
    await server.start();
    expect(server.status()).toBe('ready');
  });

  it('does not start beside a server that already owns the folder', async () => {
    mkdirSync(path.join(home, 'userdata'));
    const state = path.join(home, 'userdata', 'server-runtime.json');
    writeFileSync(state, JSON.stringify({ version: 1, pid: process.pid, port: 4773 }));
    const server = make();
    await server.start();
    expect(server.status()).toBe('open-elsewhere');
    expect(pids).toEqual([]);

    writeFileSync(state, JSON.stringify({ version: 1, pid: 2 ** 30, port: 4773 }));
    await server.start();
    expect(server.status()).toBe('ready');
  });

  it('ends the process when it stops, with a signal the server can finish on', async () => {
    const server = make();
    await server.start();
    await server.stop();
    expect(recorded().seen).toContainEqual({ stopped: true });
    expect(pids.every((pid) => !isAlive(pid))).toBe(true);
    expect(server.status()).toBe('stopped');
  });

  it.each(['stop', 'halt'] as const)(
    'stops the running work before it ends the server (%s), and signs in again for it',
    async (way) => {
      const server = make();
      await server.start();
      await server[way]();

      const ending = recorded().seen.filter((entry) => 'stopWork' in entry || 'stopped' in entry);
      expect(ending).toEqual([
        { stopWork: 401 },
        { stopWork: 200 },
        ...ending.slice(2).map(() => ({ stopped: true })),
      ]);
      expect(ending.length).toBeGreaterThan(2);
    },
  );

  it('ends a server that cannot stop its work, and says so in the details', async () => {
    const server = make('deaf');
    await server.start();
    await server.halt();

    expect(server.details()).toContain('The running work was not stopped (HTTP 500).');
    expect(recorded().seen).toContainEqual({ stopped: true });
  });

  it('starts nothing again when the server ends by itself while a person stops it', async () => {
    const server = make('crashes at stop');
    await server.start();
    failsAfterMs = 500;
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 120_000);
    try {
      cookies = 'agi_code_session=yes';
      await server.halt();
    } finally {
      clock.mockRestore();
    }

    expect(server.failure()).toBe('stopped');
    expect(pids).toHaveLength(1);
  });

  it('ends a start that had no program yet when a person stops it', async () => {
    const server = make();
    const starting = server.start();
    await server.stop();
    await starting;

    expect(server.status()).toBe('stopped');
    expect(pids.every((pid) => !isAlive(pid))).toBe(true);
  });

  it('ends a server that does not stop when asked', async () => {
    const server = make('stuck');
    await server.start();
    await server.stop();
    expect(pids.every((pid) => !isAlive(pid))).toBe(true);
  }, 20_000);

  it('starts one server for two callers', async () => {
    const server = make();
    await Promise.all([server.start(), server.start()]);
    expect(pids).toHaveLength(1);
  });

  it('leaves the screen that says it stopped when the person stops its work', async () => {
    const server = make();
    await server.start();
    await server.halt();
    expect(server.failure()).toBe('stopped');
    expect(await server.runningTurns()).toBe(0);
  });
});

describe('the exchange token', () => {
  it('names a time seconds away and differs every time', () => {
    const now = 1_000_000;
    const first = mintExchangeToken('secret', now);
    expect(EXCHANGE_TOKEN_LIFETIME_MS).toBeLessThanOrEqual(30_000);
    expect(Number(first.split('.')[0])).toBe(now + EXCHANGE_TOKEN_LIFETIME_MS);
    expect(mintExchangeToken('secret', now)).not.toBe(first);
    expect(first).not.toContain('secret');
  });

  it('takes no proof made with another secret', () => {
    expect(isReadinessProof('secret', 'challenge', '')).toBe(false);
    expect(isReadinessProof('secret', 'challenge', 'a'.repeat(64))).toBe(false);
  });
});

describe('what the server is started with', () => {
  it('reads the program from the bundle, and from the environment only in a run from source', () => {
    const environment = { AGI_DESKTOP_CODE_SERVER: FAKE };
    expect(agiCodeProgram({ packaged: false, resourcesPath: home, environment })?.command).toBe(
      FAKE,
    );
    expect(agiCodeProgram({ packaged: true, resourcesPath: home, environment })).toBeNull();
    expect(agiCodeProgram({ packaged: false, resourcesPath: home, environment: {} })).toBeNull();
  });

  it('uses the folder the AGI Code app uses', () => {
    expect(agiCodeHome({})).toMatch(/\.agi-code$/);
    expect(agiCodeHome({ AGI_CODE_HOME: home })).toBe(home);
    expect(agiCodeHome({ AGI_CODE_HOME: 'relative' })).toMatch(/\.agi-code$/);
  });

  it('keeps settings meant for another server out', () => {
    expect(
      agiCodeEnvironment(
        {
          PATH: '/bin',
          AGI_CODE_PORT: '1',
          T3CODE_HOME: '/x',
          ELECTRON_RUN_AS_NODE: '1',
          NODE_OPTIONS: '--require /tmp/x.js',
          OPENSSL_CONF: '/tmp/x.cnf',
          DYLD_INSERT_LIBRARIES: '/tmp/x.dylib',
          LD_PRELOAD: '/tmp/x.so',
        },
        { AGI_CODE_AGI_PATH: '/agi' },
      ),
    ).toEqual({ PATH: '/bin', AGI_CODE_AGI_PATH: '/agi' });
  });
});
