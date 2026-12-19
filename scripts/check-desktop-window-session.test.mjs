import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  SHELL_DIR,
  browserWindowConstructions,
  checkDesktopWindowSession,
  checkWindowConstruction,
} from './check-desktop-window-session.mjs';

const roots = [];

const HARDENED = `
const win = new BrowserWindow({
  width: 1280,
  webPreferences: {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    partition: REMOTE_SESSION_PARTITION,
  },
});
`;

function fixture(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'agi-window-session-'));
  roots.push(root);
  for (const [name, source] of Object.entries(files)) {
    const destination = path.join(root, SHELL_DIR, name);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, source, 'utf8');
  }
  return root;
}

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('the repository as it stands passes', () => {
  assert.deepEqual(checkDesktopWindowSession(), []);
});

test('a hardened window on the shared partition passes', () => {
  assert.deepEqual(checkDesktopWindowSession(fixture({ 'main.ts': HARDENED })), []);
});

test('a window with a session of its own fails', () => {
  const failures = checkDesktopWindowSession(
    fixture({ 'main.ts': HARDENED.replace('REMOTE_SESSION_PARTITION', "'persist:second-window'") }),
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /session of its own/);
});

test('a window that turns off context isolation fails', () => {
  const failures = checkDesktopWindowSession(
    fixture({ 'main.ts': HARDENED.replace('contextIsolation: true', 'contextIsolation: false') }),
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /contextIsolation: true/);
});

test('a window that leaves the sandbox or turns on node integration fails', () => {
  for (const [from, to] of [
    ['sandbox: true', 'sandbox: false'],
    ['nodeIntegration: false', 'nodeIntegration: true'],
  ]) {
    const failures = checkDesktopWindowSession(fixture({ 'main.ts': HARDENED.replace(from, to) }));
    assert.equal(failures.length, 1, `${from} -> ${to}`);
  }
});

test('a window with no webPreferences at all fails', () => {
  const failures = checkDesktopWindowSession(
    fixture({ 'main.ts': 'const win = new BrowserWindow({ width: 900 });\n' }),
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /no webPreferences/);
});

test('a second window added in another file is checked too', () => {
  const failures = checkDesktopWindowSession(
    fixture({
      'main.ts': HARDENED,
      'panels/sidePanel.ts': 'const panel = new BrowserWindow({ webPreferences: {} });\n',
    }),
  );
  // The three hardening preferences it leaves unset, and the partition it never names.
  assert.equal(failures.length, 4);
  for (const failure of failures) assert.match(failure, /panels\/sidePanel\.ts/);
  assert.ok(failures.some((failure) => /no partition/.test(failure)));
});

test('a shell with no window at all fails', () => {
  const failures = checkDesktopWindowSession(fixture({ 'main.ts': 'export const nothing = 1;\n' }));
  assert.equal(failures.length, 1);
  assert.match(failures[0], /no window is opened/);
});

test('the argument object is read by balancing braces, not by the first close', () => {
  const [construction] = browserWindowConstructions(HARDENED);
  assert.match(construction.body, /partition: REMOTE_SESSION_PARTITION/);
  assert.equal(construction.body.trim().endsWith('}'), true);
  assert.deepEqual(checkWindowConstruction('main.ts', construction), []);
});

test('two windows in one file are both read', () => {
  assert.equal(browserWindowConstructions(`${HARDENED}${HARDENED}`).length, 2);
});

test('a literal that only contains the shared symbol is a session of its own (AUDIT-WINDOW-SESSION-PARTITION-CREDIT-01)', () => {
  for (const impostor of [
    "'persist:REMOTE_SESSION_PARTITION-copy'",
    '`${REMOTE_SESSION_PARTITION}-second`',
    'OTHER.REMOTE_SESSION_PARTITION',
  ]) {
    const failures = checkDesktopWindowSession(
      fixture({
        'main.ts': HARDENED.replace(
          'partition: REMOTE_SESSION_PARTITION',
          `partition: ${impostor}`,
        ),
      }),
    );
    assert.equal(failures.length, 1, impostor);
    assert.match(failures[0], /session of its own/);
  }
});

test('preferences spelled only in a comment or on another object are not set (AUDIT-WINDOW-SANDBOX-COMMENT-CREDIT-01)', () => {
  const commented = `
const win = new BrowserWindow({
  // contextIsolation: true, sandbox: true, nodeIntegration: false
  webPreferences: {
    /* contextIsolation: true, sandbox: true, nodeIntegration: false */
    partition: REMOTE_SESSION_PARTITION,
  },
});
`;
  const elsewhere = `
const win = new BrowserWindow({
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  webPreferences: { partition: REMOTE_SESSION_PARTITION, label: 'sandbox: true' },
});
`;
  for (const source of [commented, elsewhere]) {
    const failures = checkDesktopWindowSession(fixture({ 'main.ts': source }));
    assert.equal(failures.length, 3, source);
    for (const failure of failures) assert.match(failure, /does not set/);
  }
});

test('a later assignment of the same preference is the one Electron reads', () => {
  const failures = checkDesktopWindowSession(
    fixture({
      'main.ts': HARDENED.replace(
        'nodeIntegration: false,',
        'nodeIntegration: false,\n    sandbox: false,',
      ),
    }),
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /sandbox: true/);
});

test('preferences bound to a const in the same file are read through it', () => {
  const source = `
const preferences = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  partition: REMOTE_SESSION_PARTITION,
};
const win = new BrowserWindow({ webPreferences: preferences });
`;
  assert.deepEqual(checkDesktopWindowSession(fixture({ 'main.ts': source })), []);
});

test('a window built under an alias or with a space before its arguments is still a window', () => {
  const source = `import { BrowserWindow as Window } from 'electron';
const a = new Window({ webPreferences: {} });
const b = new BrowserWindow ({ webPreferences: {} });
`;
  assert.equal(browserWindowConstructions(source).length, 2);
});

const ISOLATED = `
const PREVIEW_PARTITION = 'agi-local-preview';

function createPreview() {
  const previewSession = session.fromPartition(PREVIEW_PARTITION);
  previewSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  previewSession.setPermissionCheckHandler(() => false);
  return new BrowserWindow({
    width: 1100,
    webPreferences: {
      session: previewSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
}
`;

test('a window with no partition runs on the default session and fails (AUDIT-WINDOW-SESSION-PARTITION-CREDIT-01)', () => {
  const failures = checkDesktopWindowSession(
    fixture({ 'main.ts': HARDENED.replace('    partition: REMOTE_SESSION_PARTITION,\n', '') }),
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /no partition/);
});

test('a window that hands Electron a session object of its own fails unless it is an isolated one (AUDIT-WINDOW-SESSION-PARTITION-CREDIT-01)', () => {
  const failures = checkDesktopWindowSession(
    fixture({
      'main.ts': HARDENED.replace(
        'partition: REMOTE_SESSION_PARTITION',
        'session: session.fromPartition(REMOTE_SESSION_PARTITION)',
      ),
    }),
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /session of its own/);
});

test('a throwaway in-memory session with every permission denied and no bridge is isolated by design', () => {
  assert.deepEqual(checkDesktopWindowSession(fixture({ 'previewWindow.ts': ISOLATED })), []);
});

test('an isolated session is only isolated when each property holds', () => {
  for (const [name, source] of [
    [
      'a persistent partition',
      ISOLATED.replace("'agi-local-preview'", "'persist:agi-local-preview'"),
    ],
    ['a request handler that can allow', ISOLATED.replace('callback(false)', 'callback(true)')],
    [
      'a request handler that decides by permission',
      ISOLATED.replace('callback(false)', "callback(_permission === 'clipboard-read')"),
    ],
    ['a check handler that can allow', ISOLATED.replace('() => false', '() => true')],
    [
      'no request handler',
      ISOLATED.replace(/\s*previewSession\.setPermissionRequestHandler[^\n]*/, ''),
    ],
    [
      'no check handler',
      ISOLATED.replace(/\s*previewSession\.setPermissionCheckHandler[^\n]*/, ''),
    ],
    [
      'a preload bridge',
      ISOLATED.replace('session: previewSession,', 'session: previewSession, preload: BRIDGE,'),
    ],
    [
      'a spread bridge',
      ISOLATED.replace('session: previewSession,', 'session: previewSession, ...bridge,'),
    ],
    [
      'an empty partition, which is the default session',
      ISOLATED.replace("'agi-local-preview'", "''"),
    ],
    ['a blank partition', ISOLATED.replace("'agi-local-preview'", "'  '")],
    [
      'a session that is not a partition',
      ISOLATED.replace('session.fromPartition(PREVIEW_PARTITION)', 'session.defaultSession'),
    ],
    [
      'a partition computed at run time',
      ISOLATED.replace(
        "const PREVIEW_PARTITION = 'agi-local-preview';",
        'const PREVIEW_PARTITION = pick();',
      ),
    ],
  ]) {
    const failures = checkDesktopWindowSession(fixture({ 'previewWindow.ts': source }));
    assert.equal(failures.length, 1, name);
    assert.match(failures[0], /session of its own/, name);
  }
});

test('an isolated session named only in a comment is no isolation', () => {
  const failures = checkDesktopWindowSession(
    fixture({
      'main.ts': `// session.fromPartition('x'); previewSession.setPermissionRequestHandler((a, b, callback) => callback(false));
${ISOLATED.replace(/\n  previewSession\.set[^\n]*/g, '')}`,
    }),
  );
  assert.equal(failures.length, 1);
});
