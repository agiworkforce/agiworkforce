#!/usr/bin/env node

// Puts one release on the public download store: with --from the verified files a Mac signed, or else
// a release published on GitHub. The files go first and are read back, the index that offers them
// goes last, so a stopped upload is never offered. --withdraw stops offering a version.

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { createObjectStore } from '../lib/object-store.mjs';
import {
  INSTALLER_PATH,
  REPO_ROOT,
  downloadsBaseUrl,
  indexKey,
  isGitHubBase,
  loadProducts,
  normalizeBaseUrl,
  parseIndex,
  planRetention,
  productForTag,
  renderIndex,
  sha256,
  verifyReleaseFiles,
} from '../lib/release-downloads.mjs';

const RELEASED_FILE = { cacheControl: 'public, max-age=31536000, immutable' };
const INDEX_FILE = { contentType: 'application/json', cacheControl: 'public, max-age=60' };
const INDEX_ATTEMPTS = 5;

const contentTypeOf = (name) =>
  name.startsWith('SHA256SUMS') && !name.endsWith('.sig')
    ? 'text/plain; charset=utf-8'
    : 'application/octet-stream';

export async function readGitHubRelease(tag, { repository, token, fetchImpl = globalThis.fetch }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? ''))
    throw new Error('GITHUB_REPOSITORY is required');
  const headers = {
    'user-agent': 'agi-release-downloads',
    'x-github-api-version': '2022-11-28',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  const api = `https://api.github.com/repos/${repository}/releases`;
  const answer = await fetchImpl(`${api}/tags/${encodeURIComponent(tag)}`, {
    headers: { ...headers, accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for release ${tag}`);
  const release = await answer.json();
  if (release.tag_name !== tag || release.draft !== false || !release.published_at) {
    throw new Error(`${tag} is not a published release`);
  }
  const files = new Map();
  for (const asset of release.assets) {
    const response = await fetchImpl(`${api}/assets/${asset.id}`, {
      headers: { ...headers, accept: 'application/octet-stream' },
      signal: AbortSignal.timeout(600_000),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${asset.name}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (
      bytes.length !== asset.size ||
      (asset.digest && asset.digest !== `sha256:${sha256(bytes)}`)
    ) {
      throw new Error(`${asset.name} is not the file GitHub lists`);
    }
    files.set(asset.name, bytes);
  }
  return { prerelease: release.prerelease === true, publishedAt: release.published_at, files };
}

/** The files of a build on this machine: SHA256SUMS and exactly what it lists. */
export function readLocalRelease(folder, tag, product, now = new Date()) {
  const manifest = readFileSync(path.join(folder, 'SHA256SUMS'));
  const listed = [
    ...manifest.toString('utf8').matchAll(/^[0-9a-f]{64} [ *](?:\.\/)?(\S.*)$/gm),
  ].map((match) => match[1]);
  for (const name of listed) {
    if (path.basename(name) !== name)
      throw new Error(`SHA256SUMS lists ${name}, outside the folder`);
  }
  const installers = readdirSync(folder).filter((name) => /\.(?:dmg|zip|tar\.gz)$/.test(name));
  const forgotten = installers.filter((name) => !listed.includes(name));
  if (forgotten.length) throw new Error(`${forgotten.join(', ')} is not in SHA256SUMS`);
  const signatures = readdirSync(folder).filter((name) => name.startsWith('SHA256SUMS.'));
  return {
    prerelease: tag.slice(product.tagPrefix.length).split('+')[0].includes('-'),
    publishedAt: now.toISOString(),
    files: new Map([
      ['SHA256SUMS', manifest],
      ...[...listed, ...signatures].map((name) => [name, readFileSync(path.join(folder, name))]),
    ]),
  };
}

async function uploadFiles(store, tag, files, log) {
  for (const [name, bytes] of files) {
    const key = `${tag}/${name}`;
    const created = await store.put(key, bytes, {
      ...RELEASED_FILE,
      contentType: contentTypeOf(name),
      condition: { 'if-none-match': '*' },
    });
    const stored = await store.get(key);
    if (!stored || sha256(stored.body) !== sha256(bytes)) {
      throw new Error(
        created
          ? `${key} reads back different from what was sent`
          : `${key} is already published with other content; a released file is never replaced`,
      );
    }
    log(`${created ? 'uploaded' : 'already there'}  ${sha256(bytes)}  ${key}`);
  }
}

/** `plan` gets the releases listed now and returns `kept`, the ones to list instead. */
async function changeIndex(store, product, plan) {
  const key = indexKey(product);
  for (let attempt = 0; attempt < INDEX_ATTEMPTS; attempt += 1) {
    const current = await store.get(key);
    const planned = plan(current ? parseIndex(current.body.toString('utf8'), product) : []);
    const written = await store.put(key, Buffer.from(renderIndex(planned.kept, product)), {
      ...INDEX_FILE,
      condition: current ? { 'if-match': current.etag } : { 'if-none-match': '*' },
    });
    if (written) return planned;
  }
  throw new Error('Another release kept changing the index; run this again');
}

export async function publishRelease({ tag, release, products, installerSource, store, log }) {
  const product = productForTag(tag, products);
  if (!release.files.size) throw new Error(`${tag} has no files`);
  verifyReleaseFiles(release.files, product, installerSource);
  const entry = {
    tag,
    prerelease: release.prerelease,
    publishedAt: new Date(release.publishedAt).toISOString(),
    assets: [...release.files].map(([name, bytes]) => ({
      name,
      size: bytes.length,
      sha256: sha256(bytes),
    })),
  };
  renderIndex([entry], product);
  planRetention([], entry, product);
  await uploadFiles(store, tag, release.files, log);
  const { kept, dropped } = await changeIndex(store, product, (listed) => {
    if (listed.some((item) => item.tag === tag && item.withdrawn)) {
      throw new Error(`${tag} was withdrawn, so it is not offered again; release a new version`);
    }
    return planRetention(listed, entry, product);
  });
  log(`offered: ${kept.map((item) => item.tag).join(', ')}`);
  for (const old of dropped) {
    for (const asset of old.assets) await store.delete(`${old.tag}/${asset.name}`);
    log(`removed: ${old.tag}`);
  }
}

/**
 * Lists a version as a prerelease, which no update and no plain install picks, for good. Its files
 * stay, so whoever asks for exactly that version still gets it.
 */
export async function withdrawRelease({ tag, products, store, log }) {
  const product = productForTag(tag, products);
  const { kept } = await changeIndex(store, product, (listed) => {
    if (!listed.some((release) => release.tag === tag)) throw new Error(`${tag} is not offered`);
    return {
      kept: listed.map((release) =>
        release.tag === tag ? { ...release, prerelease: true, withdrawn: true } : release,
      ),
    };
  });
  const newest = kept.find((release) => !release.prerelease);
  log(`withdrawn: ${tag}; offered now: ${newest?.tag ?? 'nothing'}`);
}

/** Writes and removes one file, because a key that may only read answers every other question. */
export async function tryStore(store) {
  await store.put('try-store', Buffer.from('ok'), {
    contentType: 'text/plain; charset=utf-8',
    cacheControl: 'no-store',
  });
  await store.delete('try-store');
}

/** Downloads a release the way a stranger would, and checks it the way the installer does. */
export async function verifyPublic({ baseUrl, tag, products, installerSource, fetchImpl, log }) {
  const product = productForTag(tag, products);
  const fetchBytes = async (key) => {
    const response = await (fetchImpl ?? globalThis.fetch)(`${baseUrl}/${key}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(600_000),
    });
    if (!response.ok) throw new Error(`${baseUrl}/${key} answered ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const releases = parseIndex((await fetchBytes(indexKey(product))).toString('utf8'), product);
  const entry = releases.find((release) => release.tag === tag);
  if (!entry) throw new Error(`The public index does not offer ${tag}`);
  const files = new Map();
  for (const asset of entry.assets) {
    const bytes = await fetchBytes(`${tag}/${encodeURIComponent(asset.name)}`);
    if (sha256(bytes) !== asset.sha256) throw new Error(`${asset.name} differs from the index`);
    files.set(asset.name, bytes);
    log(`public  ${asset.sha256}  ${asset.name}`);
  }
  verifyReleaseFiles(files, product, installerSource);
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const environment = process.env;
  const openStore = () =>
    createObjectStore({
      endpoint: environment.AGI_DOWNLOADS_ENDPOINT,
      bucket: environment.AGI_DOWNLOADS_BUCKET,
      accessKeyId: environment.AGI_DOWNLOADS_ACCESS_KEY_ID,
      secretAccessKey: environment.AGI_DOWNLOADS_SECRET_ACCESS_KEY,
    });
  const products = loadProducts();
  if (args.includes('--try-store')) {
    await tryStore(openStore());
    return;
  }
  const withdrawn = option('--withdraw');
  if (withdrawn) {
    await withdrawRelease({ tag: withdrawn, products, store: openStore(), log: console.log });
    return;
  }
  const tag = option('--tag');
  if (!tag)
    throw new Error(
      'usage: publish-downloads.mjs --tag <release tag> [--from <folder> | --verify <address>]\n' +
        '       publish-downloads.mjs --withdraw <release tag>\n' +
        '       publish-downloads.mjs --try-store',
    );
  const installerSource = readFileSync(path.join(REPO_ROOT, INSTALLER_PATH), 'utf8');
  const log = (line) => console.log(line);
  const verify = option('--verify');
  if (verify) {
    await verifyPublic({ baseUrl: normalizeBaseUrl(verify), tag, products, installerSource, log });
    console.log(`${tag} downloads and verifies from ${verify}`);
    return;
  }
  const folder = option('--from');
  if (!environment.AGI_DOWNLOADS_BUCKET) {
    if (folder) throw new Error('AGI_DOWNLOADS_BUCKET is not set, so there is nowhere to publish');
    if (!isGitHubBase(downloadsBaseUrl())) {
      throw new Error('Downloads no longer come from GitHub, and AGI_DOWNLOADS_BUCKET is not set');
    }
    console.log('::notice::No download store is configured, so this release stays on GitHub only.');
    return;
  }
  await publishRelease({
    tag,
    products,
    installerSource,
    log,
    release: folder
      ? readLocalRelease(folder, tag, productForTag(tag, products))
      : await readGitHubRelease(tag, {
          repository: environment.GITHUB_REPOSITORY,
          token: environment.GITHUB_TOKEN,
        }),
    store: openStore(),
  });
  if (!isGitHubBase(downloadsBaseUrl())) {
    await verifyPublic({ baseUrl: downloadsBaseUrl(), tag, products, installerSource, log });
  }
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
