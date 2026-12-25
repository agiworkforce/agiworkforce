import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createObjectStore, signRequest } from '../lib/object-store.mjs';
import {
  FORMULA_PATH,
  INSTALLER_PATH,
  REPO_ROOT,
  compareVersions,
  downloadsBaseErrors,
  indexKey,
  loadProducts,
  normalizeBaseUrl,
  parseIndex,
  planRetention,
  productForTag,
  renderIndex,
  withBaseUrl,
} from '../lib/release-downloads.mjs';
import {
  publishRelease,
  readGitHubRelease,
  readLocalRelease,
  verifyPublic,
} from './publish-downloads.mjs';

const products = loadProducts();
const cli = products.find((product) => product.tagPrefix === 'v-cli-');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pem = publicKey.export({ type: 'spki', format: 'pem' }).trim();
const installerSource = `RELEASE_SIGNING_KEY='${pem}'\n`;
const credentials = { accessKeyId: 'fixture-id', secretAccessKey: 'fixture-secret' };

function cliRelease(version, mutate = () => {}) {
  const archive = Buffer.from(`archive ${version}`);
  const manifest = Buffer.from(`${digest(archive)}  agiworkforce-linux-x64.tar.gz\n`);
  const files = new Map([
    ['agiworkforce-linux-x64.tar.gz', archive],
    ['SHA256SUMS', manifest],
    ['SHA256SUMS.sig', sign('sha256', manifest, privateKey)],
    ['SHA256SUMS.sigstore.json', Buffer.from('{}')],
  ]);
  mutate(files);
  return { prerelease: version.includes('-'), publishedAt: '2026-12-24T00:00:00Z', files };
}

/** An S3 stand-in that checks every signature and honours the conditional writes. */
async function objectServer(t) {
  const objects = new Map();
  const writes = [];
  const hooks = { beforePut: () => undefined };
  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(request.url, `http://${request.headers.host}`);
      const names = /SignedHeaders=([^,]+)/.exec(request.headers.authorization ?? '')?.[1];
      const headers = Object.fromEntries(
        (names ?? '')
          .split(';')
          .filter((name) => name && name !== 'host' && !name.startsWith('x-amz-'))
          .map((name) => [name, request.headers[name]]),
      );
      const stamp = request.headers['x-amz-date'] ?? '';
      const expected = signRequest({
        method: request.method,
        url,
        headers,
        body,
        ...credentials,
        region: 'auto',
        now: new Date(
          stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'),
        ),
      });
      const answer = (status, content = '', extra = {}) => {
        response.writeHead(status, extra);
        response.end(content);
      };
      if (request.headers.authorization !== expected.authorization) return answer(403);
      const key = decodeURIComponent(url.pathname).replace(/^\/downloads\//, '');
      const existing = objects.get(key);
      if (request.method === 'GET') {
        return existing ? answer(200, existing.body, { etag: existing.etag }) : answer(404);
      }
      if (request.method === 'DELETE') {
        objects.delete(key);
        writes.push(`DELETE ${key}`);
        return answer(204);
      }
      const forced = hooks.beforePut(key, objects);
      if (forced) return answer(forced);
      const now = objects.get(key);
      if (request.headers['if-none-match'] === '*' && now) return answer(412);
      if (request.headers['if-match'] && request.headers['if-match'] !== now?.etag) {
        return answer(412);
      }
      objects.set(key, { body, etag: `"${digest(body)}"`, headers: request.headers });
      writes.push(`PUT ${key}`);
      return answer(200);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const store = createObjectStore({
    endpoint: `http://127.0.0.1:${server.address().port}`,
    bucket: 'downloads',
    ...credentials,
  });
  const publish = (version, release = cliRelease(version)) =>
    publishRelease({
      tag: `v-cli-${version}`,
      release,
      products,
      installerSource,
      store,
      log: () => {},
    });
  const offered = () =>
    parseIndex(objects.get(indexKey(cli)).body.toString('utf8'), cli).map((entry) => entry.tag);
  return { objects, writes, hooks, store, publish, offered };
}

test('requests carry the signature AWS documents for its own example', () => {
  const headers = signRequest({
    method: 'GET',
    url: 'https://examplebucket.s3.amazonaws.com/test.txt',
    headers: { Range: 'bytes=0-9' },
    accessKeyId: ['AKIAIOSFODNN7', 'EXAMPLE'].join(''),
    secretAccessKey: ['wJalrXUtnFEMI/K7MDENG', 'bPxRfiCYEXAMPLEKEY'].join('/'),
    region: 'us-east-1',
    now: new Date('2013-05-24T00:00:00Z'),
  });
  assert.match(
    headers.authorization,
    /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/,
  );
});

test('a release is offered only after every file is stored', async (t) => {
  const server = await objectServer(t);
  await server.publish('1.0.0');
  assert.equal(server.writes.at(-1), `PUT ${indexKey(cli)}`);
  assert.equal(server.writes.length, 5);
  assert.deepEqual(server.offered(), ['v-cli-1.0.0']);
  const archive = server.objects.get('v-cli-1.0.0/agiworkforce-linux-x64.tar.gz');
  assert.match(archive.headers['cache-control'], /immutable/);
  assert.doesNotMatch(server.objects.get(indexKey(cli)).headers['cache-control'], /immutable/);
});

test('a stopped upload is never offered, and running it again finishes it', async (t) => {
  const server = await objectServer(t);
  await server.publish('1.0.0');
  server.hooks.beforePut = (key) => (key.endsWith('SHA256SUMS.sig') ? 500 : undefined);
  await assert.rejects(server.publish('1.1.0'), /answered 500/);
  assert.deepEqual(server.offered(), ['v-cli-1.0.0']);
  server.hooks.beforePut = () => undefined;
  await server.publish('1.1.0');
  assert.deepEqual(server.offered(), ['v-cli-1.1.0', 'v-cli-1.0.0']);
});

test('a released file is never replaced', async (t) => {
  const server = await objectServer(t);
  const release = cliRelease('1.0.0');
  await server.publish('1.0.0', release);
  const before = new Map(server.objects);
  const other = cliRelease('1.0.0-other');
  await assert.rejects(server.publish('1.0.0', other), /never replaced/);
  assert.deepEqual([...server.objects], [...before]);
  await server.publish('1.0.0', release);
  assert.deepEqual(server.offered(), ['v-cli-1.0.0']);
});

test('nothing is uploaded unless the signature and every checksum hold', async (t) => {
  const server = await objectServer(t);
  const cases = [
    [(files) => files.delete('SHA256SUMS.sig'), /lacks its signed checksum files/],
    [(files) => files.delete('SHA256SUMS.sigstore.json'), /lacks its signed checksum files/],
    [(files) => files.set('SHA256SUMS.sig', Buffer.from('no')), /verifies against no key/],
    [
      (files) => files.set('agiworkforce-linux-x64.tar.gz', Buffer.from('changed')),
      /does not match SHA256SUMS/,
    ],
    [(files) => files.set('extra.zip', Buffer.from('x')), /not covered by the signed SHA256SUMS/],
    [(files) => files.delete('agiworkforce-linux-x64.tar.gz'), /which the release lacks/],
  ];
  for (const [mutate, expected] of cases) {
    await assert.rejects(server.publish('1.0.0', cliRelease('1.0.0', mutate)), expected);
  }
  assert.deepEqual(server.writes, []);
});

test('two releases at once both end up in the index', async (t) => {
  const server = await objectServer(t);
  await server.publish('1.0.0');
  let raced = false;
  server.hooks.beforePut = (key, objects) => {
    if (key !== indexKey(cli) || raced) return undefined;
    raced = true;
    const releases = parseIndex(objects.get(key).body.toString('utf8'), cli);
    const text = renderIndex([{ ...releases[0], tag: 'v-cli-1.2.0' }, ...releases], cli);
    objects.set(key, { body: Buffer.from(text), etag: '"other"', headers: {} });
    return undefined;
  };
  await server.publish('1.1.0');
  assert.deepEqual(server.offered(), ['v-cli-1.2.0', 'v-cli-1.1.0', 'v-cli-1.0.0']);
});

test('old versions leave after the index, and 0.0.1 always stays', async (t) => {
  const server = await objectServer(t);
  await server.publish('0.0.1');
  for (let patch = 0; patch <= cli.keep; patch += 1) await server.publish(`1.0.${patch}`);
  const tags = server.offered();
  assert.equal(tags.length, cli.keep + 1);
  assert.equal(tags.at(-1), 'v-cli-0.0.1');
  assert.ok(!tags.includes('v-cli-1.0.0'));
  assert.ok(![...server.objects.keys()].some((key) => key.startsWith('v-cli-1.0.0/')));
  assert.ok(server.objects.has('v-cli-0.0.1/SHA256SUMS'));
  const firstDelete = server.writes.findIndex((entry) => entry.startsWith('DELETE'));
  assert.equal(server.writes[firstDelete - 1], `PUT ${indexKey(cli)}`);
});

test('the store stays inside its byte limit', () => {
  const entry = (tag, size) => ({
    tag,
    prerelease: false,
    publishedAt: '2026-12-24T00:00:00.000Z',
    assets: [{ name: 'a', size, sha256: 'a'.repeat(64) }],
  });
  const product = { ...cli, maxBytes: 100, alwaysKeep: ['v-cli-0.0.1'] };
  const plan = planRetention(
    [entry('v-cli-1.1.0', 40), entry('v-cli-1.0.0', 40), entry('v-cli-0.0.1', 10)],
    entry('v-cli-1.2.0', 40),
    product,
  );
  assert.deepEqual(
    plan.kept.map((release) => release.tag),
    ['v-cli-1.2.0', 'v-cli-1.1.0', 'v-cli-0.0.1'],
  );
  assert.throws(() => planRetention([], entry('v-cli-2.0.0', 101), product), /does not fit/);
  assert.ok(products.reduce((total, item) => total + item.maxBytes, 0) < 10_000_000_000);
});

test('versions sort the way releases are numbered', () => {
  const sorted = ['1.0.0', '1.0.0-beta.2', '1.0.0-beta.10', '0.9.0', '1.0.10', '1.0.2'].sort(
    compareVersions,
  );
  assert.deepEqual(sorted, ['0.9.0', '1.0.0-beta.2', '1.0.0-beta.10', '1.0.0', '1.0.2', '1.0.10']);
});

test('a damaged or foreign index is refused', () => {
  const release = {
    tag: 'v-cli-1.0.0',
    prerelease: false,
    publishedAt: '2026-12-24T00:00:00.000Z',
    assets: [{ name: 'a', size: 1, sha256: 'a'.repeat(64) }],
  };
  const text = renderIndex([release], cli);
  assert.deepEqual(parseIndex(text, cli), [release]);
  assert.throws(() => parseIndex(text.replace('1.0.0', '1.0.1'), cli), /own checksum/);
  assert.throws(() => parseIndex(text.slice(0, -20), cli));
  assert.throws(
    () =>
      parseIndex(
        text,
        products.find((product) => product !== cli),
      ),
    /is not a version/,
  );
  assert.throws(() => renderIndex([{ ...release, assets: [] }], cli), /lists no files/);
  assert.throws(
    () => renderIndex([{ ...release, assets: [{ ...release.assets[0], name: '../x' }] }], cli),
    /bad file/,
  );
});

test('only a published GitHub release whose bytes match is read', async () => {
  const bytes = Buffer.from('file');
  const read = (release) =>
    readGitHubRelease('v-cli-1.0.0', {
      repository: 'fixture/repository',
      fetchImpl: async (url) =>
        String(url).includes('/assets/')
          ? new Response(bytes)
          : new Response(
              JSON.stringify({
                tag_name: 'v-cli-1.0.0',
                draft: false,
                prerelease: false,
                published_at: '2026-12-24T00:00:00Z',
                assets: [{ id: 1, name: 'a', size: 4, digest: `sha256:${digest(bytes)}` }],
                ...release,
              }),
            ),
    });
  assert.equal((await read({})).files.get('a').toString(), 'file');
  await assert.rejects(read({ draft: true }), /not a published release/);
  await assert.rejects(
    read({ assets: [{ id: 1, name: 'a', size: 4, digest: `sha256:${'0'.repeat(64)}` }] }),
    /not the file GitHub lists/,
  );
});

test('the public address serves what the installer accepts', async (t) => {
  const server = await objectServer(t);
  await server.publish('1.0.0');
  const fetchImpl = async (url) => {
    const key = decodeURIComponent(new URL(url).pathname.slice(1));
    const object = server.objects.get(key);
    return new Response(object?.body, { status: object ? 200 : 404 });
  };
  const check = () =>
    verifyPublic({
      baseUrl: 'https://downloads.example.com',
      tag: 'v-cli-1.0.0',
      products,
      installerSource,
      fetchImpl,
      log: () => {},
    });
  await check();
  server.objects.get('v-cli-1.0.0/agiworkforce-linux-x64.tar.gz').body = Buffer.from('changed');
  await assert.rejects(check(), /differs from the index/);
});

test('one address feeds the website, the installer and the formula', () => {
  assert.deepEqual(downloadsBaseErrors(), []);
  const next = 'https://downloads.example.com';
  for (const file of [INSTALLER_PATH, FORMULA_PATH]) {
    const source = readFileSync(path.join(REPO_ROOT, file), 'utf8');
    const changed = withBaseUrl(source, next, file);
    assert.ok(changed.includes(next));
    assert.ok(!changed.includes('github.com/agiworkforce/agiworkforce/releases/download'));
    assert.throws(() => withBaseUrl('nothing here', next, file), /does not name/);
  }
  for (const bad of [
    'http://a.com',
    'https://a.com/?x=1',
    'https://u:p@a.com',
    'https://a.com/$(id)',
  ]) {
    assert.throws(() => normalizeBaseUrl(bad), undefined, bad);
  }
  assert.throws(() => productForTag('v-cli-latest', products), /not a release tag/);
});

test('a build made on a Mac is published with the same checks', async (t) => {
  const desktop = products.find((product) => product.tagPrefix === 'v-cloud-desktop-');
  const folder = mkdtempSync(path.join(tmpdir(), 'desktop-release-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const write = (name, content) => writeFileSync(path.join(folder, name), content);
  const names = ['AGI-1.2.0-arm64.dmg', 'AGI-1.2.0-arm64.zip'];
  for (const name of names) write(name, name);
  const manifest = (list) => list.map((name) => `${digest(name)}  ${name}\n`).join('');
  write('SHA256SUMS', manifest(names));
  write('builder-debug.yml', 'left out');

  const release = readLocalRelease(folder, 'v-cloud-desktop-1.2.0-beta.1', desktop);
  assert.deepEqual([...release.files.keys()], ['SHA256SUMS', ...names]);
  assert.equal(release.prerelease, true);

  const { store, objects } = await objectServer(t);
  const publish = (from) =>
    publishRelease({
      tag: 'v-cloud-desktop-1.2.0',
      release: from,
      products,
      installerSource,
      store,
      log: () => {},
    });
  await publish(readLocalRelease(folder, 'v-cloud-desktop-1.2.0', desktop));
  const offered = parseIndex(objects.get(indexKey(desktop)).body.toString(), desktop);
  assert.deepEqual(
    offered[0].assets.map((asset) => asset.name).sort(),
    ['SHA256SUMS', ...names].sort(),
  );

  write(names[0], 'changed after it was signed');
  await assert.rejects(
    () => publish(readLocalRelease(folder, 'v-cloud-desktop-1.2.0', desktop)),
    /does not match SHA256SUMS/,
  );
  write('SHA256SUMS', manifest([names[1]]));
  assert.throws(
    () => readLocalRelease(folder, 'v-cloud-desktop-1.2.0', desktop),
    /not in SHA256SUMS/,
  );
  write('SHA256SUMS', `${digest('x')}  ../x.dmg\n`);
  assert.throws(
    () => readLocalRelease(folder, 'v-cloud-desktop-1.2.0', desktop),
    /outside the folder/,
  );
});
