'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { after, before, test } = require('node:test');
const { promisify } = require('node:util');

const run = promisify(execFile);
const root = process.cwd();
const VERSION = '44.10.2';
const MINIMUM_TAR = [8, 0, 2];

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

function manifest(directory) {
  return JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
}

const desktopRequire = createRequire(path.join(root, 'apps/desktop/package.json'));
const webRequire = createRequire(path.join(root, 'apps/web/package.json'));
const electronBuilderDirectory = packageDirectory(desktopRequire, 'electron-builder');
const appBuilderLibDirectory = packageDirectory(
  createRequire(path.join(electronBuilderDirectory, 'package.json')),
  'app-builder-lib',
);
const e2bDirectory = packageDirectory(webRequire, 'e2b');
const rebuildDirectory = sibling(appBuilderLibDirectory, '@electron/rebuild');
const nodeGypDirectory = sibling(rebuildDirectory, 'node-gyp');
const nodeGypCli = path.join(nodeGypDirectory, 'bin', 'node-gyp.js');

const consumers = {
  'app-builder-lib': appBuilderLibDirectory,
  e2b: e2bDirectory,
  'node-gyp': nodeGypDirectory,
};
const tarDirectories = Object.fromEntries(
  Object.entries(consumers).map(([name, directory]) => [name, sibling(directory, 'tar')]),
);
const tar = createRequire(path.join(tarDirectories['node-gyp'], 'package.json'))('tar');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agi-tar-compat-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true }));

function workDirectory(name) {
  const directory = path.join(scratch, name);
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

test('every tar consumer loads one copy at or above the version that fixes the advisories', () => {
  const real = new Set(Object.values(tarDirectories));
  assert.equal(real.size, 1, `expected one tar copy, found ${[...real].join(', ')}`);
  const version = manifest([...real][0])
    .version.split('.')
    .map(Number);
  assert.ok(
    version[0] === MINIMUM_TAR[0] &&
      (version[1] > MINIMUM_TAR[1] ||
        (version[1] === MINIMUM_TAR[1] && version[2] >= MINIMUM_TAR[2])),
    `tar ${version.join('.')} is below ${MINIMUM_TAR.join('.')}`,
  );
});

test('the tar calls app-builder-lib and e2b make still work on tar 8', async () => {
  const source = workDirectory('source');
  fs.mkdirSync(path.join(source, 'app', 'nested'), { recursive: true });
  fs.writeFileSync(path.join(source, 'app', 'main.js'), 'main\n');
  fs.writeFileSync(path.join(source, 'app', 'nested', 'data.txt'), 'data\n');
  fs.symlinkSync('main.js', path.join(source, 'app', 'link.js'));

  // app-builder-lib targets/archive.js: create({file, portable, cwd, prefix}, ['.'])
  const archive = path.join(scratch, 'target.tar');
  await tar.create(
    { file: archive, portable: true, cwd: path.join(source, 'app'), prefix: 'release' },
    ['.'],
  );
  const extractedArchive = workDirectory('extracted-archive');
  await tar.extract({ file: archive, cwd: extractedArchive });
  assert.equal(
    fs.readFileSync(path.join(extractedArchive, 'release', 'main.js'), 'utf8'),
    'main\n',
  );
  assert.equal(
    fs.readFileSync(path.join(extractedArchive, 'release', 'nested', 'data.txt'), 'utf8'),
    'data\n',
  );
  assert.equal(fs.readlinkSync(path.join(extractedArchive, 'release', 'link.js')), 'main.js');

  // app-builder-lib util/electronGet.js: extract({file, cwd, strip: 1}) of a downloaded .tar.gz
  const downloaded = path.join(scratch, 'toolset.tar.gz');
  await tar.create({ file: downloaded, gzip: true, cwd: source }, ['app']);
  const stripped = workDirectory('stripped');
  await tar.extract({ file: downloaded, cwd: stripped, strip: 1 });
  assert.equal(fs.readFileSync(path.join(stripped, 'main.js'), 'utf8'), 'main\n');
  assert.equal(fs.existsSync(path.join(stripped, 'app')), false);

  // e2b template context: create({gzip, cwd, follow, noDirRecurse, file}, relativePaths)
  const context = path.join(scratch, 'context.tar.gz');
  await tar.create({ gzip: true, cwd: source, follow: true, noDirRecurse: true, file: context }, [
    'app',
    'app/main.js',
    'app/link.js',
  ]);
  const extractedContext = workDirectory('extracted-context');
  await tar.extract({ file: context, cwd: extractedContext });
  assert.equal(fs.readFileSync(path.join(extractedContext, 'app', 'link.js'), 'utf8'), 'main\n');
  assert.equal(fs.lstatSync(path.join(extractedContext, 'app', 'link.js')).isSymbolicLink(), false);
  assert.equal(fs.existsSync(path.join(extractedContext, 'app', 'nested')), false);
});

test('every installed node-gyp copy carries the tar 8 patch', () => {
  const virtualStore = path.join(root, 'node_modules', '.pnpm');
  const copies = fs.readdirSync(virtualStore).filter((name) => name.startsWith('node-gyp@'));
  assert.ok(copies.length > 0, 'no node-gyp is installed');
  const repair =
    'pnpm applies a patch only when it builds a package, and it skips a package whose parent did not change; ' +
    'run `pnpm install --force` (or delete node_modules and install) to apply patches/node-gyp@12.4.0.patch';
  for (const copy of copies) {
    const directory = path.join(virtualStore, copy, 'node_modules', 'node-gyp');
    const tarMajor = Number(
      manifest(fs.realpathSync(path.join(directory, '..', 'tar'))).version.split('.')[0],
    );
    if (tarMajor < 8) continue;
    const install = fs.readFileSync(path.join(directory, 'lib', 'install.js'), 'utf8');
    assert.doesNotMatch(
      install,
      /pipeline\(\s*res\.body[\s\S]{0,400}?tar\.extract\(/,
      `${copy} streams into tar 8: ${repair}`,
    );
    if (copy.includes('=')) {
      const configure = fs.readFileSync(path.join(directory, 'lib', 'configure.js'), 'utf8');
      assert.match(configure, /auto_regeneration/, `${copy} lacks the make workaround: ${repair}`);
    }
  }
});

let server;
let distUrl;
let tarballBytes;
let served = { tarball: () => tarballBytes, shasums: () => '' };

before(async () => {
  const tree = workDirectory('headers');
  const top = path.join(tree, `node-v${VERSION}`);
  fs.mkdirSync(path.join(top, 'include', 'node'), { recursive: true });
  fs.writeFileSync(
    path.join(top, 'include', 'node', 'node_version.h'),
    '#define NODE_MAJOR_VERSION 44\n',
  );
  fs.writeFileSync(path.join(top, 'include', 'node', 'common.gypi'), '{}\n');
  fs.writeFileSync(path.join(top, 'README.md'), 'not a header\n');
  const file = path.join(scratch, `node-v${VERSION}-headers.tar.gz`);
  await tar.create({ file, gzip: true, cwd: tree }, [`node-v${VERSION}`]);
  tarballBytes = fs.readFileSync(file);
  const digest = createHash('sha256').update(tarballBytes).digest('hex');
  served.shasums = () => `${digest}  node-v${VERSION}-headers.tar.gz\n`;

  server = http.createServer((request, response) => {
    if (request.url === `/v${VERSION}/node-v${VERSION}-headers.tar.gz`) {
      response.end(served.tarball());
    } else if (request.url === `/v${VERSION}/SHASUMS256.txt`) {
      response.end(served.shasums());
    } else {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  distUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());

function nodeGyp(args, options = {}) {
  const environment = { ...process.env };
  for (const name of ['http_proxy', 'HTTP_PROXY', 'https_proxy', 'HTTPS_PROXY', 'npm_config_proxy'])
    delete environment[name];
  return run(process.execPath, [nodeGypCli, ...args], {
    env: environment,
    timeout: 60_000,
    ...options,
  });
}

test('the patched node-gyp downloads, checksums and extracts the headers through tar 8', async () => {
  const devdir = workDirectory('devdir');
  await nodeGyp(['install', `--devdir=${devdir}`, `--target=${VERSION}`, `--dist-url=${distUrl}`]);
  const installed = path.join(devdir, VERSION);
  assert.equal(
    fs.readFileSync(path.join(installed, 'include', 'node', 'node_version.h'), 'utf8'),
    '#define NODE_MAJOR_VERSION 44\n',
  );
  assert.ok(fs.existsSync(path.join(installed, 'include', 'node', 'common.gypi')));
  assert.ok(fs.existsSync(path.join(installed, 'installVersion')));
  assert.equal(fs.existsSync(path.join(installed, 'README.md')), false);
});

test('the patched node-gyp rejects a header download whose checksum differs', async () => {
  const devdir = workDirectory('devdir-tampered');
  const real = served.shasums;
  served.shasums = () => `${'0'.repeat(64)}  node-v${VERSION}-headers.tar.gz\n`;
  try {
    await assert.rejects(
      nodeGyp(['install', `--devdir=${devdir}`, `--target=${VERSION}`, `--dist-url=${distUrl}`]),
      (error) => /local checksum .* not match remote/.test(`${error.stderr}${error.stdout}`),
    );
  } finally {
    served.shasums = real;
  }
  assert.equal(fs.existsSync(path.join(devdir, VERSION, 'include')), false);
});

test('the patched node-gyp installs from a local tarball', async () => {
  const devdir = workDirectory('devdir-tarball');
  const tarball = path.join(scratch, 'local-headers.tar.gz');
  fs.writeFileSync(tarball, tarballBytes);
  await nodeGyp(['install', `--devdir=${devdir}`, `--target=${VERSION}`, `--tarball=${tarball}`]);
  assert.ok(fs.existsSync(path.join(devdir, VERSION, 'include', 'node', 'node_version.h')));
});

test('a build from the pnpm patched node-gyp directory reaches make without a regeneration rule', async () => {
  assert.ok(nodeGypDirectory.includes('='), 'node-gyp is no longer installed as a patched package');
  const devdir = workDirectory('devdir-build');
  await nodeGyp(['install', `--devdir=${devdir}`, `--target=${VERSION}`, `--dist-url=${distUrl}`]);
  const project = workDirectory('project');
  fs.writeFileSync(
    path.join(project, 'binding.gyp'),
    JSON.stringify({ targets: [{ target_name: 'empty', type: 'none' }] }),
  );
  await nodeGyp(
    ['configure', `--devdir=${devdir}`, `--target=${VERSION}`, `--dist-url=${distUrl}`],
    {
      cwd: project,
    },
  );
  const makefile = fs.readFileSync(path.join(project, 'build', 'Makefile'), 'utf8');
  assert.equal(/^Makefile:.*=/m.test(makefile), false);
  await run('make', ['-C', path.join(project, 'build')], { timeout: 60_000 });
});
