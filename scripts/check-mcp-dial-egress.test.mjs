import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { dialSites, dialViolations } from './check-mcp-dial-egress.mjs';

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-mcp-dial-egress.mjs',
);

const GOOD = `import { connectMcpServer } from '@agiworkforce/mcp';
import { MCP_EGRESS_POLICY } from '@/lib/mcp-egress-policy';

export async function dial(url: string) {
  return connectMcpServer({
    egressPolicy: MCP_EGRESS_POLICY,
    serverName: 'one',
    config: { url, transport: 'streamable-http' },
  });
}
`;

const MISSING_POLICY = GOOD.replace('    egressPolicy: MCP_EGRESS_POLICY,\n', '');
const PRIVATE_NETWORK = GOOD.replace(
  'egressPolicy: MCP_EGRESS_POLICY,',
  'egressPolicy: { ...MCP_EGRESS_POLICY, allowPrivateNetwork: true },',
);

function runOn(source) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-dial-egress-'));
  const dir = path.join(root, 'apps/web/lib');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'dialer.ts'), source);
  try {
    execFileSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
    return { ok: true, output: '' };
  } catch (error) {
    return { ok: false, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('a dial that names the managed egress policy passes', () => {
  assert.equal(runOn(GOOD).ok, true);
});

test('a dial with no egress policy fails', () => {
  const result = runOn(MISSING_POLICY);
  assert.equal(result.ok, false);
  assert.match(result.output, /does not go out through MCP_EGRESS_POLICY/u);
});

test('a hosted dial that opts into the private network fails', () => {
  const result = runOn(PRIVATE_NETWORK);
  assert.equal(result.ok, false);
  assert.match(result.output, /asks for the private network/u);
});

test('a tree with no dial site at all fails rather than reporting clean', () => {
  const result = runOn('export const nothing = 1;\n');
  assert.equal(result.ok, false);
  assert.match(result.output, /the walk is measuring nothing/u);
});

test('the catalog builder takes its policy by position, and a nested call does not move it', () => {
  assert.deepEqual(
    dialViolations(
      'x.ts',
      'await buildMcpToolCatalog(makeConfigs(a, b), MCP_EGRESS_POLICY, opts);',
    ),
    [],
  );
  assert.deepEqual(
    dialViolations('x.ts', 'await buildMcpToolCatalog(makeConfigs(a, MCP_EGRESS_POLICY), opts);'),
    ['x.ts:1 buildMcpToolCatalog() does not go out through MCP_EGRESS_POLICY'],
  );
});

test('a test file shape is still reported when handed directly to the checker', () => {
  assert.deepEqual(dialViolations('x.ts', 'connectMcpServer({ serverName: "a" })'), [
    'x.ts:1 connectMcpServer() does not go out through MCP_EGRESS_POLICY',
  ]);
});

test('a policy named only in a comment or as data is not a policy (AUDIT-DESKTOP-EGRESS-TEXT-POLICY-01)', () => {
  for (const source of [
    MISSING_POLICY.replace("serverName: 'one',", "serverName: 'one', // MCP_EGRESS_POLICY"),
    MISSING_POLICY.replace("serverName: 'one',", "serverName: 'MCP_EGRESS_POLICY',"),
  ]) {
    const result = runOn(source);
    assert.equal(result.ok, false, source);
    assert.match(result.output, /does not go out through MCP_EGRESS_POLICY/u);
  }
});

test('a computed key beside the managed policy counts as asking for the private network', () => {
  const result = runOn(
    GOOD.replace(
      'egressPolicy: MCP_EGRESS_POLICY,',
      "egressPolicy: { ...MCP_EGRESS_POLICY, ['allow' + 'PrivateNetwork']: true },",
    ),
  );
  assert.equal(result.ok, false);
  assert.match(result.output, /asks for the private network/u);
});

test('an aliased or namespaced dial beside a valid anchor is still read (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const source of [
    `${GOOD.replace(
      "import { connectMcpServer } from '@agiworkforce/mcp';",
      "import { connectMcpServer, connectMcpServer as dialServer } from '@agiworkforce/mcp';",
    )}
export async function second(url: string) {
  return dialServer({ serverName: 'two', config: { url, transport: 'streamable-http' } });
}
`,
    `${GOOD}import * as mcp from '@agiworkforce/mcp';
export async function second(url: string) {
  return mcp.connectMcpServer({ serverName: 'two', config: { url, transport: 'streamable-http' } });
}
`,
    `${GOOD}const dial = connectMcpServer;
export async function second(url: string) {
  return dial({ serverName: 'two', config: { url, transport: 'streamable-http' } });
}
`,
  ]) {
    const result = runOn(source);
    assert.equal(result.ok, false, source);
    assert.match(result.output, /dialer\.ts:\d+ connectMcpServer\(\) does not go out through/u);
  }
});

test('a dial reached through .call, .apply, .bind or a string key is still a dial (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  const noPolicy = "{ serverName: 'two', config: { url, transport: 'streamable-http' } }";
  for (const [call, expected] of [
    [`connectMcpServer.call(undefined, ${noPolicy})`, /does not go out through/u],
    [`connectMcpServer.apply(undefined, [${noPolicy}])`, /does not go out through/u],
    ['connectMcpServer.apply(undefined, args)', /arguments its egress policy cannot be read/u],
    [`connectMcpServer.bind(undefined)(${noPolicy})`, /handed on as a value/u],
    [`mcp['connectMcpServer'](${noPolicy})`, /does not go out through/u],
    [`mcp.connectMcpServer.call(undefined, ${noPolicy})`, /does not go out through/u],
  ]) {
    const source = `${GOOD}import * as mcp from '@agiworkforce/mcp';
export async function second(url: string, args: unknown[]) {
  return ${call};
}
`;
    const result = runOn(source);
    assert.equal(result.ok, false, call);
    assert.match(result.output, expected, call);
  }
});

test('a dial reached as a member of any object is a dial, judged by its policy', () => {
  const noPolicy = "{ serverName: 'two', config: { url, transport: 'streamable-http' } }";
  const withPolicy = `{ egressPolicy: MCP_EGRESS_POLICY, serverName: 'two', config: { url, transport: 'streamable-http' } }`;
  for (const [call, ok] of [
    [`deps.connectMcpServer(${noPolicy})`, false],
    [`deps['connectMcpServer'](${noPolicy})`, false],
    [`deps.connectMcpServer(${withPolicy})`, true],
  ]) {
    const result = runOn(`${GOOD}export async function second(url: string, deps: any) {
  return ${call};
}
`);
    assert.equal(result.ok, ok, call);
    if (!ok) assert.match(result.output, /does not go out through/u, call);
  }
});

test('a dial called through .call or .apply with the managed policy passes', () => {
  const source = `${GOOD}export async function second(url: string) {
  const params = { egressPolicy: MCP_EGRESS_POLICY, serverName: 'two', config: { url, transport: 'streamable-http' } };
  await connectMcpServer.call(undefined, { egressPolicy: MCP_EGRESS_POLICY, serverName: 'two', config: { url, transport: 'streamable-http' } });
  return connectMcpServer.apply(undefined, [{ egressPolicy: MCP_EGRESS_POLICY, serverName: 'three', config: { url, transport: 'streamable-http' } }]);
}
`;
  assert.equal(runOn(source).ok, true);
});

test('a dial handed on as a value cannot be read and fails', () => {
  assert.match(
    dialViolations(
      'x.ts',
      "import { connectMcpServer } from '@agiworkforce/mcp';\nretry(connectMcpServer);",
    )[0],
    /handed on as a value/u,
  );
});

test('naming the dial in a type position is not a dial', () => {
  assert.deepEqual(
    dialSites(
      'x.ts',
      "import { connectMcpServer } from '@agiworkforce/mcp';\nlet handle: Awaited<ReturnType<typeof connectMcpServer>> | undefined;",
    ),
    [],
  );
});
