import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { declaredProtocolVersion } from './verify-cli-protocol-handshake.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = path.join(REPO, 'scripts/release/verify-cli-protocol-handshake.mjs');
const EXPECTED = declaredProtocolVersion(
  readFileSync(path.join(REPO, 'crates/agiworkforce-protocol/src/developer_session.rs'), 'utf8'),
);

// Stands in for the packaged CLI: `init` succeeds and `app-server` answers one request.
function verify(t, served, given = './agi') {
  const folder = mkdtempSync(path.join(tmpdir(), 'agi-handshake-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const reply = JSON.stringify({ id: 1, result: { protocolVersion: served } });
  const program = path.join(folder, 'agi');
  writeFileSync(program, `#!/bin/sh\n[ "$1" = init ] || { read -r line; echo '${reply}'; }\n`);
  chmodSync(program, 0o755);
  return execFileSync(process.execPath, [SCRIPT, given], {
    cwd: folder,
    encoding: 'utf8',
    stdio: 'pipe',
  });
}

test('a program named by a path relative to the caller is started', (t) => {
  assert.match(verify(t, EXPECTED), new RegExp(`protocol ${EXPECTED}`));
});

test('a program of another protocol, and one that is not there, are refused', (t) => {
  assert.throws(() => verify(t, EXPECTED + 1), /the release declares/);
  assert.throws(() => verify(t, EXPECTED, './absent'), /ENOENT/);
});
