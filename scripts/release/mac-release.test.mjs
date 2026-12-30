import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  FORMULA_PATH,
  INSTALLER_PATH,
  REPO_ROOT,
  loadProducts,
  parseIndex,
} from '../lib/release-downloads.mjs';
import { STORE_BUCKET, STORE_CREDENTIALS, startObjectServer } from './fixtures/object-server.mjs';
import { pinnedSigningKey, signManifest } from './sign-release-manifest.mjs';

const pair = () => generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicPem = ({ publicKey }) => publicKey.export({ type: 'spki', format: 'pem' }).trim();
const privatePem = ({ privateKey }) => privateKey.export({ type: 'pkcs8', format: 'pem' });
const releaseKey = pair();
const pinned = `RELEASE_SIGNING_KEY='${publicPem(releaseKey)}'\n`;

test('only a key that the installer pins may sign a release', () => {
  const pem = privatePem(releaseKey);
  for (const given of [pem, Buffer.from(pem).toString('base64')]) {
    assert.ok(signManifest(Buffer.from('list'), pinnedSigningKey(given, pinned)).length > 60);
  }
  assert.throws(() => pinnedSigningKey(privatePem(pair()), pinned), /not one that .* pins/);
  assert.throws(() => pinnedSigningKey('', pinned), /not a PEM private key/);
});

const BASE = 'https://downloads.fixture.test';
const VERSION = '0.0.12';
const TAG = `v-cli-${VERSION}`;
const ARCHIVES = [
  'agiworkforce-darwin-arm64.tar.gz',
  'agiworkforce-darwin-x64.tar.gz',
  'agiworkforce-linux-arm64.tar.gz',
  'agiworkforce-linux-x64.tar.gz',
  'agiworkforce-windows-arm64.zip',
  'agiworkforce-windows-x64.zip',
];

// The programs that would reach Apple, GitHub, Sigstore or the owner's keychain. Everything else,
// the scripts, Git, the signature and the store's protocol, is real.
const STANDINS = {
  security: `case "$1" in
find-identity) cat "$STATE/identities" ;;
find-generic-password) while [ "$#" -gt 0 ]; do [ "$1" = -a ] && name="$2"; shift; done
  cat "$STATE/keychain-$name" 2>/dev/null ;;
esac`,
  codesign: `for last; do :; done
case "$1" in
-d) printf 'TeamIdentifier=D2PR62RLT4\\nflags=0x10000(runtime)\\nTimestamp=now\\n' >&2 ;;
--force) printf ' signed' >>"$last"; echo "codesign $(basename "$last")" >>"$STATE/log" ;;
esac`,
  xcrun: `echo "notarize" >>"$STATE/log"; echo '{"status":"'"$(cat "$STATE/notary")"'"}'`,
  cosign: `echo "cosign $5" >>"$STATE/log"`,
  gh: `while [ "$#" -gt 0 ]; do case "$1" in --dir) dir="$2" ;; --name) name="$2" ;; esac
  command="$command $1"; shift; done
case "$command" in
" run list"*) cat "$STATE/run" ;;
" run download"*sigstore-bundle*) mkdir -p "$dir"; echo '{}' >"$dir/SHA256SUMS.sigstore.json" ;;
" run download"*) mkdir -p "$dir"; cp -R "$STATE/builds/." "$dir/"; echo "download" >>"$STATE/log" ;;
" workflow run"*) echo "attest" >>"$STATE/log"; echo "https://github.com/x/y/actions/runs/77" ;;
esac`,
};

async function releaseMac(t) {
  const home = realpathSync(mkdtempSync(path.join(tmpdir(), 'agi-mac-release-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const at = (...parts) => path.join(home, ...parts);
  const write = (file, content, mode) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    if (mode) chmodSync(file, mode);
  };
  const repo = at('repo');
  for (const file of [
    'scripts/release/lib/mac-release.sh',
    'scripts/release/publish-cli-local.sh',
    'scripts/release/sign-cli-mac.sh',
    'scripts/release/sign-release-manifest.mjs',
    'scripts/release/publish-downloads.mjs',
    'scripts/release/downloads-base.mjs',
    'scripts/lib/release-downloads.mjs',
    'scripts/lib/object-store.mjs',
    'scripts/lib/rollout/pinned-release-keys.mjs',
    'scripts/config/release-downloads.json',
    'apps/cli/entitlements.mac.plist',
    FORMULA_PATH,
  ]) {
    mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    cpSync(path.join(REPO_ROOT, file), path.join(repo, file));
  }
  write(path.join(repo, INSTALLER_PATH), pinned);
  const address = path.join(repo, 'apps/web/lib/releases/downloads.json');
  write(address, JSON.stringify({ baseUrl: BASE }));
  write(path.join(repo, '.gitignore'), 'dist/\n');
  for (const file of [
    'apps/cli/scripts/cli-smoke.mjs',
    'scripts/release/verify-cli-protocol-handshake.mjs',
    'scripts/release/scan-release-artifact.mjs',
  ]) {
    write(
      path.join(repo, file),
      `import { appendFileSync } from 'node:fs';\nappendFileSync(process.env.STATE + '/log', '${path.basename(file)}\\n');\n`,
    );
  }

  for (const [name, body] of Object.entries(STANDINS)) {
    write(at('bin', name), `#!/bin/bash\n${body}\n`, 0o755);
  }
  const { objects, hooks, endpoint } = await startObjectServer(t);
  write(
    at('fetch.mjs'),
    [
      'const real = globalThis.fetch;',
      'const { createObjectStore } = await import(process.env.STORE_MODULE);',
      'const store = createObjectStore(JSON.parse(process.env.STORE));',
      `globalThis.fetch = async (url, options) => String(url).startsWith('${BASE}/')`,
      `  ? new Response((await store.get(decodeURIComponent(String(url).slice(${BASE.length + 1})))).body)`,
      '  : real(url, options);',
    ].join('\n'),
  );
  const state = (name, content) => write(at('state', name), content);
  state('identities', '  1) AB "Developer ID Application: AGI AUTOMATION LLC (D2PR62RLT4)"\n');
  state('notary', 'Accepted');
  state('run', '41');
  state('log', '');
  state('keychain-cli-signing-key', Buffer.from(privatePem(releaseKey)).toString('base64'));
  state('keychain-endpoint', endpoint);
  state('keychain-bucket', STORE_BUCKET);
  state('keychain-access-key-id', STORE_CREDENTIALS.accessKeyId);
  state('keychain-secret-access-key', STORE_CREDENTIALS.secretAccessKey);
  for (const name of ARCHIVES) {
    const folder = at('state/builds', `archive-${name}`);
    mkdirSync(folder, { recursive: true });
    if (name.includes('darwin')) {
      const programs = at('programs');
      write(path.join(programs, 'agi'), `program of ${name}`);
      write(path.join(programs, 'agiworkforce'), `program of ${name}`);
      execFileSync('tar', ['-czf', path.join(folder, name), '-C', programs, '.']);
    } else {
      write(path.join(folder, name), `archive ${name}`);
    }
  }
  write(at('AuthKey.p8'), 'fixture');
  const notaryFile = at('notary.env');
  write(
    notaryFile,
    `APPLE_API_KEY=${at('AuthKey.p8')}\nAPPLE_API_KEY_ID=ID\nAPPLE_API_ISSUER=ISSUER\n`,
    0o600,
  );

  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', ...args],
      { cwd: repo, encoding: 'utf8' },
    ).trim();
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'core.hooksPath', '/dev/null');
  const save = () => {
    git('add', '-A');
    git('commit', '--quiet', '--allow-empty', '-m', 'fixture');
    git('push', '--quiet', at('origin.git'), 'HEAD:main');
    git('tag', '-f', TAG);
  };
  execFileSync('git', ['init', '--quiet', '--bare', at('origin.git')]);
  git('remote', 'add', 'origin', at('origin.git'));
  save();

  const publish = () =>
    new Promise((resolve) => {
      execFile(
        'bash',
        ['scripts/release/publish-cli-local.sh', VERSION],
        {
          cwd: repo,
          env: {
            HOME: home,
            PATH: `${at('bin')}:${path.dirname(process.execPath)}:/usr/bin:/bin`,
            STATE: at('state'),
            AGI_RELEASE_ENV_FILE: notaryFile,
            NODE_OPTIONS: `--import ${at('fetch.mjs')}`,
            STORE_MODULE: path.join(repo, 'scripts/lib/object-store.mjs'),
            STORE: JSON.stringify({ endpoint, bucket: STORE_BUCKET, ...STORE_CREDENTIALS }),
          },
        },
        (error, stdout, stderr) => resolve({ ok: !error, output: `${stdout}${stderr}` }),
      );
    });
  const log = () => readFileSync(at('state/log'), 'utf8').trim().split('\n').filter(Boolean);
  return { repo, address, objects, hooks, state, git, save, publish, log, notaryFile };
}

const onMac = { skip: process.platform !== 'darwin' && 'signing runs on a Mac only' };

test('a CLI release is signed here, attested, tried and then offered', onMac, async (t) => {
  const mac = await releaseMac(t);
  const { ok, output } = await mac.publish();
  assert.ok(ok, output);
  assert.deepEqual(mac.log(), [
    'download',
    'codesign agi',
    'codesign agiworkforce',
    'notarize',
    'codesign agi',
    'codesign agiworkforce',
    'notarize',
    'cli-smoke.mjs',
    'verify-cli-protocol-handshake.mjs',
    'scan-release-artifact.mjs',
    'attest',
    `cosign https://github.com/agiworkforce/agiworkforce/.github/workflows/release-cli.yml@refs/tags/${TAG}`,
  ]);
  const product = loadProducts().find(({ tagPrefix }) => tagPrefix === 'v-cli-');
  const [release] = parseIndex(mac.objects.get('index/v-cli.json').body.toString(), product);
  assert.deepEqual(
    release.assets.map(({ name }) => name).sort(),
    [...ARCHIVES, 'SHA256SUMS', 'SHA256SUMS.sig', 'SHA256SUMS.sigstore.json'].sort(),
  );
});

test('a stopped upload goes on with the same files', onMac, async (t) => {
  const mac = await releaseMac(t);
  let writes = 0;
  mac.hooks.beforePut = () => ((writes += 1) > 3 ? 500 : undefined);
  assert.equal((await mac.publish()).ok, false);
  assert.equal(mac.objects.has('index/v-cli.json'), false);
  mac.hooks.beforePut = () => undefined;
  const { ok, output } = await mac.publish();
  assert.ok(ok, output);
  assert.match(output, /already there/);
  for (const once of ['download', 'attest']) {
    assert.equal(mac.log().filter((line) => line === once).length, 1, once);
  }
});

test('nothing is signed or sent when something is missing', onMac, async (t) => {
  const cases = [
    [(mac) => mac.state('identities', ''), /no valid "Developer ID Application/],
    [(mac) => chmodSync(mac.notaryFile, 0o644), /readable by its owner only/],
    [(mac) => rmSync(mac.notaryFile), /is missing/],
    [(mac) => mac.state('keychain-bucket', ''), /no bucket for the downloads store/],
    [(mac) => mac.state('keychain-cli-signing-key', privatePem(pair())), /not one that/],
    [(mac) => mac.state('run', ''), /no finished build/],
    [(mac) => writeFileSync(path.join(mac.repo, 'new.txt'), 'x'), /uncommitted changes/],
    [(mac) => mac.git('tag', '-d', TAG), /does not name the checked-out commit/],
    [
      (mac) => {
        mac.git('commit', '--quiet', '--allow-empty', '-m', 'not on main');
        mac.git('tag', '-f', TAG);
      },
      /is not on origin\/main/,
    ],
    [
      (mac) => {
        writeFileSync(mac.address, '{"baseUrl":"https://github.com/x/y/releases/download"}');
        mac.save();
      },
      /still offers downloads from GitHub/,
    ],
  ];
  await Promise.all(
    cases.map(async ([change, expected]) => {
      const mac = await releaseMac(t);
      change(mac);
      const { ok, output } = await mac.publish();
      assert.equal(ok, false, String(expected));
      assert.match(output, expected);
      assert.equal(mac.objects.size, 0);
      assert.deepEqual(mac.log(), []);
    }),
  );
});

test('a program Apple refuses is not published', onMac, async (t) => {
  const mac = await releaseMac(t);
  mac.state('notary', 'Invalid');
  const { ok, output } = await mac.publish();
  assert.equal(ok, false);
  assert.match(output, /Apple refused agiworkforce-darwin-arm64/);
  assert.equal(mac.objects.size, 0);
  assert.equal(existsSync(path.join(mac.repo, 'dist')), false);
});
