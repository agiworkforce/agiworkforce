// Drives the built Electron app with AGI Code turned on, against the stand-in server or, with
// AGI_DESKTOP_CODE_SERVER set, a real one. It needs `pnpm build:electron` first and a display.
//   node electron/agiCode/__tests__/agi-code-acceptance.mjs [--pictures <folder>]
/* global WebSocket, document, fetch, innerHeight, innerWidth, window -- the functions sent to a page run there */
import assert from 'node:assert/strict';
import console from 'node:console';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { URL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.resolve(here, '../../..');
const { _electron } = createRequire(path.join(desktop, '../../package.json'))('@playwright/test');
const real = process.env.AGI_DESKTOP_CODE_SERVER ?? null;
const at = process.argv.indexOf('--pictures');
const pictures = at < 0 ? null : process.argv[at + 1];
const owned = fs.mkdtempSync(path.join(os.tmpdir(), 'agi-desktop-code-'));
const home = path.join(owned, 'home');
const codeHome = path.join(owned, 'code-home');
const profile = path.join(owned, 'profile');
const record = path.join(owned, 'record.json');
// What the system would open: the app hands links to xdg-open, and this one writes them down.
const programs = path.join(owned, 'programs');
const openedLinks = path.join(owned, 'opened.txt');
for (const folder of [home, codeHome, programs]) fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(path.join(programs, 'xdg-open'), `#!/bin/sh\necho "$1" >> ${openedLinks}\n`, {
  mode: 0o755,
});

const SECRETS = ['Rotate the billing keys', '/home/person/private-ledger', codeHome];
const PAGE = `<!doctype html><title>AGI</title><body><h1>Hosted page</h1><script>
  window.heard = [];
  window.agiHost?.onRuntimeEvent((event) => window.heard.push(event));
  window.ask = async (command, args) => {
    const answer = await window.agiHost.invokeRuntime(command, args);
    window.heard.push({ command, answer });
    return answer;
  };
</script></body>`;

const hosted = http.createServer((request, response) => {
  if (request.url.startsWith('/api/')) {
    response.writeHead(request.url === '/api/me' ? 401 : 204, {
      'content-type': 'application/json',
    });
    response.end();
    return;
  }
  response.setHeader('content-type', 'text/html');
  response.end(PAGE);
});
await new Promise((resolve) => hosted.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${hosted.address().port}`;

const passed = [];
const failed = [];
const check = (name, value) => {
  (value ? passed : failed).push(name);
  console.log(`${value ? 'ok  ' : 'FAIL'} ${name}`);
};

const app = await _electron.launch({
  executablePath: process.env.AGI_ELECTRON_BINARY || undefined,
  cwd: desktop,
  args: ['--no-sandbox', `--agi-cloud-app-origin=${origin}`, desktop],
  env: {
    PATH: `${programs}:${process.env.PATH}`,
    DISPLAY: process.env.DISPLAY,
    XAUTHORITY: process.env.XAUTHORITY ?? '',
    HOME: home,
    XDG_CONFIG_HOME: path.join(owned, 'config'),
    // The app names its data folder itself, whatever --user-data-dir says. Without this one it
    // would open and change the settings of the AGI Desktop a person uses on this computer.
    AGI_DESKTOP_USER_DATA_DIR: profile,
    AGI_CLOUD_APP_ORIGIN: origin,
    AGI_CODE_HOME: codeHome,
    AGI_DESKTOP_CODE_SERVER: real ?? path.join(here, 'fixtures/fake-agi-code-server.mjs'),
    FAKE_AGI_CODE_RECORD: record,
    FAKE_AGI_CODE_MODE: '',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    HTTP_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1',
  },
});

const electronProcess = app.process();
const inMain = (work, argument) => app.evaluate(work, argument);
const codeContents = (work, argument) =>
  app.evaluate(
    async ({ webContents }, [source, value]) => {
      const code = webContents
        .getAllWebContents()
        .find(
          (contents) =>
            /^http:\/\/127\.0\.0\.1:\d+\/|^data:/.test(contents.getURL()) &&
            contents.session.storagePath?.endsWith('agi-code'),
        );
      if (!code) return null;
      return (0, eval)(`(${source})`)(code, value);
    },
    [work.toString(), argument],
  );
const until = async (name, read, timeout = 60_000) => {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await read().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out: ${name}`);
    await sleep(200);
  }
};
const picture = async (name) => {
  if (!pictures) return;
  fs.mkdirSync(pictures, { recursive: true });
  const view = app
    .windows()
    .find((window) => /^data:|127\.0\.0\.1/.test(window.url()) && !window.url().startsWith(origin));
  await view
    ?.screenshot({ path: path.join(pictures, `${name}.png`), timeout: 10_000 })
    .catch((error) => console.log(`no picture ${name}: ${error.message.split('\n')[0]}`));
};

if (process.env.AGI_ACCEPTANCE_TRACE) {
  app.process().stdout.on('data', (chunk) => process.stdout.write(`app  ${chunk}`));
  await inMain(({ app: electronApp, BrowserWindow, webContents }) => {
    for (const name of ['before-quit', 'will-quit', 'quit', 'window-all-closed'])
      electronApp.on(name, () => console.log(name, BrowserWindow.getAllWindows().length));
    globalThis.traceView = () => {
      for (const contents of webContents.getAllWebContents())
        for (const name of ['will-navigate', 'will-redirect', 'did-navigate', 'did-fail-load'])
          contents.on(name, (...args) =>
            console.log(
              name,
              contents.getURL().slice(0, 60),
              args[0]?.url ?? args.slice(1, 4).join(' '),
            ),
          );
    };
  });
}

try {
  assert.equal(
    await inMain(({ app: electronApp }) => electronApp.getPath('userData')),
    profile,
    'the app opened a data folder that is not this run’s own',
  );
  await inMain(({ dialog }) => {
    globalThis.asked = [];
    globalThis.reply = 0;
    dialog.showMessageBox = async (...args) => {
      const options = args.at(-1);
      globalThis.asked.push({ title: options.title, detail: options.detail });
      return { response: globalThis.reply, checkboxChecked: false };
    };
  });
  const answerWith = (response) =>
    inMain((_electronModule, value) => void (globalThis.reply = value), response);
  const asked = () => inMain(() => globalThis.asked);

  const page = await until('the hosted page', async () =>
    app.windows().find((window) => window.url().startsWith(origin)),
  );
  await page.waitForFunction(() => window.agiHost !== undefined);
  const ask = (command, args) =>
    page.evaluate(([name, value]) => window.ask(name, value), [command, args]);
  const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const bounds = { x: 0, y: 60, width: size.width, height: size.height - 60 };

  const preferences = await page.evaluate(() => window.agiHost.readPreferences());
  check('the setting is off in a new profile', preferences.preferences.agiCode === false);
  const refused = await ask('agi_code_show', { bounds });
  check('turned off, the view is refused', refused.ok === false);
  check('turned off, no server was started', !fs.existsSync(record));

  const turnOn = () => page.evaluate(() => window.agiHost.writePreferences({ agiCode: true }));
  await turnOn();
  check('a declined dialog leaves it off', (await ask('agi_code_show', { bounds })).ok === false);
  check(
    'the dialog says that allowed folders do not count in AGI Code',
    (await asked()).some((entry) => entry.detail.includes('do not count there')),
  );
  await answerWith(1);
  const on = await until('the setting to be on', async () => {
    const state = await turnOn();
    return state.preferences.agiCode === true;
  });
  check('a confirmed dialog turns it on', on);

  check(
    'a view too small to read is refused',
    (await ask('agi_code_show', { bounds: { x: 0, y: 0, width: 40, height: 40 } })).ok === false,
  );

  const first = await ask('agi_code_show', { bounds });
  assert.equal(first.ok, true, JSON.stringify(first));
  check(
    'the page hears only whether it shows and how it is doing',
    Object.keys(first.value).sort().join() === 'failure,status,visible',
  );
  check('the view stays away until AGI Code is in it', first.value.visible === false);
  const shows = () =>
    page.evaluate(() =>
      window.heard.some(({ kind, state }) => kind === 'agi-code' && state.visible),
    );
  check('the page hears when it is there', await until('the view to show', shows));
  const url = await until('the Code view', () =>
    codeContents((code) =>
      /^http:/.test(code.getURL()) && !code.isLoading() ? code.getURL() : null,
    ),
  );
  const port = new URL(url).port;
  await sleep(real ? 6_000 : 700);
  await picture('02-open');
  check('the view is a loopback page on a port of its own', port !== '' && port !== '4773');
  check(
    'the view holds the app, signed in',
    real
      ? !url.includes('/pair')
      : await codeContents((code) =>
          code.executeJavaScript(
            "document.querySelector('h1').textContent === 'Rotate the billing keys'",
          ),
        ),
  );
  check(
    'the view has no bridge to this app',
    await codeContents((code) =>
      code.executeJavaScript('window.agiHost === undefined && typeof require === "undefined"'),
    ),
  );
  check(
    'the view sees no AGI cookies',
    await codeContents((code) =>
      code.session.cookies
        .get({})
        .then((all) => all.every((cookie) => cookie.domain === '127.0.0.1')),
    ),
  );

  const inView = (source) =>
    codeContents((code, script) => code.executeJavaScript(script, true), source);
  const frame = () => inView('window.agiDesktopFrame.read()');
  check(
    'the view can hear about its window and ask for two places, and nothing else',
    (await inView('Object.keys(window.agiDesktopFrame).sort().join()')) === 'ask,onChange,read',
  );
  const firstFrame = await frame();
  check(
    'it is told the platform, full screen, the window buttons, the theme and the zoom',
    Object.keys(firstFrame).sort().join() === 'fullScreen,platform,theme,windowButtons,zoom' &&
      firstFrame.platform === process.platform &&
      firstFrame.fullScreen === false &&
      firstFrame.zoom === 1,
  );
  await page.evaluate(() => document.documentElement.setAttribute('data-theme-preference', 'dark'));
  check(
    'it follows the appearance of the app',
    await until('dark', async () => (await frame()).theme === 'dark', 10_000).catch(() => false),
  );
  await inView("window.agiDesktopFrame.ask('home'); window.agiDesktopFrame.ask('quit'); null");
  await inView("window.agiDesktopFrame.ask('settings'); null");
  await sleep(300);
  check(
    'the page hears that AGI Code asks for its home and the settings, and no other word',
    (await page.evaluate(() =>
      window.heard
        .filter(({ kind }) => kind === 'agi-code-ask')
        .map(({ place }) => place)
        .join(),
    )) === 'home,settings',
  );

  const menu = (...labels) =>
    inMain(({ Menu }, path) => {
      let items = Menu.getApplicationMenu().items;
      let found = null;
      for (const label of path) {
        found = items.find((entry) => entry.label === label);
        items = found?.submenu?.items ?? [];
      }
      if (!found.enabled) return 'off';
      found.click();
      return 'on';
    }, labels);
  await menu('View', 'Zoom In');
  await menu('View', 'Zoom In');
  const zoomed = await until(
    'the zoom of the view',
    () => codeContents((code) => (code.getZoomFactor() > 1.4 ? code.getZoomFactor() : null)),
    10_000,
  ).catch(() => null);
  check(
    'the view has the zoom of the window',
    zoomed !== null &&
      Math.abs(
        zoomed -
          (await inMain(({ BrowserWindow }) =>
            BrowserWindow.getAllWindows()
              .find((window) => window.isVisible())
              .webContents.getZoomFactor(),
          )),
      ) < 0.01 &&
      Math.abs((await frame()).zoom - zoomed) < 0.01,
  );
  await menu('View', 'Actual Size');

  const fullScreen = (on) =>
    inMain(
      ({ BrowserWindow }, next) =>
        BrowserWindow.getAllWindows()
          // macOS says that a window in full screen cannot be resized.
          .find((window) => window.isVisible() && (window.isResizable() || window.isFullScreen()))
          .setFullScreen(next),
      on,
    );
  const saysFullScreen = async (on) =>
    (await frame()).fullScreen === on &&
    (await page.evaluate(() => window.agiHost.fullScreen.read())) === on;
  await fullScreen(true);
  check(
    'the page and the view hear of full screen',
    await until('full screen', () => saysFullScreen(true), 10_000).catch(() => false),
  );
  await fullScreen(false);
  check(
    'and that it ended',
    await until('the end of full screen', () => saysFullScreen(false), 10_000).catch(() => false),
  );

  await inView(
    "window.keys = []; addEventListener('keydown', (event) => window.keys.push(event.key)); null",
  );
  const windows = () =>
    inMain(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).length,
    );
  const before = { windows: await windows(), url: page.url() };
  await sleep(600);
  await menu('File', 'New Chat');
  check(
    'New Chat in the menu is a new chat in AGI Code while it is in front',
    await until('the key', () => inView("window.keys.includes('n')"), 5_000).catch(() => false),
  );
  check('and the page stays where it is', page.url() === before.url && (await shows()));
  check(
    'Open Folder is off while AGI Code is in front',
    (await menu('File', 'Open Folder')) === 'off',
  );
  await inView('window.keys = []; null');
  await codeContents(
    (code, modifier) => {
      for (const type of ['keyDown', 'keyUp'])
        code.sendInputEvent({ type, keyCode: 'N', modifiers: [modifier, 'shift'] });
    },
    process.platform === 'darwin' ? 'meta' : 'control',
  );
  check(
    'a chord of the app opens one new window and never reaches AGI Code',
    (await until('a new window', async () => (await windows()) > before.windows, 10_000).catch(
      () => false,
    )) && !(await inView("window.keys.some((key) => key.toLowerCase() === 'n')")),
  );
  await inMain(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .filter((window) => window.isVisible() && window.isResizable())
      .sort((one, other) => other.id - one.id)[0]
      .close(),
  );

  const denied = await codeContents((code) =>
    code.executeJavaScript(
      `Promise.all([
      navigator.mediaDevices?.getUserMedia({ video: true }).then(() => 'camera', () => null),
      navigator.mediaDevices?.getUserMedia({ audio: true }).then(() => 'microphone', () => null),
      Notification.requestPermission().then((answer) => (answer === 'granted' ? 'notifications' : null)),
      new Promise((resolve) => navigator.geolocation.getCurrentPosition(() => resolve('location'), () => resolve(null))),
    ])`,
      true,
    ),
  );
  check(
    'camera, microphone, notifications and location are denied',
    denied.every((entry) => !entry),
  );
  await codeContents((code) => {
    globalThis.downloads = [];
    code.session.on('will-download', (event, item) =>
      globalThis.downloads.push([event.defaultPrevented, item.getURL()]),
    );
    return code.executeJavaScript(
      "const a=document.createElement('a');a.href='data:text/plain,x';a.download='x.txt';document.body.append(a);a.click()",
      true,
    );
  });
  await sleep(800);
  check(
    'a download is refused',
    (await inMain(() => globalThis.downloads)).every(([prevented]) => prevented),
  );

  // The stand-in for the system's opener works on Linux only.
  if (process.env.AGI_ACCEPTANCE_TRACE) await inMain(() => globalThis.traceView());
  if (process.platform === 'linux') {
    await codeContents((code) =>
      code.executeJavaScript(
        "setTimeout(() => (location.href = 'https://example.com/leave'), 0); null",
        true,
      ),
    );
    const left = await until(
      'the link to open',
      async () =>
        fs
          .readFileSync(openedLinks, 'utf8')
          .split('\n')
          .some((line) => line === 'https://example.com/leave'),
      10_000,
    ).catch(() => false);
    check(
      'a link out of the view opens in the browser instead',
      left && (await codeContents((code) => code.getURL())).startsWith(`http://127.0.0.1:${port}/`),
    );
  }

  const probe = await page.evaluate(
    (target) =>
      fetch(`http://127.0.0.1:${target}/`, { mode: 'no-cors' }).then(
        () => 'answered',
        () => 'failed',
      ),
    port,
  );
  check('the hosted page cannot reach the port', probe === 'failed');
  const socket = await page.evaluate(
    (target) =>
      new Promise((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${target}/`);
        ws.onopen = () => resolve('answered');
        ws.onerror = () => resolve('failed');
      }),
    port,
  );
  check('nor open a socket to it', socket === 'failed');
  await ask('browser_pane_open', { bounds, address: `http://127.0.0.1:${port}/` });
  await sleep(700);
  const paneState = await ask('browser_pane_state', {});
  check(
    'nor read it through the browser pane',
    !JSON.stringify(paneState).includes(SECRETS[0]) &&
      !/AGI Code|Pair/.test(paneState.value?.title ?? ''),
  );
  await ask('browser_pane_close', {});

  const thread = real ? 'thread:not-there' : 'thread:1';
  const opened = await ask('agi_code_open_thread', { bounds, threadId: thread });
  assert.equal(opened.ok, true);
  await until('the thread', () =>
    codeContents(
      (code) => code.getURL().includes('/threads/') || code.getURL().split('/').length > 4,
    ),
  );
  check('a thread opens by its id', true);
  check(
    'a made-up id is refused',
    (await ask('agi_code_open_thread', { bounds, threadId: '../../settings' })).ok === false,
  );

  if (!real) {
    await ask('agi_code_hide', {});
    await ask('agi_code_show', { bounds });
    const press = () =>
      codeContents((code) => {
        code.sendInputEvent({ type: 'mouseDown', x: 200, y: 200, button: 'left', clickCount: 1 });
        code.sendInputEvent({ type: 'mouseUp', x: 200, y: 200, button: 'left', clickCount: 1 });
      });
    await press();
    await sleep(150);
    check(
      'a press just after the page moved the view does nothing',
      (await codeContents((code) => code.getTitle())) !== 'approved',
    );
    await sleep(700);
    await press();
    await sleep(300);
    check(
      'a press after that works',
      (await codeContents((code) => code.getTitle())) === 'approved',
    );
  }

  const visible = () =>
    inMain(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some((window) =>
        window.contentView.children.some(
          (view) =>
            view.webContents?.session.storagePath?.endsWith('agi-code') && view.getVisible(),
        ),
      ),
    );
  check('the view shows', await visible());
  await page.reload();
  await page.waitForFunction(() => window.agiHost !== undefined);
  await sleep(300);
  check('a reload of the hosted page hides the view', !(await visible()));
  await ask('agi_code_show', { bounds });

  const copied = await ask('agi_code_act', { action: 'copy-details' });
  const details = await inMain(({ clipboard }) => clipboard.readText());
  check(
    'the details copied for support hold no port and no folder',
    copied.ok && !details.includes(port) && !details.includes(codeHome),
  );
  check(
    'an unknown action is refused',
    (await ask('agi_code_act', { action: 'quit' })).ok === false,
  );

  const heard = JSON.stringify(await page.evaluate(() => window.heard));
  const boot = real ? {} : JSON.parse(fs.readFileSync(record, 'utf8')).boot;
  for (const [name, value] of [
    ['the port', port],
    ['the thread title', SECRETS[0]],
    ['the path of a project', SECRETS[1]],
    ['the data folder', SECRETS[2]],
    ['the exchange secret', boot.desktopExchangeSecret ?? 'none'],
    ['the readiness secret', boot.desktopReadinessSecret ?? 'none'],
  ])
    check(`the hosted page never heard ${name}`, !heard.includes(value));

  if (!real) {
    await answerWith(0);
    const before = (await asked()).length;
    await inMain(({ app: electronApp }) => electronApp.quit());
    await sleep(1_500);
    const question = (await asked()).slice(before);
    check(
      'quitting during a turn asks first',
      question.some((entry) => entry.detail.includes('AGI Code turn')),
    );
    check(
      'Cancel keeps the turn running',
      (await inMain(() => true)) &&
        !JSON.parse(fs.readFileSync(record, 'utf8')).seen.some((entry) => entry.stopped),
    );
  }
  await answerWith(1);
  const closed = app.waitForEvent('close');
  await inMain(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  const ended = await Promise.race([closed.then(() => true), sleep(20_000).then(() => false)]);
  check('the app closes after a confirmed quit', ended);
  if (!real)
    check(
      'a confirmed quit lets the server finish',
      JSON.parse(fs.readFileSync(record, 'utf8')).seen.some((entry) => entry.stopped),
    );
  console.log(`${passed.length} checks passed, ${failed.length} failed`);
  process.exitCode = failed.length > 0 ? 1 : 0;
} finally {
  await Promise.race([app.close().catch(() => undefined), sleep(15_000)]);
  electronProcess.kill('SIGKILL');
  hosted.close();
  if (!process.env.AGI_KEEP_ACCEPTANCE)
    fs.rmSync(owned, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
