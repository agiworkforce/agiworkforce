import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  AGI_CODE_COMMANDS,
  isAgiCodeAction,
  isAgiCodeThreadId,
} from '@agiworkforce/local-runtime-contract';

type Request = { url: string; webContentsId?: number };
type Answer = (response: { cancel: boolean }) => void;
const electron = vi.hoisted(() => ({
  beforeRequest: null as ((request: unknown, answer: unknown) => void) | null,
}));
vi.mock('electron', () => ({
  WebContentsView: class {},
  app: {},
  session: {
    fromPartition: () => ({
      setPermissionRequestHandler: () => undefined,
      setPermissionCheckHandler: () => undefined,
      setDevicePermissionHandler: () => undefined,
      setDisplayMediaRequestHandler: () => undefined,
      setSpellCheckerEnabled: () => undefined,
      setProxy: async () => undefined,
      on: () => undefined,
      webRequest: {
        onBeforeRequest: (handler: typeof electron.beforeRequest) => {
          electron.beforeRequest = handler;
        },
      },
    }),
  },
}));
const { codeSession, mayRequestFromCodeView, mayUseInCodeView } = await import('../codeView');
const { isPrivatePort, setPrivatePort } = await import('../privatePort');

const ORIGIN = 'http://127.0.0.1:52011';

describe('what the Code view may do', () => {
  it('uses the clipboard to copy and nothing else a page can ask for', () => {
    expect(mayUseInCodeView('clipboard-sanitized-write')).toBe(true);
    for (const permission of [
      'media',
      'display-capture',
      'notifications',
      'geolocation',
      'clipboard-read',
      'openExternal',
      'fullscreen',
      'pointerLock',
      'hid',
      'serial',
      'usb',
      'unknown',
    ])
      expect(mayUseInCodeView(permission), permission).toBe(false);
  });

  it('requests its own server and nothing else', () => {
    expect(mayRequestFromCodeView(`${ORIGIN}/threads/1`, ORIGIN)).toBe(true);
    expect(mayRequestFromCodeView('ws://127.0.0.1:52011/ws', ORIGIN)).toBe(true);
    for (const url of [
      'http://127.0.0.1:52012/',
      'http://localhost:52011/',
      'https://127.0.0.1:52011/',
      'http://person@127.0.0.1:52011/',
      'https://agiworkforce.com/',
      'file:///etc/passwd',
      'not a url',
    ])
      expect(mayRequestFromCodeView(url, ORIGIN), url).toBe(false);
    expect(mayRequestFromCodeView(`${ORIGIN}/`, null)).toBe(false);
  });
});

describe('requests of the Code partition', () => {
  const server = { ready: null as string | null, launched: null as string | null };
  codeSession({ origin: () => server.ready, launchedOrigin: () => server.launched });
  const passes = (request: Request): boolean => {
    let cancelled = true;
    const answer: Answer = ({ cancel }) => (cancelled = cancel);
    electron.beforeRequest!(request, answer);
    return !cancelled;
  };

  it('lets the shell ask a starting server for its proof, and the page nothing yet', () => {
    Object.assign(server, { ready: null, launched: ORIGIN });
    const url = `${ORIGIN}/.well-known/t3/desktop-readiness?challenge=1`;
    expect(passes({ url })).toBe(true);
    expect(passes({ url, webContentsId: 7 })).toBe(false);
  });

  it('keeps a worker, which names no page, off every other port and host', () => {
    Object.assign(server, { ready: ORIGIN, launched: ORIGIN });
    expect(passes({ url: `${ORIGIN}/worker.js` })).toBe(true);
    for (const url of [
      'http://127.0.0.1:11434/api/tags',
      'http://127.0.0.1:5201/',
      'http://127.0.0.1:520112/',
      'ws://127.0.0.1:9222/',
      'http://localhost:52011/',
      'https://agiworkforce.com/',
    ])
      expect(passes({ url }), url).toBe(false);
  });

  it('refuses everything once the server has stopped', () => {
    Object.assign(server, { ready: null, launched: null });
    expect(passes({ url: `${ORIGIN}/` })).toBe(false);
    expect(passes({ url: `${ORIGIN}/`, webContentsId: 7 })).toBe(false);
  });
});

describe('the port of the server', () => {
  it('has the only request listener of the hosted page, because Electron keeps just the last', () => {
    const root = path.resolve(import.meta.dirname, '../..');
    const listeners = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.includes('__tests__'))
      .filter((file) => !/^(?:dist|node_modules)\//.test(file))
      .filter((file) => readFileSync(path.join(root, file), 'utf8').includes('.onBeforeRequest('));
    // The first two and the Code view watch partitions of their own.
    expect(listeners.map((file) => file.replaceAll(path.sep, '/')).sort()).toEqual([
      'agiCode/codeView.ts',
      'agiCode/privatePort.ts',
      'browserPane.ts',
      'previewWindow.ts',
    ]);
    for (const file of ['browserPane.ts', 'previewWindow.ts', 'agiCode/codeView.ts'])
      expect(readFileSync(path.join(root, file), 'utf8'), file).not.toContain(
        'REMOTE_SESSION_PARTITION',
      );
  });

  it('is closed to every other web surface under any name, and free again when it stops', () => {
    setPrivatePort(ORIGIN);
    expect(isPrivatePort('http://127.0.0.1:52011/')).toBe(true);
    expect(isPrivatePort('http://a-name-that-resolves-here.example:52011/')).toBe(true);
    expect(isPrivatePort('http://127.0.0.1:3000/')).toBe(false);
    setPrivatePort(null);
    expect(isPrivatePort('http://127.0.0.1:52011/')).toBe(false);
  });
});

describe('what the hosted page may ask', () => {
  it('is five commands, three buttons, and a thread id that cannot carry a path', () => {
    expect(AGI_CODE_COMMANDS).toEqual([
      'agi_code_show',
      'agi_code_hide',
      'agi_code_open_thread',
      'agi_code_open_settings',
      'agi_code_act',
    ]);
    for (const action of ['retry', 'copy-details', 'open-app'])
      expect(isAgiCodeAction(action)).toBe(true);
    for (const action of ['', 'quit', null, 'constructor'])
      expect(isAgiCodeAction(action), String(action)).toBe(false);
    expect(isAgiCodeThreadId('thread:0b2f')).toBe(true);
    for (const id of ['', '../settings', 'a/b', 'a?b', 'a#b', 'a b', 'x'.repeat(201), 4, null])
      expect(isAgiCodeThreadId(id), String(id)).toBe(false);
  });
});
