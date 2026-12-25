#!/usr/bin/env node
/**
 * Stands between every app under test and the local web server, so a tester can
 * take the connection away, slow it down or make the server fail by pressing a
 * button on a page. Turning Wi-Fi off does none of that for a server on the same
 * machine, and it would cut off an agent that is using the screen.
 *
 *   pnpm --filter @agiworkforce/web exec next dev -p 3001     the web server, moved
 *   node scripts/qa/network-gate.mjs                          takes its place on 3000
 *   http://localhost:3999                                     the page with the buttons
 */
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const MODES = {
  normal: { label: 'Normal', does: 'Everything passes.' },
  slow: { label: 'Slow', does: 'Every answer starts 5 seconds late.' },
  offline: { label: 'No connection', does: 'Every request is dropped without an answer.' },
  failing: {
    label: 'Server errors',
    does: 'Every data request is answered with status 503. Pages still load.',
  },
  'fail-once': {
    label: 'One server error',
    does: 'The next request that changes something is answered with status 503, then Normal.',
  },
};
const SLOW_MS = 5000;

function page(mode, seen) {
  const button = ([name, { label, does }]) =>
    `<form method="post" action="/${name}"><button${name === mode ? ' aria-pressed="true"' : ''}>${label}</button> ${does}</form>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Network gate: ${MODES[mode].label}</title>
<style>body{font:18px/1.6 system-ui;margin:40px;max-width:760px}button{font:inherit;padding:10px 18px;min-width:220px;margin:6px 12px 6px 0}button[aria-pressed=true]{background:#2563eb;color:#fff;border:0;border-radius:6px}</style>
<h1>Network gate: ${MODES[mode].label}</h1>${Object.entries(MODES).map(button).join('')}
<p>Requests that changed something since you last pressed a button: <strong>${seen.length}</strong></p>
<ol>${seen
    .slice(-20)
    .map((line) => `<li>${line.replace(/[<&]/g, '')}</li>`)
    .join('')}</ol>
<p>Reload this page to count again.</p></html>`;
}

export function createGate({ target, slowMs = SLOW_MS }) {
  let mode = 'normal';
  let seen = [];
  const isData = (url) => /^\/(api|auth)\//.test(url);
  const changes = (method) => !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const server = http.createServer((req, res) => {
    if (changes(req.method)) seen.push(`${req.method} ${req.url.split('?')[0]}`);
    if (mode === 'offline') {
      req.socket.destroy();
      return;
    }
    const failsNow =
      (mode === 'failing' && isData(req.url)) ||
      (mode === 'fail-once' && isData(req.url) && changes(req.method));
    if (failsNow) {
      if (mode === 'fail-once') mode = 'normal';
      req.resume();
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: 'The network gate answered instead of the server.',
            code: 'service_unavailable',
          },
        }),
      );
      return;
    }
    const pass = () => {
      const onward = http.request(
        { ...target, method: req.method, path: req.url, headers: req.headers },
        (answer) => {
          res.writeHead(answer.statusCode, answer.statusMessage, answer.rawHeaders);
          answer.pipe(res);
        },
      );
      onward.on('error', () => res.destroy());
      res.on('close', () => onward.destroy());
      req.pipe(onward);
    };
    if (mode === 'slow') setTimeout(pass, slowMs);
    else pass();
  });
  const open = new Set();
  server.on('connection', (socket) => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
  });
  server.on('upgrade', (req, socket, head) => {
    if (mode === 'offline') {
      socket.destroy();
      return;
    }
    const onward = net.connect(target.port, target.hostname, () => {
      const headers = [];
      for (let index = 0; index < req.rawHeaders.length; index += 2)
        headers.push(`${req.rawHeaders[index]}: ${req.rawHeaders[index + 1]}`);
      onward.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n`);
      onward.write(head);
      onward.pipe(socket).pipe(onward);
    });
    onward.on('error', () => socket.destroy());
    socket.on('error', () => onward.destroy());
  });

  const control = http.createServer((req, res) => {
    const wanted = req.url.slice(1);
    if (req.method === 'POST' && Object.hasOwn(MODES, wanted)) {
      mode = wanted;
      seen = [];
      // Answers already on their way end too, as they would when a cable is pulled.
      if (mode === 'offline') for (const socket of open) socket.destroy();
      res.writeHead(303, { location: '/' });
      res.end();
      return;
    }
    res.writeHead(req.url === '/' ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(mode, seen));
  });
  return { server, control };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      listen: { type: 'string', default: '3000' },
      server: { type: 'string', default: '3001' },
      control: { type: 'string', default: '3999' },
    },
  });
  const { server, control } = createGate({
    target: { hostname: 'localhost', port: Number(values.server) },
  });
  for (const [listener, port] of [
    [server, values.listen],
    [control, values.control],
  ]) {
    listener.on('error', (error) => {
      console.error(
        error.code === 'EADDRINUSE'
          ? `Port ${port} is in use. Stop what uses it, or choose another.`
          : error.message,
      );
      process.exit(1);
    });
    listener.listen(Number(port), 'localhost');
  }
  console.log(
    `Network gate: http://localhost:${values.listen} passes to ${values.server}. Buttons at http://localhost:${values.control}. Stop it with Control C.`,
  );
}
