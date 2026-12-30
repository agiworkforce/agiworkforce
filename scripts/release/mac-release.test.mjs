import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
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
import { parse } from 'yaml';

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
const DESKTOP_TAG = 'v-cloud-desktop-1.0.0';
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
  security: `command="$1"
while [ "$#" -gt 0 ]; do case "$1" in -a) name="$2" ;; -w) open=1 ;; esac; shift; done
case "$command" in
find-identity) cat "$STATE/identities" ;;
find-generic-password) [ -s "$STATE/keychain-$name" ] || exit 44
  [ -z "$open" ] || { echo "$name" >>"$STATE/opened"; cat "$STATE/keychain-$name"; } ;;
delete-generic-password) echo "delete $name" >>"$STATE/typed"; rm "$STATE/keychain-$name" ;;
-i) read -r line; echo "$line" >>"$STATE/typed"
  name="$(sed 's/.* -a "\\([^"]*\\)".*/\\1/' <<<"$line")"
  sed 's/.* -w "\\([^"]*\\)".*/\\1/' <<<"$line" >"$STATE/keychain-$name" ;;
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
  pnpm: `echo "pnpm $1 $2 $3" >>"$STATE/log"
if [ "$2" = electron-builder ]; then
  mkdir release
  for name in "AGI Desktop-1.0.0-arm64" "AGI Desktop-1.0.0"; do
    echo "$name $RANDOM" >"release/$name.dmg"; echo "$name $RANDOM" >"release/$name-mac.zip"
  done
fi`,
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
    'scripts/release/mac-release.sh',
    'scripts/release/build-desktop-mac-local.sh',
    'scripts/release/publish-desktop-mac-local.sh',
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
  write(path.join(repo, '.gitignore'), 'dist/\nrelease/\n!scripts/release/\n');
  write(path.join(repo, 'apps/desktop/electron/agiCodeSource.json'), '{"inRelease":false}');
  write(
    path.join(repo, 'scripts/release/verify-desktop-mac-release.sh'),
    '#!/bin/bash\nset -e\necho "verify" >>"$STATE/log"\ncd "$1"\nshasum -a 256 *.dmg *.zip >SHA256SUMS\n',
    0o755,
  );
  for (const file of [
    'apps/desktop/electron/build-main.mjs',
    'apps/desktop/electron/notarizeInstallers.mjs',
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
  const { accessKeyId, secretAccessKey } = STORE_CREDENTIALS;
  state('keychain-store', `${endpoint} ${STORE_BUCKET} ${accessKeyId} ${secretAccessKey}\n`);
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
    git('tag', '-f', DESKTOP_TAG);
  };
  execFileSync('git', ['init', '--quiet', '--bare', at('origin.git')]);
  git('remote', 'add', 'origin', at('origin.git'));
  save();

  const run = (args, env = {}) =>
    new Promise((resolve) => {
      execFile(
        'bash',
        args,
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
            ...env,
          },
        },
        (error, stdout, stderr) => resolve({ ok: !error, output: `${stdout}${stderr}` }),
      );
    });
  const publish = (env) => run(['scripts/release/publish-cli-local.sh', VERSION], env);
  const publishDesktop = () => run(['scripts/release/publish-desktop-mac-local.sh', '1.0.0']);
  const lines = (name) =>
    readFileSync(at('state', name), 'utf8').trim().split('\n').filter(Boolean);
  const log = () => lines('log');
  return {
    ...{ at, repo, address, objects, hooks, state, git, save, notaryFile, endpoint },
    ...{ run, publish, publishDesktop, lines, log },
  };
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
  // Each reading is a question the owner has to answer.
  assert.deepEqual(mac.lines('opened'), ['store', 'cli-signing-key']);
});

test('no program may read a saved key by itself', onMac, async (t) => {
  const mac = await releaseMac(t);
  const file = mac.at('release.key');
  writeFileSync(file, privatePem(releaseKey));
  const saved = await mac.run(['scripts/release/mac-release.sh', 'cli-key', file]);
  assert.ok(saved.ok, saved.output);
  const [removed, added] = mac.lines('typed');
  assert.equal(removed, 'delete cli-signing-key');
  assert.match(
    added,
    /^add-generic-password -s "AGI downloads store" -a "cli-signing-key" -T "" -w "/,
  );
  const checked = await mac.run(['scripts/release/mac-release.sh', 'check']);
  assert.match(checked.output, /ready {4}key that signs the CLI's list of checksums/);
  assert.equal(existsSync(mac.at('state/opened')), false);
});

test('the store is asked for again until its address is one', onMac, async (t) => {
  const mac = await releaseMac(t);
  mac.state('keychain-store', '');
  const { accessKeyId, secretAccessKey } = STORE_CREDENTIALS;
  const answers = [
    'store.example.test',
    `${mac.endpoint}/`,
    STORE_BUCKET,
    accessKeyId,
    secretAccessKey,
  ];
  writeFileSync(mac.at('answers'), answers.map((answer) => `${answer}\n`).join(''));
  // Its questions go to the terminal, which script(1) stands in for. A person answers one at a time.
  const command = `while read -r line; do sleep 0.4; echo "$line"; done <'${mac.at('answers')}' |
    { cat; sleep 3; } | script -q /dev/null bash scripts/release/mac-release.sh store`;
  const { ok, output } = await mac.run(['-c', command]);
  assert.ok(ok, output);
  assert.match(output, /That is no full address/);
  assert.match(output, /lets this key write and delete/);
  const saved = [mac.endpoint, STORE_BUCKET, accessKeyId, secretAccessKey].join(' ');
  assert.equal(readFileSync(mac.at('state/keychain-store'), 'utf8').trim(), saved);
});

test("a new key from Apple keeps the address for the CLI's crash reports", onMac, async (t) => {
  const mac = await releaseMac(t);
  const reports = 'AGI_CLI_SENTRY_DSN=https://key@reports.example.test/1';
  writeFileSync(mac.notaryFile, `APPLE_API_KEY=old\n${reports}\nAPPLE_API_KEY_ID=OLD\n`);
  const file = mac.at('AuthKey_new.p8');
  writeFileSync(file, privatePem(releaseKey));
  const issuer = '01234567-89ab-cdef-0123-456789abcdef';
  const args = ['scripts/release/mac-release.sh', 'notary', file, 'ABCDE12345', issuer];
  const { ok, output } = await mac.run(args);
  assert.ok(ok, output);
  const saved = readFileSync(mac.notaryFile, 'utf8');
  assert.match(saved, /^APPLE_API_KEY=.*AuthKey_ABCDE12345\.p8\nAPPLE_API_KEY_ID=ABCDE12345\n/);
  assert.ok(saved.endsWith(`APPLE_API_ISSUER=${issuer}\n${reports}\n`), saved);
});

test('a stopped upload goes on with the same files', onMac, async (t) => {
  const mac = await releaseMac(t);
  let writes = 0;
  mac.hooks.beforePut = (key) => (key.startsWith(TAG) && (writes += 1) > 3 ? 500 : undefined);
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
    [(mac) => mac.state('keychain-store', ''), /no key of the downloads store/],
    [(mac) => mac.state('keychain-store', `${mac.endpoint} absent id secret`), /refuses the saved/],
    [(mac) => (mac.hooks.beforePut = () => 403), /refuses the saved key/],
    [(mac) => mac.state('keychain-cli-signing-key', ''), /no key that signs the CLI/],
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

test('programs signed for a rehearsal are never offered', onMac, async (t) => {
  const mac = await releaseMac(t);
  const { ok, output } = await mac.publish({ AGI_CLI_REHEARSAL_IDENTITY: '-' });
  assert.equal(ok, false);
  assert.match(output, /AGI_CLI_REHEARSAL_IDENTITY is set/);
  assert.deepEqual(mac.log(), []);
});

const onAppleSilicon = {
  skip:
    `${process.platform} ${process.arch}` !== 'darwin arm64' && 'Desktop is built on such a Mac',
};

test(
  'a Desktop release is built, checked and offered, and goes on after a stop',
  onAppleSilicon,
  async (t) => {
    const mac = await releaseMac(t);
    mac.hooks.beforePut = (key) => (key.endsWith('.zip') ? 500 : undefined);
    const stopped = await mac.publishDesktop();
    assert.equal(stopped.ok, false);
    assert.match(stopped.output, /answered 500/);
    assert.match(stopped.output, /sends no crash reports/);
    assert.equal(mac.objects.has('index/v-cloud-desktop.json'), false);
    const built = [
      'pnpm install --frozen-lockfile ',
      'pnpm --filter @agiworkforce/desktop typecheck',
      'pnpm --filter @agiworkforce/desktop typecheck:electron',
      'pnpm --filter @agiworkforce/desktop lint',
      'pnpm --filter @agiworkforce/desktop test',
      'build-main.mjs',
      'pnpm exec electron-builder --mac',
      'notarizeInstallers.mjs',
      'verify',
    ];
    assert.deepEqual(mac.log(), built);

    mac.hooks.beforePut = () => undefined;
    const archive = path.join(mac.repo, 'apps/desktop/release/AGI Desktop-1.0.0-mac.zip');
    const whole = readFileSync(archive);
    writeFileSync(archive, 'damaged');
    const refused = await mac.publishDesktop();
    assert.equal(refused.ok, false);
    assert.match(refused.output, /has changed since/);
    assert.deepEqual(mac.log(), built);

    writeFileSync(archive, whole);
    const { ok, output } = await mac.publishDesktop();
    assert.ok(ok, output);
    assert.deepEqual(mac.log(), [...built, 'verify']);
    assert.match(
      mac.objects.get('index/v-cloud-desktop.json').body.toString(),
      /"v-cloud-desktop-1\.0\.0"/,
    );
  },
);

test('a Desktop release needs its tag, a clean tree and every key', onAppleSilicon, async (t) => {
  await Promise.all(
    [
      [(mac) => mac.git('tag', '-d', DESKTOP_TAG), /does not name the checked-out commit/],
      [(mac) => writeFileSync(path.join(mac.repo, 'new.txt'), 'x'), /uncommitted changes/],
      [(mac) => mac.state('identities', ''), /no valid "Developer ID Application/],
      [(mac) => rmSync(mac.notaryFile), /is missing/],
      [(mac) => mac.state('keychain-store', ''), /no key of the downloads store/],
    ].map(async ([change, expected]) => {
      const mac = await releaseMac(t);
      change(mac);
      const { ok, output } = await mac.publishDesktop();
      assert.equal(ok, false, String(expected));
      assert.match(output, expected);
      assert.deepEqual(mac.log(), []);
    }),
  );
});

test("only the list of this tag's own archives is attested", async (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'agi-attest-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const workflow = readFileSync(path.join(REPO_ROOT, '.github/workflows/release-cli.yml'), 'utf8');
  const { steps } = parse(workflow).jobs.attest;
  const step = steps.findIndex(({ name }) => name === "Require the archives this tag's run built");
  assert.ok(step > 0 && step < steps.findIndex(({ run }) => run?.includes('cosign sign-blob')));

  const built = path.join(folder, 'state/builds');
  for (const name of ARCHIVES.filter((archive) => !archive.includes('darwin'))) {
    const platform = name.replace('windows', 'win32').replace(/^agiworkforce-|\..*$/g, '');
    mkdirSync(path.join(built, `archive-${platform}`), { recursive: true });
    writeFileSync(path.join(built, `archive-${platform}`, name), `archive ${name}`);
  }
  mkdirSync(path.join(folder, 'bin'));
  writeFileSync(path.join(folder, 'bin/gh'), `#!/bin/bash\n${STANDINS.gh}\n`, { mode: 0o755 });
  writeFileSync(path.join(folder, 'state/run'), '41');
  const digest = (text) => createHash('sha256').update(text).digest('hex');
  const attempt = (content) => {
    const list = ARCHIVES.map((name) => `${digest(content(name))}  ${name}\n`).join('');
    writeFileSync(path.join(folder, 'SHA256SUMS'), list);
    rmSync(path.join(folder, 'built'), { recursive: true, force: true });
    return spawnSync('bash', ['-c', steps[step].run], {
      cwd: folder,
      encoding: 'utf8',
      env: {
        PATH: `${path.join(folder, 'bin')}:/usr/bin:/bin`,
        STATE: path.join(folder, 'state'),
        GITHUB_REPOSITORY: 'x/y',
        GITHUB_REF_NAME: TAG,
        GITHUB_SHA: 'a'.repeat(40),
      },
    });
  };
  const own = attempt((name) => `archive ${name}`);
  assert.equal(own.status, 0, own.stderr);
  const older = attempt((name) => `older ${name}`);
  assert.equal(older.status, 1);
  assert.match(older.stderr, /does not name the agiworkforce-linux-arm64/);
  assert.match(older.stderr, new RegExp(`delete dist/cli-release/${VERSION}`));
  writeFileSync(path.join(folder, 'state/run'), '');
  assert.match(attempt((name) => `archive ${name}`).stderr, /has no finished build/);
});
