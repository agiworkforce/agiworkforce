#!/usr/bin/env node
// Stands in for the AGI Code server: the same start-up envelope, readiness proof, one-time
// exchange and thread list, with a secret-looking title and path that must never reach the page.
import { Buffer } from 'node:buffer';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import process from 'node:process';
import { setTimeout } from 'node:timers';
import { URL } from 'node:url';

const mode = process.env.FAKE_AGI_CODE_MODE ?? '';
const record = process.env.FAKE_AGI_CODE_RECORD;
const boot = JSON.parse(readFileSync(3, 'utf8').split('\n')[0]);

const THREAD_TITLE = 'Rotate the billing keys';
const THREAD_PATH = '/home/person/private-ledger';
const spent = new Set();
const seen = [];
const note = (entry) => {
  seen.push(entry);
  if (record) writeFileSync(record, JSON.stringify({ boot, seen, args: process.argv.slice(2) }));
};
const mac = (secret, message) => createHmac('sha256', secret).update(message).digest('hex');

function accepts(credential) {
  const [expires, nonce, proof] = String(credential).split('.');
  const expected = mac(boot.desktopExchangeSecret, `agi-code-exchange:${expires}:${nonce}`);
  if (proof?.length !== expected.length) return false;
  if (!timingSafeEqual(Buffer.from(proof), Buffer.from(expected))) return false;
  if (Number(expires) <= Date.now() || spent.has(nonce)) return false;
  spent.add(nonce);
  return true;
}

// What the page of AGI Code does with the shell: it takes the frame, and asks for home or settings.
const FRAME_SCRIPT = `
  const show = (id, value) => (document.getElementById(id).textContent = value);
  const frame = window.agiDesktopFrame;
  const take = (next) => {
    show('frame', JSON.stringify(next));
    document.body.style.colorScheme = next?.theme ?? 'light';
  };
  frame?.read().then(take);
  frame?.onChange(take);
  for (const place of ['home', 'settings'])
    document.getElementById(place).onclick = () => frame?.ask(place);
  addEventListener('keydown', (event) =>
    show('key', [event.ctrlKey && 'Control', event.metaKey && 'Command', event.shiftKey && 'Shift', event.key]
      .filter(Boolean).join(' ')));
`;

if (mode === 'exits') {
  process.stderr.write(`The database could not be opened. ${boot.t3Home}, port ${boot.port}\n`);
  process.exit(1);
}

const speaks = (request) => request.headers['x-t3-orchestration-protocol'] === '2';

const server = createServer((request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${boot.port}`);
  const signedIn = (request.headers.cookie ?? '').includes('agi_code_session=yes');
  note({ path: url.pathname, signedIn });
  response.setHeader('content-security-policy', "frame-ancestors 'none'");
  if (url.pathname === '/.well-known/t3/desktop-readiness') {
    const secret = mode === 'impostor' ? 'another-secret' : boot.desktopReadinessSecret;
    response.end(mac(secret, `t3-desktop-readiness:${url.searchParams.get('challenge')}`));
  } else if (url.pathname === '/.well-known/t3/environment') {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ environmentId: 'env-1' }));
  } else if (url.pathname === '/api/auth/browser-session') {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const { credential } = JSON.parse(body);
      const ok = accepts(credential);
      note({ exchange: ok, replay: accepts(credential) });
      if (ok) response.setHeader('set-cookie', 'agi_code_session=yes; HttpOnly; Path=/');
      response.statusCode = ok ? 200 : 401;
      response.end('{}');
    });
  } else if (url.pathname === '/api/orchestration/work') {
    response.statusCode = signedIn ? (speaks(request) && mode !== 'deaf' ? 200 : 500) : 401;
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ working: mode === 'idle' ? 0 : 1 }));
  } else if (url.pathname === '/api/orchestration/stop') {
    const asked = request.method === 'POST' && speaks(request);
    response.statusCode = signedIn ? (asked && mode !== 'deaf' ? 200 : 500) : 401;
    note({ stopWork: response.statusCode });
    if (mode === 'crashes at stop') process.exit(3);
    response.end('{}');
  } else if (url.pathname === '/file') {
    response.setHeader('content-disposition', 'attachment; filename="notes.txt"');
    response.end('notes');
  } else {
    response.setHeader('content-type', 'text/html');
    response.write(`<!doctype html><title>${THREAD_TITLE}</title><body style="background:Canvas;color:CanvasText">
      <h1>${signedIn ? THREAD_TITLE : 'Pair this browser'}</h1><p>${THREAD_PATH}</p>
      <p id="path">${url.pathname}</p><button id="approve" style="position:fixed;inset:0"
      onclick="document.title='approved'">Approve</button>
      <nav style="position:fixed;z-index:1;inset:0 0 auto 160px;background:Canvas">
      <button id="home">Home</button> <button id="settings">Settings of the app</button>
      <p>The app says: <span id="frame"></span></p><p>Last key: <span id="key"></span></p></nav>`);
    // Apart, so nothing that comes from the request is written beside a script.
    response.end(`<script>${FRAME_SCRIPT}</script></body>`);
  }
});

// A socket that opens, so a refused one was refused by the app and not by this stand-in.
server.on('upgrade', (request, socket) => {
  const key = `${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${createHash('sha1').update(key).digest('base64')}\r\n\r\n`,
  );
});

const stop = () => {
  note({ stopped: true });
  if (mode !== 'stuck') process.exit(0);
};
process.on('SIGTERM', stop);
if (boot.desktopLauncherStdin) {
  process.stdin.resume();
  process.stdin.on('end', stop);
}
if (mode !== 'silent') server.listen(boot.port, boot.host, () => note({ listening: true }));
else setTimeout(() => undefined, 1_000_000);
if (mode === 'crashes') setTimeout(() => process.exit(3), 600);
