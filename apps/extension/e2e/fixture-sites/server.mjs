#!/usr/bin/env node
// Controlled local sites for driving the AGI Extension. One node:http server on
// 127.0.0.1 serves every *.test host by its Host header; map *.test to 127.0.0.1
// in the browser (--host-resolver-rules="MAP *.test 127.0.0.1").
//
//   FIXTURE_DATA_DIR=<dir> node server.mjs          start (port FIXTURE_PORT, default 4180)
//   FIXTURE_DATA_DIR=<dir> node server.mjs reset    clear stored records and uploads
//   node server.mjs write-resume <dir>              write the synthetic resume PDF and text
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { PORT, Store, send, siteUrl } from './lib/core.mjs';
import * as careers from './sites/careers.mjs';
import * as crm from './sites/crm.mjs';
import * as shops from './sites/shops.mjs';
import * as permits from './sites/permits.mjs';
import * as files from './sites/files.mjs';
import * as practice from './sites/practice.mjs';
import * as admin from './sites/admin.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const resumePath = path.join(here, 'data', 'resume-robin-example.txt');
const dataDir = path.resolve(
  process.env.FIXTURE_DATA_DIR || path.join(os.tmpdir(), 'agi-fixture-sites-data'),
);
const command = process.argv[2];

if (command === 'write-resume') {
  const out = path.resolve(process.argv[3] || '.');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'resume-robin-example.pdf'), files.resumePdf(resumePath));
  fs.copyFileSync(resumePath, path.join(out, 'resume-robin-example.txt'));
  console.log(`wrote ${path.join(out, 'resume-robin-example.pdf')} and .txt`);
  process.exit(0);
}

const store = new Store(dataDir);
if (command === 'reset') {
  store.reset();
  console.log(`reset ${dataDir}`);
  process.exit(0);
}

const routes = new Map([
  [careers.HOST, careers.handle],
  [crm.HOST, crm.handle],
  ...shops.HOSTS.map((h) => [h, shops.handle]),
  ...permits.HOSTS.map((h) => [h, permits.handle]),
  [files.HOST, files.handle],
  [practice.HOST, practice.handle],
  [practice.BANK_HOST, practice.handle],
  [admin.HOST, admin.handle],
]);

const server = http.createServer(async (req, res) => {
  const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  const url = new URL(req.url, `http://${host}:${PORT}`);
  try {
    if (url.pathname.startsWith('/__admin/')) return await admin.handle(req, res, url, store);
    const handler = routes.get(host);
    if (!handler) {
      return send(
        res,
        404,
        `<!doctype html><title>Unknown fixture host</title><p>No fixture site at this address. See <a href="${siteUrl(admin.HOST)}">${siteUrl(admin.HOST)}</a>.</p>`,
      );
    }
    return await handler(req, res, url, store, { resumePath });
  } catch (error) {
    console.error('%s %s%s:', req.method, host, url.pathname, error);
    if (!res.headersSent)
      send(
        res,
        error.status || 500,
        `<!doctype html><title>Server error</title><h1>Something went wrong</h1>`,
      );
    else res.end();
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`fixture sites on http://127.0.0.1:${PORT} (data: ${dataDir})`);
  for (const h of [...routes.keys()]) console.log(`  ${siteUrl(h)}`);
});
