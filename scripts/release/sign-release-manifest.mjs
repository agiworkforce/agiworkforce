#!/usr/bin/env node

// Signs a CLI release's SHA256SUMS with the key that install.sh and `agi update` trust. The private
// key comes on standard input, as PEM or as base64 of it, and is refused unless its public half is
// pinned in install.sh: nobody could install what another key signed.

import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { pinnedReleaseKeys } from '../lib/rollout/pinned-release-keys.mjs';
import { INSTALLER_PATH, REPO_ROOT } from '../lib/release-downloads.mjs';

const publicPem = (key) => createPublicKey(key).export({ type: 'spki', format: 'pem' });

export function pinnedSigningKey(text, installerSource) {
  const pem = text.includes('-----BEGIN') ? text : Buffer.from(text, 'base64').toString('utf8');
  let key;
  try {
    key = createPrivateKey(pem);
  } catch {
    throw new Error('The signing key is not a PEM private key');
  }
  if (!pinnedReleaseKeys(installerSource).some((pinned) => publicPem(pinned) === publicPem(key))) {
    throw new Error(`The signing key is not one that ${INSTALLER_PATH} pins`);
  }
  return key;
}

export function signManifest(manifest, key) {
  const signature = sign('sha256', manifest, key);
  if (!verify('sha256', manifest, createPublicKey(key), signature)) {
    throw new Error('The new signature does not verify');
  }
  return signature;
}

function main([target]) {
  if (!target) {
    throw new Error(
      'usage: sign-release-manifest.mjs --check | <SHA256SUMS>, with the key on stdin',
    );
  }
  const installerSource = readFileSync(path.join(REPO_ROOT, INSTALLER_PATH), 'utf8');
  const key = pinnedSigningKey(readFileSync(0, 'utf8'), installerSource);
  if (target === '--check') return;
  writeFileSync(`${target}.sig`, signManifest(readFileSync(target), key));
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  }
}
