import {
  existsSync,
  linkSync,
  mkdirSync,
  promises as fs,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BROWSER_BRIDGE_ROUTES,
  BROWSER_COMMAND_PROTOCOL_VERSION,
  BROWSER_COMMAND_POLL_WINDOW_MS,
  NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
  NATIVE_BROWSER_POLL_MESSAGE,
  NATIVE_BROWSER_RESULT_MESSAGE,
  NATIVE_MESSAGING_HOST_NAME,
  PAIR_CODE_LENGTH,
} from '@agiworkforce/types';
import { blockStoreFile } from './blockedStoreFile';

let userData: string;
let appPath: string;
let home: string;

vi.mock('electron', () => ({
  app: {
    getPath: () => userData,
    getAppPath: () => appPath,
  },
}));

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';

beforeAll(async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-bridge-'));
  userData = path.join(base, 'userData');
  appPath = path.join(base, 'app');
  home = path.join(base, 'home');
  mkdirSync(userData, { recursive: true });
  mkdirSync(path.join(appPath, 'electron', 'dist'), { recursive: true });
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(appPath, 'electron', 'dist', 'native-host.cjs'), '// host\n');
});

afterAll(async () => {
  await fs.rm(path.dirname(userData), { recursive: true, force: true });
});

async function freshBridge(
  overrides: Partial<
    Parameters<typeof import('../browser/bridgeServer').startBrowserBridge>[0]
  > = {},
) {
  vi.resetModules();
  const pairingStore = await import('../browser/pairingStore');
  pairingStore.resetPairingCacheForTests();
  const bridge = await import('../browser/bridgeServer');
  const localClient = await import('../browser/localClient');
  bridge.resetBridgeForTests();
  const port = await bridge.startBrowserBridge({
    onStateChanged: () => undefined,
    onPairRequest: () => undefined,
    port: 0,
    home,
    ...overrides,
  });
  return { bridge, pairingStore, localClient, port };
}

describe('native message framing', () => {
  it('round-trips a message across split chunks', async () => {
    const { createNativeMessageReader, encodeNativeMessage } = await import('../browser/framing');
    const encoded = encodeNativeMessage({ id: 'a', message: { type: 'ping' } });
    const reader = createNativeMessageReader();

    expect(reader.push(encoded.subarray(0, 3))).toEqual([]);
    expect(reader.push(encoded.subarray(3))).toEqual([{ id: 'a', message: { type: 'ping' } }]);
    expect(reader.pending()).toBe(0);
  });

  it('refuses a length prefix beyond the accepted size', async () => {
    const { createNativeMessageReader, MAX_INBOUND_MESSAGE_BYTES } =
      await import('../browser/framing');
    const header = Buffer.alloc(4);
    header.writeUInt32LE(MAX_INBOUND_MESSAGE_BYTES + 1, 0);
    expect(() => createNativeMessageReader().push(header)).toThrow(/accepted size/);
  });
});

describe('native session handshake', () => {
  it('accepts an unsigned connect, then requires a matching MAC', async () => {
    const { NativeSession, signPayload } = await import('../browser/envelope');
    const session = new NativeSession(`chrome-extension://${EXTENSION_ID}/`);
    const now = Date.now();

    session.authenticate(
      {
        id: 'r1',
        timestamp: now,
        mac: null,
        message: { type: 'connect', extension_id: EXTENSION_ID },
      },
      now,
    );
    expect(session.extensionId).toBe(EXTENSION_ID);

    const message = { type: 'ping' };
    const mac = signPayload(session.secret, 'r2', now, message);
    expect(() =>
      session.authenticate({ id: 'r2', timestamp: now, mac, message }, now),
    ).not.toThrow();
    expect(() => session.authenticate({ id: 'r2', timestamp: now, mac, message }, now)).toThrow(
      /replay/i,
    );
  });

  it('refuses a connect that does not match the launch origin', async () => {
    const { NativeSession } = await import('../browser/envelope');
    const session = new NativeSession(`chrome-extension://${EXTENSION_ID}/`);
    const now = Date.now();
    expect(() =>
      session.authenticate(
        {
          id: 'r1',
          timestamp: now,
          mac: null,
          message: { type: 'connect', extension_id: 'ponmlkjihgfedcbaponmlkjihgfedcba' },
        },
        now,
      ),
    ).toThrow(/launch origin/);
  });

  it('refuses an unsigned request before the handshake and an expired envelope', async () => {
    const { NativeSession } = await import('../browser/envelope');
    const session = new NativeSession();
    const now = Date.now();
    expect(() =>
      session.authenticate({ id: 'r1', timestamp: now, mac: null, message: { type: 'ping' } }, now),
    ).toThrow(/before the authenticated connect handshake/);
    expect(() =>
      session.authenticate(
        {
          id: 'r2',
          timestamp: now - 60_000,
          mac: null,
          message: { type: 'connect', extension_id: EXTENSION_ID },
        },
        now,
      ),
    ).toThrow(/expired/);
  });

  it('signs a response the extension can verify over the body alone', async () => {
    const { NativeSession } = await import('../browser/envelope');
    const session = new NativeSession();
    const now = Date.now();
    session.authenticate(
      {
        id: 'r1',
        timestamp: now,
        mac: null,
        message: { type: 'connect', extension_id: EXTENSION_ID },
      },
      now,
    );

    const signed = session.signResponse('r1', { success: true }, now);
    const body: Record<string, unknown> = { ...signed };
    delete body['id'];
    delete body['mac'];
    delete body['timestamp'];

    const expected = createHmac('sha256', session.secret)
      .update(`r1|${now}|${JSON.stringify(body)}`)
      .digest('hex');
    expect(signed['mac']).toBe(expected);
  });
});

describe('loopback pairing bridge', () => {
  let context: Awaited<ReturnType<typeof freshBridge>>;
  let shown: Array<{ requestId: string; extensionId: string; code: string }>;
  const OTHER_EXTENSION = 'ponmlkjihgfedcbaponmlkjihgfedcba';
  const fromExtension = (id = EXTENSION_ID) => ({
    'Content-Type': 'application/json',
    Origin: `chrome-extension://${id}`,
  });

  beforeEach(async () => {
    shown = [];
    context = await freshBridge({ onPairRequest: (prompt) => shown.push(prompt) });
    // The pairing lives on disk, so one test's would be the next one's start.
    context.pairingStore.clearPairing();
  });

  /** Opens a pairing as the extension does, and answers with what the app showed for it. */
  async function requestPairing(id = EXTENSION_ID) {
    const response = await fetch(url('/pair/request'), {
      method: 'POST',
      headers: fromExtension(id),
      body: JSON.stringify({ extensionId: id }),
    });
    await vi.waitFor(() => expect(shown.at(-1)?.extensionId).toBe(id));
    return { response, prompt: shown.at(-1) as (typeof shown)[number] };
  }

  afterEach(async () => {
    await context.bridge.stopBrowserBridge();
  });

  function url(route: string): string {
    return `http://127.0.0.1:${context.port}${route}`;
  }

  it('stands down rather than fighting another app for the bridge port', async () => {
    const taken = context.port;
    const second = await (async () => {
      vi.resetModules();
      const bridge = await import('../browser/bridgeServer');
      bridge.resetBridgeForTests();
      return bridge;
    })();

    const secondHome = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-bridge-second-'));
    await expect(
      second.startBrowserBridge({
        onStateChanged: () => undefined,
        onPairRequest: () => undefined,
        port: taken,
        home: secondHome,
      }),
    ).rejects.toThrow(/already using the browser bridge on port/);
    expect(second.pairingState().unavailableReason).toMatch(
      /already using the browser bridge on port/,
    );
    expect(context.bridge.pairingState().unavailableReason).toBeNull();

    // The app that lost keeps its hands off the file the running one published,
    // which is the only thing a local client reads to find the bridge.
    await expect(
      fs.stat(path.join(secondHome, '.agiworkforce', 'desktop-bridge.json')),
    ).rejects.toThrow();
    // And the one that had the port is untouched.
    expect(context.bridge.pairingState().bridgeListening).toBe(true);
    await fs.rm(secondHome, { recursive: true, force: true });
  });

  it('binds loopback only', () => {
    expect(context.bridge.isLoopbackAddress('127.0.0.1')).toBe(true);
    expect(context.bridge.isLoopbackAddress('::ffff:127.0.0.1')).toBe(true);
    expect(context.bridge.isLoopbackAddress('192.168.1.4')).toBe(false);
    expect(context.bridge.pairingState().bridgeListening).toBe(true);
  });

  it('refuses a web page origin', async () => {
    const response = await fetch(url('/pair/request'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ extensionId: EXTENSION_ID }),
    });
    expect(response.status).toBe(403);
  });

  it('keeps the code off the request response and off the state a page reads, and pairs only with it', async () => {
    const { response, prompt } = await requestPairing();
    const opened = (await response.json()) as Record<string, unknown>;
    expect(opened['codeLength']).toBe(PAIR_CODE_LENGTH);
    expect(prompt.code).toHaveLength(PAIR_CODE_LENGTH);
    expect(JSON.stringify(opened)).not.toContain(prompt.code);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();

    const waiting = context.bridge.pairingState().pendingRequest;
    expect(waiting).toEqual({
      requestId: opened['requestId'],
      extensionId: EXTENSION_ID,
      expiresAtMs: expect.any(Number),
    });
    expect(JSON.stringify(context.bridge.pairingState())).not.toContain(prompt.code);

    const wrong = await fetch(url('/pair/confirm'), {
      method: 'POST',
      headers: fromExtension(),
      body: JSON.stringify({ requestId: opened['requestId'], code: 'AAAAAAAA' }),
    });
    expect(wrong.status).toBe(401);

    const confirmed = await fetch(url('/pair/confirm'), {
      method: 'POST',
      headers: fromExtension(),
      body: JSON.stringify({ requestId: opened['requestId'], code: prompt.code }),
    });
    const issued = (await confirmed.json()) as Record<string, unknown>;
    expect(issued['nativeHostManifestInstalled']).toBe(true);
    expect(String(issued['token'])).toMatch(/^[a-f0-9]{64}$/);
    expect(context.bridge.pairingState().paired).toBe(true);
    expect(context.bridge.pairingState().hostInstalled).toBe(true);
  });

  // A page, a sandboxed frame and a script with no browser behind it can each
  // name any extension in a body. What they cannot do is send that
  // extension's Origin, so the pairing is bound to it.
  it.each([
    ['a sandboxed frame', { Origin: 'null' }],
    ['a caller that sends no Origin', {}],
    ['the hosted page', { Origin: 'https://agiworkforce.com' }],
    ['another extension', { Origin: `chrome-extension://${OTHER_EXTENSION}` }],
    [
      'an origin that only starts like an extension',
      { Origin: `chrome-extension://${EXTENSION_ID}.evil.example` },
    ],
  ])('opens no pairing for an extension when asked by %s', async (_label, origin) => {
    const response = await fetch(url('/pair/request'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...origin },
      body: JSON.stringify({ extensionId: EXTENSION_ID }),
    });

    expect(response.status).toBe(403);
    expect(context.bridge.pairingState().pendingRequest).toBeNull();
    expect(shown).toEqual([]);
  });

  it('lets only the extension a pairing is for confirm it, even with the right code', async () => {
    const { response, prompt } = await requestPairing();
    const { requestId } = (await response.json()) as { requestId: string };
    const confirm = (headers: Record<string, string>) =>
      fetch(url('/pair/confirm'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ requestId, code: prompt.code }),
      });

    expect((await confirm({ 'Content-Type': 'application/json' })).status).toBe(403);
    expect((await confirm({ 'Content-Type': 'application/json', Origin: 'null' })).status).toBe(
      403,
    );
    expect((await confirm(fromExtension(OTHER_EXTENSION))).status).toBe(401);
    expect(context.bridge.pairingState().paired).toBe(false);

    expect((await confirm(fromExtension())).status).toBe(200);
    expect(context.bridge.pairingState().extensionId).toBe(EXTENSION_ID);
  });

  it('reads no more of a body than a route takes, and none past what it declares', async () => {
    const tooLong = await fetch(url('/pair/request'), {
      method: 'POST',
      headers: fromExtension(),
      body: JSON.stringify({ extensionId: EXTENSION_ID, padding: 'x'.repeat(8 * 1024) }),
    }).then(
      (response) => response.status,
      () => 'closed',
    );

    expect([400, 'closed']).toContain(tooLong);
    expect(context.bridge.pairingState().pendingRequest).toBeNull();
  });

  it('answers a native message with no token before reading what it carries', async () => {
    const response = await fetch(url('/native/message'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ this is not JSON, and would be refused as such if it were read',
    });

    expect(response.status).toBe(401);
  });

  /**
   * The routes come from the contract, not from a list here, so a route added
   * later is checked the day it exists. Two of them are the pairing handshake
   * itself, which cannot present a token because issuing one is what it does;
   * they are held to the code the user reads off their own screen instead,
   * which the case above proves, and neither one acts on the browser.
   */
  const ISSUES_THE_GRANT: readonly string[] = [
    BROWSER_BRIDGE_ROUTES.pairRequest,
    BROWSER_BRIDGE_ROUTES.pairConfirm,
  ];

  it('refuses every route that acts on the browser to a caller holding no grant', async () => {
    const routes = Object.values(BROWSER_BRIDGE_ROUTES);
    expect(routes.length).toBeGreaterThan(0);

    const privileged = routes.filter((route) => !ISSUES_THE_GRANT.includes(route));
    expect(privileged).toHaveLength(routes.length - ISSUES_THE_GRANT.length);

    for (const route of privileged) {
      const response = await fetch(url(route), {
        method: 'POST',
        headers: fromExtension(),
        body: JSON.stringify({
          version: 1,
          extensionId: EXTENSION_ID,
          message: { type: 'ping' },
          command: 'browser_read_page',
          args: {},
          client: { name: 'agi' },
        }),
      });
      expect(response.status, route).toBe(401);
    }
  });

  it('refuses every route to a caller that is not on this machine', async () => {
    for (const route of Object.values(BROWSER_BRIDGE_ROUTES)) {
      const response = await fetch(url(route), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
        body: JSON.stringify({ extensionId: EXTENSION_ID }),
      });
      expect(response.status, route).toBe(403);
    }
  });

  it('refuses a native message without the host token', async () => {
    const response = await fetch(url('/native/message'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ extensionId: EXTENSION_ID, message: { type: 'ping' } }),
    });
    expect(response.status).toBe(401);
  });

  it('carries a command to the extension and its result back', async () => {
    const { prompt } = await requestPairing();
    await fetch(url('/pair/confirm'), {
      method: 'POST',
      headers: fromExtension(),
      body: JSON.stringify({ requestId: prompt.requestId, code: prompt.code }),
    });

    const token = context.pairingStore.hostToken();
    const pairToken = context.pairingStore.readPairing()?.pairToken;
    const pending = context.bridge.sendBrowserCommand('browser_read_page', {});

    const polled = await fetch(url('/native/message'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Native-Host-Token': token },
      body: JSON.stringify({
        extensionId: EXTENSION_ID,
        pairToken,
        message: { type: NATIVE_BROWSER_POLL_MESSAGE, version: BROWSER_COMMAND_PROTOCOL_VERSION },
      }),
    });
    const delivered = (await polled.json()) as { command?: { id: string; command: string } };
    expect(delivered.command?.command).toBe('browser_read_page');

    await fetch(url('/native/message'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Native-Host-Token': token },
      body: JSON.stringify({
        extensionId: EXTENSION_ID,
        pairToken,
        message: {
          type: NATIVE_BROWSER_RESULT_MESSAGE,
          version: BROWSER_COMMAND_PROTOCOL_VERSION,
          result: {
            version: BROWSER_COMMAND_PROTOCOL_VERSION,
            id: delivered.command?.id,
            ok: true,
            value: { url: 'https://example.com', title: 'Example', text: 'hello' },
          },
        },
      }),
    });

    await expect(pending).resolves.toEqual({
      url: 'https://example.com',
      title: 'Example',
      text: 'hello',
    });
    expect(context.bridge.pairingState().connected).toBe(true);
  });

  it('refuses a native message from an extension that is not the paired one', async () => {
    const token = context.pairingStore.hostToken();
    const response = await fetch(url('/native/message'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Native-Host-Token': token },
      body: JSON.stringify({
        extensionId: 'ponmlkjihgfedcbaponmlkjihgfedcba',
        message: { type: 'ping' },
      }),
    });
    const body = (await response.json()) as Record<string, unknown>;
    expect(body['success']).toBe(false);
    expect(String(body['error'])).toMatch(/\. Pair it in Settings, Capabilities\./i);
  });

  async function nativeMessage(
    message: Record<string, unknown>,
    pairToken: string | null | undefined = context.pairingStore.readPairing()?.pairToken,
    extensionId = EXTENSION_ID,
  ) {
    const response = await fetch(url('/native/message'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Native-Host-Token': context.pairingStore.hostToken(),
      },
      body: JSON.stringify({ extensionId, pairToken, message }),
    });
    expect(response.status).toBe(200);
    return response.json() as Promise<Record<string, unknown>>;
  }

  it('refuses a native message from a profile that cannot present the pair token', async () => {
    const record = context.pairingStore.savePairing(EXTENSION_ID);
    const pending = context.bridge.sendBrowserCommand('browser_read_page', {});
    const rejected = expect(pending).rejects.toThrow(/no longer paired/i);

    for (const pairToken of [null, '', 'f'.repeat(record.pairToken.length)]) {
      await expect(
        nativeMessage({ type: 'connect', extension_id: EXTENSION_ID }, pairToken),
      ).resolves.toMatchObject({ success: false, code: 'pairing-rejected' });
      const polled = await nativeMessage(
        { type: NATIVE_BROWSER_POLL_MESSAGE, version: BROWSER_COMMAND_PROTOCOL_VERSION },
        pairToken,
      );
      expect(polled).toMatchObject({ success: false, code: 'pairing-rejected' });
      expect(polled['command']).toBeUndefined();
      await expect(
        nativeMessage({ type: 'desktop_browser_unpair' }, pairToken),
      ).resolves.toMatchObject({ success: false });
      expect(context.bridge.pairingState().paired).toBe(true);
    }
    expect(context.bridge.pairingState().connected).toBe(false);

    await expect(
      nativeMessage({ type: 'connect', extension_id: EXTENSION_ID }, record.pairToken),
    ).resolves.toEqual({ success: true });
    context.bridge.removeHostAndPairing();
    await rejected;
  });

  it('shows the browser connected only while it is asking for work', async () => {
    context.pairingStore.savePairing(EXTENSION_ID);
    await nativeMessage({ type: 'ping' });
    expect(context.bridge.pairingState().connected).toBe(false);

    const polling = nativeMessage({
      type: NATIVE_BROWSER_POLL_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
    });
    await vi.waitFor(() => expect(context.bridge.pairingState().connected).toBe(true));
    const pending = context.bridge.sendBrowserCommand('browser_read_page', {});
    const { command } = (await polling) as { command: { id: string } };
    await nativeMessage({
      type: NATIVE_BROWSER_RESULT_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
      result: { version: BROWSER_COMMAND_PROTOCOL_VERSION, id: command.id, ok: true, value: 1 },
    });
    await expect(pending).resolves.toBe(1);

    context.bridge.removeHostAndPairing();
    expect(context.bridge.pairingState().connected).toBe(false);
  });

  it('never delivers an aborted queued command and preserves site rules for the next command', async () => {
    context.pairingStore.savePairing(EXTENSION_ID);
    const controller = new AbortController();
    const cancelled = context.bridge.sendBrowserCommand(
      'browser_click',
      { selector: '#cancelled' },
      undefined,
      controller.signal,
    );
    const rejected = expect(cancelled).rejects.toMatchObject({ code: 'cancelled' });
    controller.abort();
    await rejected;

    const siteRules = { allow: ['example.com'], deny: ['private.example.com'] };
    const next = context.bridge.sendBrowserCommand('browser_read_page', {}, siteRules);
    const polled = await nativeMessage({
      type: NATIVE_BROWSER_POLL_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
    });
    const command = polled['command'] as { id: string; command: string; siteRules: unknown };
    expect(command.command).toBe('browser_read_page');
    expect(command.siteRules).toEqual(siteRules);
    await nativeMessage({
      type: NATIVE_BROWSER_RESULT_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
      result: {
        version: BROWSER_COMMAND_PROTOCOL_VERSION,
        id: command.id,
        ok: true,
        value: 'read',
      },
    });
    await expect(next).resolves.toBe('read');
  });

  it('answers result and watch messages for ids naming no delivered command without dispatching', async () => {
    context.pairingStore.savePairing(EXTENSION_ID);
    const pending = context.bridge.sendBrowserCommand('browser_read_page', {});
    const polled = await nativeMessage({
      type: NATIVE_BROWSER_POLL_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
    });
    const { id } = polled['command'] as { id: string };
    for (const unknownId of ['__proto__', 'constructor', 'hasOwnProperty', 'toString']) {
      await expect(
        nativeMessage({
          type: NATIVE_BROWSER_RESULT_MESSAGE,
          version: BROWSER_COMMAND_PROTOCOL_VERSION,
          result: {
            version: BROWSER_COMMAND_PROTOCOL_VERSION,
            id: unknownId,
            ok: true,
            value: 'forged',
          },
        }),
      ).resolves.toEqual({ success: true });
      await expect(
        nativeMessage({
          type: NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
          version: BROWSER_COMMAND_PROTOCOL_VERSION,
          id: unknownId,
          wait: true,
        }),
      ).resolves.toEqual({ success: true, state: 'cancelled' });
    }
    await nativeMessage({
      type: NATIVE_BROWSER_RESULT_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
      result: { version: BROWSER_COMMAND_PROTOCOL_VERSION, id, ok: true, value: 'read' },
    });
    await expect(pending).resolves.toBe('read');
  });

  it('settles a registered native watcher when its delivered command is cancelled', async () => {
    context.pairingStore.savePairing(EXTENSION_ID);
    const controller = new AbortController();
    const pending = context.bridge.sendBrowserCommand(
      'browser_read_page',
      {},
      undefined,
      controller.signal,
    );
    const rejected = expect(pending).rejects.toMatchObject({ code: 'cancelled' });
    const polled = await nativeMessage({
      type: NATIVE_BROWSER_POLL_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
    });
    const { id } = polled['command'] as { id: string };
    await expect(
      nativeMessage({
        type: NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
        version: BROWSER_COMMAND_PROTOCOL_VERSION,
        id,
        wait: false,
      }),
    ).resolves.toMatchObject({ state: 'active' });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    try {
      const watching = nativeMessage({
        type: NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
        version: BROWSER_COMMAND_PROTOCOL_VERSION,
        id,
        wait: true,
      });
      await vi.waitFor(() =>
        expect(
          timers.mock.calls.filter(([, delay]) => delay === BROWSER_COMMAND_POLL_WINDOW_MS),
        ).toHaveLength(1),
      );
      controller.abort();
      await rejected;
      await expect(watching).resolves.toMatchObject({ success: true, state: 'cancelled' });
      await expect(
        nativeMessage({
          type: NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
          version: BROWSER_COMMAND_PROTOCOL_VERSION,
          id,
          wait: false,
        }),
      ).resolves.toMatchObject({ state: 'cancelled' });
    } finally {
      timers.mockRestore();
    }
  });

  it('rejects missing and mismatched browser protocol versions before delivering a command', async () => {
    context.pairingStore.savePairing(EXTENSION_ID);
    const controller = new AbortController();
    const pending = context.bridge.sendBrowserCommand(
      'browser_read_page',
      {},
      undefined,
      controller.signal,
    );
    const rejected = expect(pending).rejects.toMatchObject({ code: 'cancelled' });
    for (const version of [undefined, BROWSER_COMMAND_PROTOCOL_VERSION + 1]) {
      await expect(
        nativeMessage({
          type: NATIVE_BROWSER_POLL_MESSAGE,
          ...(version === undefined ? {} : { version }),
        }),
      ).resolves.toMatchObject({ success: false });
    }
    const polled = await nativeMessage({
      type: NATIVE_BROWSER_POLL_MESSAGE,
      version: BROWSER_COMMAND_PROTOCOL_VERSION,
    });
    expect(polled['command']).toMatchObject({ command: 'browser_read_page' });
    controller.abort();
    await rejected;
  });

  it('rejects an already-cancelled requester before pairing or queue work', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      context.bridge.sendBrowserCommand('browser_read_page', {}, undefined, controller.signal),
    ).rejects.toMatchObject({ code: 'cancelled' });
    expect(context.bridge.pairingState().paired).toBe(false);
  });

  /** Pairs as the person does, and answers with the token the browser was given, or null. */
  async function pairBrowser(id: string): Promise<string | null> {
    const { prompt } = await requestPairing(id);
    const answer = await fetch(url('/pair/confirm'), {
      method: 'POST',
      headers: fromExtension(id),
      body: JSON.stringify({ requestId: prompt.requestId, code: prompt.code }),
    });
    return answer.ok ? ((await answer.json()) as { token: string }).token : null;
  }

  describe('a pairing that takes the place of another', () => {
    const poll = (token: string | null, id: string) =>
      nativeMessage(
        { type: NATIVE_BROWSER_POLL_MESSAGE, version: BROWSER_COMMAND_PROTOCOL_VERSION },
        token,
        id,
      );
    /** A browser that waits for work, once the app has its request. */
    const parked = async (token: string | null, id: string) => {
      const answer = { waiting: poll(token, id) };
      await vi.waitFor(() => expect(context.bridge.pairingState().connected).toBe(true));
      return answer;
    };

    it.each([
      ['another browser', OTHER_EXTENSION],
      ['the same browser again', EXTENSION_ID],
    ])('sends what comes next to %s and nothing to the one before', async (_case, next) => {
      const first = await pairBrowser(EXTENSION_ID);
      const { waiting } = await parked(first, EXTENSION_ID);

      const second = await pairBrowser(next);
      expect(second).not.toBeNull();
      expect(context.bridge.pairingState().connected).toBe(false);
      const pending = context.bridge.sendBrowserCommand('browser_read_page', { note: 'private' });
      pending.catch(() => undefined);

      expect(await waiting).toMatchObject({ success: true, command: null });
      expect(await poll(second, next)).toMatchObject({
        success: true,
        command: { command: 'browser_read_page', args: { note: 'private' } },
      });
      context.bridge.removeHostAndPairing();
    });

    it('fails what the browser before was asked, delivered or not', async () => {
      const first = await pairBrowser(EXTENSION_ID);
      const { waiting } = await parked(first, EXTENSION_ID);
      const delivered = context.bridge.sendBrowserCommand('browser_read_page', {});
      const queued = context.bridge.sendBrowserCommand('browser_read_page', { note: 'old' });
      const failures = Promise.all(
        [delivered, queued].map((command) => command.catch((error: unknown) => error)),
      );
      expect(await waiting).toMatchObject({ command: { command: 'browser_read_page' } });

      const second = await pairBrowser(OTHER_EXTENSION);
      const settled = await Promise.race([
        failures,
        new Promise((resolve) => setTimeout(resolve, 1_000, 'still waiting')),
      ]);
      expect(settled).toEqual([
        expect.objectContaining({ code: 'not-paired' }),
        expect.objectContaining({ code: 'not-paired' }),
      ]);

      const { waiting: work } = await parked(second, OTHER_EXTENSION);
      const pending = context.bridge.sendBrowserCommand('browser_read_page', { note: 'new' });
      pending.catch(() => undefined);
      expect(await work).toMatchObject({ command: { args: { note: 'new' } } });
      context.bridge.removeHostAndPairing();
    });

    it('leaves the browser before at work when the new pairing cannot be saved', async () => {
      const store = path.join(userData, 'browser-pairing.json');
      const first = await pairBrowser(EXTENSION_ID);
      const { waiting } = await parked(first, EXTENSION_ID);
      const restore = blockStoreFile(store);
      try {
        expect(await pairBrowser(OTHER_EXTENSION)).toBeNull();
      } finally {
        restore();
      }
      expect(context.bridge.pairingState().connected).toBe(true);
      const pending = context.bridge.sendBrowserCommand('browser_read_page', { note: 'kept' });
      pending.catch(() => undefined);
      expect(await waiting).toMatchObject({ command: { args: { note: 'kept' } } });
      context.bridge.removeHostAndPairing();
    });
  });

  describe('when the pairing cannot be saved', () => {
    const store = () => path.join(userData, 'browser-pairing.json');
    const manifest = () =>
      path.join(
        ...[home, 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts'],
        `${NATIVE_MESSAGING_HOST_NAME}.json`,
      );
    const restarted = async () => {
      vi.resetModules();
      return (await import('../browser/pairingStore')).readPairing();
    };

    async function pair(id = EXTENSION_ID) {
      const { prompt } = await requestPairing(id);
      return fetch(url('/pair/confirm'), {
        method: 'POST',
        headers: fromExtension(id),
        body: JSON.stringify({ requestId: prompt.requestId, code: prompt.code }),
      });
    }

    it('stays paired and says so, instead of showing an unpair that a restart undoes', async () => {
      expect((await pair()).status).toBe(200);
      const paired = context.pairingStore.readPairing();
      const restore = blockStoreFile(store());

      expect(() => context.bridge.removeHostAndPairing()).toThrow(/still paired/u);
      expect(context.bridge.pairingState()).toMatchObject({ paired: true, hostInstalled: true });

      restore();
      expect(await restarted()).toEqual(paired);
      context.bridge.removeHostAndPairing();
      expect(context.bridge.pairingState()).toMatchObject({ paired: false, hostInstalled: false });
      expect(await restarted()).toBeNull();
    });

    it('answers an unpair from the browser as not done, so the extension asks again later', async () => {
      context.pairingStore.savePairing(EXTENSION_ID);
      const restore = blockStoreFile(store());

      await expect(nativeMessage({ type: 'desktop_browser_unpair' })).resolves.toMatchObject({
        success: false,
        error: expect.stringMatching(/still paired/u),
      });
      expect(context.bridge.pairingState().paired).toBe(true);

      restore();
      await expect(nativeMessage({ type: 'desktop_browser_unpair' })).resolves.toEqual({
        success: true,
      });
      expect(context.bridge.pairingState().paired).toBe(false);
    });

    it('gives the browser no token for a new pairing, and leaves no host behind for it', async () => {
      const restore = blockStoreFile(store());

      const refused = await pair();

      expect(refused.status).toBe(500);
      expect(await refused.text()).toMatch(/could not be saved on this computer/u);
      expect(context.bridge.pairingState()).toMatchObject({
        paired: false,
        hostInstalled: false,
        pendingRequest: null,
      });
      restore();
      expect(await restarted()).toBeNull();
    });

    it('keeps the browser that was paired before when a second one cannot be saved', async () => {
      await pair();
      const before = readFileSync(manifest(), 'utf8');
      blockStoreFile(store());

      expect((await pair(OTHER_EXTENSION)).status).toBe(500);

      expect(context.bridge.pairingState().extensionId).toBe(EXTENSION_ID);
      expect(readFileSync(manifest(), 'utf8')).toBe(before);
    });

    afterEach(() => {
      const kept = `${store()}.kept`;
      if (!existsSync(kept)) return;
      rmSync(store(), { recursive: true });
      renameSync(kept, store());
    });
  });

  it('puts a whole new file in place of the saved pairing, never half of one over it', async () => {
    const store = path.join(userData, 'browser-pairing.json');
    const reader = path.join(userData, 'opened-before-the-save.json');
    const before = readFileSync(store, 'utf8');
    linkSync(store, reader);

    context.pairingStore.savePairing(EXTENSION_ID);

    expect(readFileSync(reader, 'utf8')).toBe(before);
    expect(readFileSync(store, 'utf8')).toContain(EXTENSION_ID);
    await fs.rm(reader);
  });

  it('refuses a command while nothing is paired', async () => {
    context.bridge.removeHostAndPairing();
    await expect(
      context.bridge.sendBrowserCommand('browser_click', { selector: 'a' }),
    ).rejects.toThrow(/No browser is paired/);
  });
});

/**
 * The CLI is another program on this machine, not the paired extension. It
 * gets its own token, its own two routes, and the same gate the renderer goes
 * through, scoped to the client that asked.
 */
describe('local client routes', () => {
  let context: Awaited<ReturnType<typeof freshBridge>>;
  let calls: {
    command: string;
    args: Record<string, unknown>;
    caller: { name: string; label: string };
  }[];
  let outcome: { ok: boolean; value?: unknown; error?: string; code?: string };

  beforeEach(async () => {
    calls = [];
    outcome = { ok: true, value: { title: 'Example' } };
    context = await freshBridge({
      appVersion: '1.7.1',
      runBrowserCommand: async (command, args, caller) => {
        calls.push({ command, args, caller });
        return outcome;
      },
    });
    // A pairing written by an earlier case persists on disk, and a test that
    // silently started paired would assert nothing about the unpaired path.
    context.pairingStore.clearPairing();
  });

  afterEach(async () => {
    await context.bridge.stopBrowserBridge();
  });

  function url(route: string): string {
    return `http://127.0.0.1:${context.port}${route}`;
  }

  function post(route: string, body: unknown, token?: string | null): Promise<Response> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const presented = token === undefined ? context.localClient.localClientToken() : token;
    if (presented) headers['x-local-client-token'] = presented;
    return fetch(url(route), { method: 'POST', headers, body: JSON.stringify(body) });
  }

  function pairBrowser(): void {
    context.pairingStore.savePairing(EXTENSION_ID);
  }

  it('writes a 0600 bridge file when the bridge starts and removes it when it stops', async () => {
    const filePath = path.join(home, '.agiworkforce', 'desktop-bridge.json');
    const file = JSON.parse(await fs.readFile(filePath, 'utf8')) as Record<string, unknown>;
    expect(file['version']).toBe(1);
    expect(file['port']).toBe(context.port);
    expect(file['pid']).toBe(process.pid);
    expect(String(file['token'])).toHaveLength(64);
    // The token in this file is the whole grant: anything that can read it can
    // ask the shell to act in the user's signed-in browser.
    const mode = (await fs.stat(filePath)).mode & 0o777;
    expect(mode).toBe(0o600);

    await context.bridge.stopBrowserBridge();
    await expect(fs.stat(filePath)).rejects.toThrow();
  });

  it('answers the pairing state to a client holding the token', async () => {
    const unpaired = (await (await post('/client/state', { version: 1 })).json()) as Record<
      string,
      unknown
    >;
    expect(unpaired['paired']).toBe(false);
    expect(unpaired['appVersion']).toBe('1.7.1');

    pairBrowser();
    const paired = (await (await post('/client/state', { version: 1 })).json()) as Record<
      string,
      unknown
    >;
    expect(paired['paired']).toBe(true);
    expect(paired['extensionId']).toBe(EXTENSION_ID);
  });

  it('refuses both routes without the token, and says which problem it is', async () => {
    pairBrowser();
    for (const route of ['/client/state', '/client/command']) {
      const response = await post(route, { version: 1 }, null);
      expect(response.status).toBe(401);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body['code']).toBe('unauthorized');
    }

    const wrong = await post('/client/command', { version: 1 }, 'a'.repeat(64));
    expect(wrong.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('refuses a command from a client on another revision, without running it', async () => {
    pairBrowser();

    for (const [version, expected] of [
      [2, /This app is older/],
      [0, /older than the app/],
    ] as const) {
      const response = await post('/client/command', {
        version,
        command: 'browser_read_page',
        args: {},
        client: { name: 'agi' },
      });

      expect(response.status, String(version)).toBe(409);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body['ok']).toBe(false);
      expect(String(body['error'])).toMatch(expected);
      // The shell says which revision it speaks, so the other side can name
      // the version to install rather than guess.
      expect(body['version']).toBe(1);
      // Nothing about the mismatch reads as a pairing problem, which is what
      // sent a user to re-pair a browser that was fine.
      expect(String(body['error'])).not.toMatch(/pair/i);
      expect(body['code']).toBeUndefined();
    }

    expect(calls).toHaveLength(0);
  });

  it('refuses a command that names no revision at all', async () => {
    pairBrowser();
    const response = await post('/client/command', {
      command: 'browser_read_page',
      args: {},
      client: { name: 'agi' },
    });

    expect(response.status).toBe(409);
    expect(String(((await response.json()) as Record<string, unknown>)['error'])).toMatch(
      /did not say which version/,
    );
    expect(calls).toHaveLength(0);
  });

  it('runs a command through the shell gate, naming who asked', async () => {
    pairBrowser();
    const response = await post('/client/command', {
      version: 1,
      command: 'browser_read_page',
      args: {},
      client: { name: 'agi', cwd: '/work/project' },
    });
    const body = (await response.json()) as Record<string, unknown>;
    expect(body['ok']).toBe(true);
    expect(body['value']).toEqual({ title: 'Example' });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe('browser_read_page');
    // The grant is scoped to the client, so the user answers once for "agi"
    // rather than once for every program that reaches the bridge.
    expect(calls[0]?.caller.name).toBe('agi');
    // The prompt asks in words: a subject the user recognises and the folder
    // by name, with the path kept whole for the body.
    expect(calls[0]?.caller.subject).toBe('The AGI CLI');
    expect(calls[0]?.caller.folder).toBe('project');
    expect(calls[0]?.caller.path).toBe('/work/project');
  });

  it('passes a refusal back with the code the gate chose', async () => {
    pairBrowser();
    outcome = { ok: false, error: 'Permission refused.', code: 'permission-denied' };
    const body = (await (
      await post('/client/command', {
        version: 1,
        command: 'browser_click',
        args: { selector: '#buy' },
        client: { name: 'agi' },
      })
    ).json()) as Record<string, unknown>;
    expect(body['ok']).toBe(false);
    expect(body['code']).toBe('permission-denied');
  });

  it('answers not-paired rather than running the gate when no browser is paired', async () => {
    const body = (await (
      await post('/client/command', {
        version: 1,
        command: 'browser_read_page',
        args: {},
        client: { name: 'agi' },
      })
    ).json()) as Record<string, unknown>;
    expect(body['code']).toBe('not-paired');
    expect(calls).toHaveLength(0);
  });

  // A revision this app does not speak is answered separately, above: it is a
  // different problem from a command this app has no such thing as, and
  // reporting both as malformed is what sent a user hunting for a typo.
  it('refuses a malformed command before it reaches the gate', async () => {
    pairBrowser();
    for (const body of [
      { version: 1, command: 'browser_teleport', args: {}, client: { name: 'agi' } },
      { version: 1, command: 'browser_read_page', args: {}, client: { name: '  ' } },
      { version: 1, command: 'browser_read_page', args: {} },
    ]) {
      const response = await post('/client/command', body);
      expect(response.status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it('is reachable only over loopback', () => {
    expect(context.bridge.isLoopbackAddress('127.0.0.1')).toBe(true);
    expect(context.bridge.isLoopbackAddress('10.0.0.7')).toBe(false);
  });

  /// A page that refused an action and a browser that never answered need
  /// different things from the user, so they cannot share one code.
  it('keeps a page refusal apart from a browser that never answered', async () => {
    pairBrowser();
    const { BrowserBridgeError } = context.bridge;
    for (const [thrown, expected] of [
      [new BrowserBridgeError('site not approved', 'permission-denied'), 'permission-denied'],
      [new BrowserBridgeError('nothing polled'), 'timeout'],
      [new BrowserBridgeError('bridge closed', 'cancelled'), 'cancelled'],
    ] as const) {
      const failing = await freshBridge({
        appVersion: '1.7.1',
        runBrowserCommand: async () => {
          throw thrown;
        },
      });
      failing.pairingStore.savePairing(EXTENSION_ID);
      const response = await fetch(`http://127.0.0.1:${failing.port}/client/command`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-local-client-token': failing.localClient.localClientToken() ?? '',
        },
        body: JSON.stringify({
          version: 1,
          command: 'browser_read_page',
          args: {},
          client: { name: 'agi' },
        }),
      });
      const body = (await response.json()) as Record<string, unknown>;
      expect(body['code']).toBe(expected);
      await failing.bridge.stopBrowserBridge();
    }
  });

  /// A prompt the user cannot read is not a question. The client gets a name
  /// in words, the folder is named on its own, and the path is never cut.
  it('describes a client in words, with the folder named and the path whole', async () => {
    const { describeLocalClient } = context.localClient;
    expect(describeLocalClient({ name: 'agi' })).toEqual({
      subject: 'The AGI CLI',
      folder: null,
      path: null,
      label: 'The AGI CLI',
    });

    const described = describeLocalClient({ name: 'agi', cwd: '/work/qa-project' });
    expect(described.subject).toBe('The AGI CLI');
    expect(described.folder).toBe('qa-project');
    expect(described.path).toBe('/work/qa-project');
    expect(described.label).toBe('The AGI CLI in qa-project');

    // Home collapses to ~, and a long path outside it is kept whole rather
    // than cut down to the prefix every path on this machine shares.
    const home = os.homedir();
    expect(describeLocalClient({ name: 'agi', cwd: `${home}/work/app` }).path).toBe('~/work/app');
    expect(describeLocalClient({ name: 'agi', cwd: home }).path).toBe('~');
    const long = `/private/tmp/${'a'.repeat(120)}/qa-project`;
    const longDescribed = describeLocalClient({ name: 'agi', cwd: long });
    expect(longDescribed.path).toBe(long);
    expect(longDescribed.folder).toBe('qa-project');

    // A client this shell has no words for keeps its own name rather than
    // being described as something it is not.
    expect(describeLocalClient({ name: 'some-tool' }).subject).toBe('some-tool');
  });

  /// The two sides must not disagree about whether a pairing exists: a shell
  /// that keeps its record after the browser forgets leaves every local client
  /// offering tools that can never answer.
  it('drops its pairing when the browser says it has unpaired', async () => {
    pairBrowser();
    expect(context.bridge.pairingState().paired).toBe(true);

    const token = context.pairingStore.hostToken();
    const response = await fetch(url('/native/message'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Native-Host-Token': token },
      body: JSON.stringify({
        extensionId: EXTENSION_ID,
        pairToken: context.pairingStore.readPairing()?.pairToken,
        message: { type: 'desktop_browser_unpair' },
      }),
    });
    expect(((await response.json()) as Record<string, unknown>)['success']).toBe(true);
    expect(context.bridge.pairingState().paired).toBe(false);

    // And a client asking now is told which problem it has.
    const body = (await (
      await post('/client/command', {
        version: 1,
        command: 'browser_read_page',
        args: {},
        client: { name: 'agi' },
      })
    ).json()) as Record<string, unknown>;
    expect(body['code']).toBe('not-paired');
  });

  /// A command already waiting when the pairing goes cannot ever be answered,
  /// so it is failed with the reason rather than left to time out.
  it('fails a waiting command when the pairing is dropped', async () => {
    pairBrowser();
    const pending = context.bridge.sendBrowserCommand('browser_read_page', {});
    context.bridge.removeHostAndPairing();
    await expect(pending).rejects.toThrow(/no longer paired/i);
  });

  it('logs each command against the client that asked', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    pairBrowser();
    await post('/client/command', {
      version: 1,
      command: 'browser_read_page',
      args: {},
      client: { name: 'agi', cwd: '/work/project' },
    });
    expect(debug).toHaveBeenCalledWith(
      '[browser-bridge] The AGI CLI in project ran browser_read_page in the paired browser',
    );
    debug.mockRestore();
  });
});
