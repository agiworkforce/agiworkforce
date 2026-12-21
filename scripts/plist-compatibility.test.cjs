'use strict';

// plist 5 is an ES module with a new XML parser. The root override gives it to
// packages written against plist 3, so each one is run here through its own copy.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');

const root = process.cwd();
const MINIMUM_PLIST = [5, 0, 1];

function packageDirectory(requireFrom, name) {
  let directory = path.dirname(fs.realpathSync(requireFrom.resolve(name)));
  while (!fs.existsSync(path.join(directory, 'package.json'))) directory = path.dirname(directory);
  return directory;
}

// pnpm links a package's dependencies beside it, so the sibling is the copy that package loads.
function sibling(directory, name) {
  let modules = path.dirname(directory);
  while (path.basename(modules) !== 'node_modules') modules = path.dirname(modules);
  return fs.realpathSync(path.join(modules, ...name.split('/')));
}

function requireOf(directory) {
  return createRequire(path.join(directory, 'package.json'));
}

const desktopRequire = createRequire(path.join(root, 'apps/desktop/package.json'));
const mobileRequire = createRequire(path.join(root, 'apps/mobile/package.json'));
const appBuilderLib = packageDirectory(
  requireOf(packageDirectory(desktopRequire, 'electron-builder')),
  'app-builder-lib',
);
const osxSign = sibling(appBuilderLib, '@electron/osx-sign');
const universal = sibling(appBuilderLib, '@electron/universal');
const configPlugins = packageDirectory(
  requireOf(packageDirectory(mobileRequire, 'expo')),
  '@expo/config-plugins',
);
const simplePlist = sibling(sibling(configPlugins, 'xcode'), 'simple-plist');

const consumers = {
  'app-builder-lib': sibling(appBuilderLib, 'plist'),
  '@electron/osx-sign': sibling(osxSign, 'plist'),
  '@electron/universal': sibling(universal, 'plist'),
  'simple-plist': sibling(simplePlist, 'plist'),
  'apps/mobile': packageDirectory(mobileRequire, 'plist'),
};

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agi-plist-compat-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true }));

const INFO = {
  CFBundleIdentifier: 'com.example.compat',
  CFBundleName: 'Größe & <Name>',
  CFBundleURLTypes: [{ CFBundleURLSchemes: ['agi'], CFBundleURLName: 'Links' }],
  ElectronAsarIntegrity: { 'Resources/app.asar': { algorithm: 'SHA256', hash: 'abc' } },
  LSMinimumSystemVersion: '12.0',
  NSHighResolutionCapable: true,
  NSSupportsAutomaticGraphicsSwitching: false,
  Count: 3,
};

function assertAppleAccepts(file) {
  if (process.platform !== 'darwin') return;
  const lint = spawnSync('/usr/bin/plutil', ['-lint', file], { encoding: 'utf8' });
  assert.equal(lint.status, 0, lint.stdout + lint.stderr);
}

test('every consumer loads a plist with the bounded binary parser', () => {
  for (const [name, directory] of Object.entries(consumers)) {
    const { version } = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
    const parts = version.split('.').map(Number);
    const newer = parts.findIndex((part, index) => part !== MINIMUM_PLIST[index]);
    assert.ok(newer === -1 || parts[newer] > MINIMUM_PLIST[newer], `${name} loads ${version}`);
  }
});

test('electron-builder writes and reads back an Info.plist that Apple tools accept', async () => {
  const { savePlistFile, parsePlistFile } = requireOf(appBuilderLib)('./out/util/plist.js');
  const file = path.join(scratch, 'Info.plist');
  await savePlistFile(file, INFO);
  assert.deepEqual(await parsePlistFile(file), INFO);
  assertAppleAccepts(file);
});

test('electron-builder reads the entitlements this repository signs with', async () => {
  const { parsePlistFile } = requireOf(appBuilderLib)('./out/util/plist.js');
  const directory = path.join(root, 'apps/desktop');
  const listed = spawnSync('git', ['ls-files', '*.plist'], { cwd: directory, encoding: 'utf8' });
  const files = listed.stdout.split('\n').filter(Boolean);
  assert.ok(files.length > 0, 'apps/desktop tracks no property list');
  for (const file of files) {
    const parsed = await parsePlistFile(path.join(directory, file));
    assert.ok(Object.keys(parsed).length > 0, `${file} parsed to nothing`);
  }
});

test('osx-sign adds its team and app group to sandbox entitlements', async () => {
  const { preAutoEntitlements } = requireOf(osxSign)('./dist/cjs/util-entitlements.js');
  const { build, parse } = requireOf(osxSign)('plist');
  const app = path.join(scratch, 'Compat.app');
  fs.mkdirSync(path.join(app, 'Contents'), { recursive: true });
  fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), build(INFO));
  const entitlements = path.join(scratch, 'sandbox.plist');
  fs.writeFileSync(entitlements, build({ 'com.apple.security.app-sandbox': true }));

  const written = await preAutoEntitlements(
    { app, platform: 'mas', identity: { name: '3rd Party Mac (TEAM123456)' } },
    { entitlements },
    { identity: { name: '3rd Party Mac (TEAM123456)' } },
  );
  const result = parse(fs.readFileSync(written, 'utf8'));
  assert.equal(result['com.apple.security.app-sandbox'], true);
  assert.equal(result['com.apple.developer.team-identifier'], 'TEAM123456');
  assert.deepEqual(result['com.apple.security.application-groups'], [
    'TEAM123456.com.example.compat',
  ]);
  assertAppleAccepts(written);
  const info = path.join(app, 'Contents', 'Info.plist');
  assert.equal(parse(fs.readFileSync(info, 'utf8')).ElectronTeamID, 'TEAM123456');
  assertAppleAccepts(info);
});

test('the universal build and the Xcode project reader load and use it', () => {
  assert.equal(typeof requireOf(universal)(universal).makeUniversalApp, 'function');
  const simple = requireOf(simplePlist)(simplePlist);
  assert.deepEqual(simple.parse(simple.stringify(INFO)), INFO);
});

test('a small binary plist of chained references is read once per object, not doubled', () => {
  // Object n is a two-item array that names object n + 1 twice, so reading each
  // reference afresh takes 2^60 steps.
  const depth = 60;
  const objects = Array.from({ length: depth }, (_, n) => Buffer.from([0xa2, n + 1, n + 1]));
  objects.push(Buffer.from([0x09]));
  const header = Buffer.from('bplist00');
  const offsets = [];
  let position = header.length;
  for (const object of objects) {
    offsets.push(position);
    position += object.length;
  }
  const trailer = Buffer.alloc(32);
  trailer[6] = 1;
  trailer[7] = 1;
  trailer.writeBigUInt64BE(BigInt(objects.length), 8);
  trailer.writeBigUInt64BE(0n, 16);
  trailer.writeBigUInt64BE(BigInt(position), 24);
  const file = path.join(scratch, 'chain.plist');
  fs.writeFileSync(file, Buffer.concat([header, ...objects, Buffer.from(offsets), trailer]));

  const child = spawnSync(
    process.execPath,
    [
      '-e',
      `const { parseBinary } = require(process.argv[1]);
       const chain = parseBinary(require('node:fs').readFileSync(process.argv[2]));
       process.stdout.write(String(Array.isArray(chain) && chain[0] === chain[1]));`,
      consumers['app-builder-lib'],
      file,
    ],
    { encoding: 'utf8', timeout: 10_000 },
  );
  assert.equal(child.status, 0, child.stderr || String(child.error));
  assert.equal(child.stdout, 'true');
});
