import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pinnedReleaseKeys } from './rollout/pinned-release-keys.mjs';

export const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const BASE_PATH = 'apps/web/lib/releases/downloads.json';
export const CONFIG_PATH = 'scripts/config/release-downloads.json';
export const INSTALLER_PATH = 'apps/web/public/install.sh';
export const FORMULA_PATH = 'scripts/homebrew/agiworkforce.rb';
export const INDEX_SCHEMA_VERSION = 1;

const INSTALLER_BASE = /^DOWNLOADS_BASE_URL="([^"]*)"$/gm;
const FORMULA_BASE = /url "(\S+)\/v-cli-#\{version\}\//g;
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const ASSET_NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]*$/;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (root, file) => readFileSync(path.join(root, file), 'utf8');

export function normalizeBaseUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('The downloads address must be a plain https address');
  }
  const normalized = `${url.origin}${url.pathname}`.replace(/\/+$/, '');
  if (!/^[A-Za-z0-9:/._-]+$/.test(normalized)) {
    throw new Error('The downloads address has characters a shell script cannot carry safely');
  }
  return normalized;
}

export function downloadsBaseUrl(root = REPO_ROOT) {
  return normalizeBaseUrl(JSON.parse(read(root, BASE_PATH)).baseUrl);
}

export const isGitHubBase = (baseUrl) => new URL(baseUrl).hostname === 'github.com';

/** The files that must carry the address themselves, because they are read outside this repository. */
export function withBaseUrl(source, baseUrl, file) {
  const pattern = file === INSTALLER_PATH ? INSTALLER_BASE : FORMULA_BASE;
  const found = source.match(pattern)?.length ?? 0;
  if (found !== (file === INSTALLER_PATH ? 1 : 4)) {
    throw new Error(`${file} does not name the downloads address where it should`);
  }
  return file === INSTALLER_PATH
    ? source.replace(pattern, `DOWNLOADS_BASE_URL="${baseUrl}"`)
    : source.replace(pattern, `url "${baseUrl}/v-cli-#{version}/`);
}

export function downloadsBaseErrors(root = REPO_ROOT) {
  const errors = [];
  let baseUrl;
  try {
    baseUrl = downloadsBaseUrl(root);
  } catch (error) {
    return [`${BASE_PATH}: ${error.message}`];
  }
  for (const file of [INSTALLER_PATH, FORMULA_PATH]) {
    try {
      const source = read(root, file);
      if (withBaseUrl(source, baseUrl, file) !== source) {
        errors.push(
          `${file} downloads from another address than ${BASE_PATH}. Run ` +
            `node scripts/release/downloads-base.mjs set ${baseUrl}`,
        );
      }
    } catch (error) {
      errors.push(error.message);
    }
  }
  return errors;
}

export function loadProducts(root = REPO_ROOT) {
  return JSON.parse(read(root, CONFIG_PATH)).products;
}

export function productForTag(tag, products) {
  const product = products.find(
    (entry) => tag.startsWith(entry.tagPrefix) && VERSION.test(tag.slice(entry.tagPrefix.length)),
  );
  if (!product) throw new Error(`${tag} is not a release tag of a downloadable product`);
  return product;
}

export const indexKey = (product) => `index/${product.tagPrefix.replace(/-$/, '')}.json`;

function comparePrerelease(left, right) {
  const a = left.split('.');
  const b = right.split('.');
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    if (a[index] === undefined) return -1;
    if (b[index] === undefined) return 1;
    if (a[index] === b[index]) continue;
    const numbers = [a[index], b[index]].map((part) => (/^\d+$/.test(part) ? Number(part) : null));
    if (numbers[0] !== null && numbers[1] !== null) return numbers[0] - numbers[1];
    if (numbers[0] !== null) return -1;
    if (numbers[1] !== null) return 1;
    return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

export function compareVersions(left, right) {
  const a = VERSION.exec(left);
  const b = VERSION.exec(right);
  for (const part of [1, 2, 3]) {
    if (a[part] !== b[part]) return Number(a[part]) - Number(b[part]);
  }
  if (a[4] === b[4]) return 0;
  if (a[4] === undefined) return 1;
  if (b[4] === undefined) return -1;
  return comparePrerelease(a[4], b[4]);
}

function releaseErrors(release, product) {
  if (!release || typeof release !== 'object') return ['a release entry is not an object'];
  const errors = [];
  if (typeof release.tag !== 'string' || !release.tag.startsWith(product.tagPrefix)) {
    return [`the entry ${JSON.stringify(release.tag)} is not a ${product.tagPrefix} release`];
  }
  if (!VERSION.test(release.tag.slice(product.tagPrefix.length))) errors.push('its version is bad');
  if (typeof release.prerelease !== 'boolean') errors.push('it does not say if it is a prerelease');
  if (release.withdrawn !== undefined && !(release.withdrawn === true && release.prerelease)) {
    errors.push('it is withdrawn and still offered');
  }
  if (Number.isNaN(Date.parse(release.publishedAt))) errors.push('its date is bad');
  if (!Array.isArray(release.assets) || !release.assets.length) errors.push('it lists no files');
  for (const asset of release.assets ?? []) {
    if (
      !ASSET_NAME.test(asset?.name ?? '') ||
      !Number.isSafeInteger(asset.size) ||
      asset.size < 1 ||
      !/^[0-9a-f]{64}$/.test(asset.sha256 ?? '')
    ) {
      errors.push(`it lists a bad file ${JSON.stringify(asset?.name)}`);
    }
  }
  return errors.map((error) => `${release.tag}: ${error}`);
}

export function parseIndex(text, product) {
  const index = JSON.parse(text);
  if (index?.schemaVersion !== INDEX_SCHEMA_VERSION || index.tagPrefix !== product.tagPrefix) {
    throw new Error(
      `The index is not a version ${INDEX_SCHEMA_VERSION} ${product.tagPrefix} index`,
    );
  }
  if (!Array.isArray(index.releases)) throw new Error('The index lists no releases');
  if (index.sha256 !== sha256(JSON.stringify(index.releases))) {
    throw new Error('The index does not match its own checksum');
  }
  const errors = index.releases.flatMap((release) => releaseErrors(release, product));
  if (errors.length) throw new Error(`The index is not usable: ${errors.join('; ')}`);
  return index.releases;
}

export function renderIndex(releases, product) {
  const errors = releases.flatMap((release) => releaseErrors(release, product));
  if (errors.length) throw new Error(`The index would not be usable: ${errors.join('; ')}`);
  return `${JSON.stringify({
    schemaVersion: INDEX_SCHEMA_VERSION,
    tagPrefix: product.tagPrefix,
    releases,
    sha256: sha256(JSON.stringify(releases)),
  })}\n`;
}

const totalBytes = (releases) =>
  releases.flatMap((release) => release.assets).reduce((total, asset) => total + asset.size, 0);

/** The releases to list after adding one, and the ones that leave the store. */
export function planRetention(current, added, product) {
  const version = (release) => release.tag.slice(product.tagPrefix.length);
  const all = [added, ...current.filter((release) => release.tag !== added.tag)].sort((a, b) =>
    compareVersions(version(b), version(a)),
  );
  const pinned = (release) => release === added || product.alwaysKeep.includes(release.tag);
  let kept = all.filter((release, index) => index < product.keep || pinned(release));
  while (totalBytes(kept) > product.maxBytes) {
    const oldest = kept.findLast((release) => !pinned(release));
    if (!oldest) {
      throw new Error(
        `${added.tag} does not fit: ${product.tagPrefix} may use ${product.maxBytes} bytes`,
      );
    }
    kept = kept.filter((release) => release !== oldest);
  }
  return { kept, dropped: all.filter((release) => !kept.includes(release)) };
}

/** `files` is a Map of name to bytes. Throws unless every file is what the release says it is. */
export function verifyReleaseFiles(files, product, installerSource) {
  const manifest = files.get('SHA256SUMS');
  const signed = product.checksums === 'signed';
  if (signed) {
    const signature = files.get('SHA256SUMS.sig');
    if (!manifest || !signature || !files.has('SHA256SUMS.sigstore.json')) {
      throw new Error('The release lacks its signed checksum files');
    }
    const keys = pinnedReleaseKeys(installerSource);
    if (!keys.some((key) => verify('sha256', manifest, createPublicKey(key), signature))) {
      throw new Error('SHA256SUMS.sig verifies against no key pinned in install.sh');
    }
  }
  if (!manifest) {
    if (product.checksums === 'updater-signature') return;
    throw new Error('The release lacks SHA256SUMS');
  }
  const listed = new Map(
    manifest
      .toString('utf8')
      .split('\n')
      .map((line) => /^([0-9a-f]{64}) [ *](\S.*)$/.exec(line.trim()))
      .filter(Boolean)
      .map(([, digest, name]) => [name.replace(/^\.\//, ''), digest]),
  );
  if (!listed.size) throw new Error('SHA256SUMS lists no file');
  for (const [name, digest] of listed) {
    if (!files.has(name)) throw new Error(`SHA256SUMS lists ${name}, which the release lacks`);
    if (sha256(files.get(name)) !== digest) throw new Error(`${name} does not match SHA256SUMS`);
  }
  if (signed) {
    for (const name of files.keys()) {
      if (!listed.has(name) && !name.startsWith('SHA256SUMS')) {
        throw new Error(`${name} is not covered by the signed SHA256SUMS`);
      }
    }
  }
}
