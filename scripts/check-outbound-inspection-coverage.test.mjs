import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { declaredChannels, scannerChannels, wiredChannels } from './lib/outbound-inspection.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-outbound-inspection-coverage.mjs',
);

const MODULE = `
export type OutboundChannel = 'connector_write' | 'share' | 'artifact_publish' | 'upload';
export const secretPatternScanner = {
  id: 'secret_patterns',
  channels: ['connector_write', 'share', 'artifact_publish'],
};
export async function inspectOutboundContent(input) {
  let policy;
  try {
    policy = await input.resolveMode();
  } catch {
    policy = { mode: 'block', organizationId: input.organizationId };
  }
  await recordAuditEvent({ eventType: 'dlp_content_blocked' });
  return policy;
}
`;

const CALL_SITE = (channel) => `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const verdict = await inspectOutboundContent({
    channel: '${channel}',
    value: await request.json(),
    userId: 'u',
    organizationId: null,
    resolveMode: async () => ({ mode: 'block', organizationId: null }),
  });
  return verdict;
}
`;

function fixture(callSites, moduleSource = MODULE) {
  const root = makeTempDir('outbound-');
  const write = (relative, source) => {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, source);
  };
  write('apps/web/lib/security/outbound-content-inspection.ts', moduleSource);
  for (const [relative, source] of Object.entries(callSites)) write(relative, source);
  return root;
}

function run(root) {
  try {
    return {
      code: 0,
      output: execFileSync('node', [script, '--root', root], { encoding: 'utf8' }),
    };
  } catch (error) {
    return { code: error.status ?? 1, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

const ALL_WIRED = {
  'apps/web/app/api/connectors/route.ts': CALL_SITE('connector_write'),
  'apps/web/app/api/share/route.ts': CALL_SITE('share'),
  'apps/web/app/api/uploads/route.ts': CALL_SITE('upload'),
  'apps/web/app/api/artifacts/publish/route.ts': CALL_SITE('artifact_publish'),
};

test('passes when every declared channel is inspected', () => {
  const result = run(fixture(ALL_WIRED));
  assert.equal(result.code, 0);
  assert.match(result.output, /4 outbound channels, 4 inspected at 4 call sites, 0 owed/);
});

test('fails for whichever channel loses its only call site', () => {
  for (const dropped of Object.keys(ALL_WIRED)) {
    const rest = Object.fromEntries(
      Object.entries(ALL_WIRED).filter(([relative]) => relative !== dropped),
    );
    const channel = [...wiredChannels(ALL_WIRED[dropped])][0];
    const result = run(fixture(rest));
    assert.equal(result.code, 1, `dropping ${channel} was accepted`);
    assert.match(
      result.output,
      new RegExp(`the channel '${channel}' is declared but nothing calls`),
    );
  }
});

test('fails when a scanner claims a channel the vocabulary does not have', () => {
  const result = run(
    fixture(ALL_WIRED, MODULE.replace("'artifact_publish']", "'artifact_publish', 'email']")),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /declares the channel 'email', which OutboundChannel does not/);
});

test('fails when the inspection stops reading the workspace policy', () => {
  const result = run(fixture(ALL_WIRED, MODULE.replace('input.resolveMode()', 'defaultMode()')));
  assert.equal(result.code, 1);
  assert.match(result.output, /no longer reads the workspace policy/);
});

test('fails when the inspection stops recording what it blocked', () => {
  const result = run(fixture(ALL_WIRED, MODULE.replace('recordAuditEvent', 'noteSomewhere')));
  assert.equal(result.code, 1);
  assert.match(result.output, /no longer records what it blocked or redacted/);
});

test('fails when a new channel is declared with nothing behind it', () => {
  const result = run(
    fixture(ALL_WIRED, MODULE.replace("| 'upload';", "| 'upload' | 'webhook_post';")),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /the channel 'webhook_post' is declared but nothing calls/);
});

test('fails when the module is gone', () => {
  const root = makeTempDir('outbound-empty-');
  const result = run(root);
  assert.equal(result.code, 1);
  assert.match(result.output, /is missing; nothing inspects/);
});

test('reads the vocabulary and the call sites out of the source', () => {
  assert.deepEqual(declaredChannels(MODULE), [
    'connector_write',
    'share',
    'artifact_publish',
    'upload',
  ]);
  assert.deepEqual([...scannerChannels(MODULE)].sort(), [
    'artifact_publish',
    'connector_write',
    'share',
  ]);
  assert.deepEqual([...wiredChannels(CALL_SITE('upload'))], ['upload']);
});

// AUDIT-OUTBOUND-INSPECTION-TEXT-CREDIT-01: a channel is wired by a call whose own
// argument names it and whose verdict the caller keeps, and the policy behaviour
// lives in the inspection's executable body, not in comments beside it.
const WITHOUT_SHARE = Object.fromEntries(
  Object.entries(ALL_WIRED).filter(([relative]) => relative !== 'apps/web/app/api/share/route.ts'),
);

const INERT_SHARE_SITES = {
  'a commented call': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  // const verdict = await inspectOutboundContent({ channel: 'share', value: body });
  return publish(await request.json());
}
`,
  'a neighbouring object': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request, input) {
  const verdict = await inspectOutboundContent({ channel: input.channel, value: input.value });
  const audit = { channel: 'share', note: 'unrelated' };
  return [verdict, audit];
}
`,
  'a verdict the caller drops': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  await inspectOutboundContent({ channel: 'share', value: body });
  return publish(body);
}
`,
  'a verdict bound and never read': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  const verdict = await inspectOutboundContent({ channel: 'share', value: body });
  return publish(body);
}
`,
};

test('a channel named only by inert text or an ignored verdict is not wired', () => {
  for (const [shape, source] of Object.entries(INERT_SHARE_SITES)) {
    const result = run(fixture({ ...WITHOUT_SHARE, 'apps/web/app/api/share/route.ts': source }));
    assert.equal(result.code, 1, `share was credited through ${shape}`);
    assert.match(result.output, /the channel 'share' is declared but nothing calls/);
  }
});

test('a verdict the caller branches on wires its channel', () => {
  const result = run(
    fixture({
      ...WITHOUT_SHARE,
      'apps/web/app/api/share/route.ts': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const outbound = await inspectOutboundContent({ channel: 'share', value: await request.json() });
  if (outbound.action === 'blocked') throw new Error(outbound.message);
  return publish(outbound.value);
}
`,
    }),
  );
  assert.equal(result.code, 0, result.output);
});

const STRIPPED_POLICY = `
export type OutboundChannel = 'connector_write' | 'share' | 'artifact_publish' | 'upload';
export const secretPatternScanner = {
  id: 'secret_patterns',
  channels: ['connector_write', 'share', 'artifact_publish'],
};
// policy = await input.resolveMode();
// policy = { mode: 'block', organizationId: input.organizationId };
// await recordAuditEvent({ eventType: 'dlp_content_blocked' });
export async function inspectOutboundContent(input) {
  return { action: 'allowed', value: input.value };
}
function elsewhere(input) {
  input.resolveMode();
  try {
    run();
  } catch {
    mode = 'block';
  }
  return recordAuditEvent({ eventType: 'dlp_content_blocked' });
}
`;

test('policy behaviour in comments or another function does not count for the inspection', () => {
  const result = run(fixture(ALL_WIRED, STRIPPED_POLICY));
  assert.equal(result.code, 1);
  for (const detail of [
    /no longer reads the workspace policy/,
    /no longer falls back to block/,
    /no longer records what it blocked or redacted/,
    /no longer names the block in the trail/,
  ]) {
    assert.match(result.output, detail);
  }
});

test('a fallback to block outside the failure path does not count', () => {
  const result = run(
    fixture(
      ALL_WIRED,
      MODULE.replace(
        "policy = { mode: 'block', organizationId: input.organizationId };",
        'policy = null;',
      ).replace('let policy;', "let policy = { mode: 'block' };"),
    ),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /no longer falls back to block/);
});

// AUDIT-OUTBOUND-INSPECTION-TEXT-CREDIT-01: an answer that is voided, logged or detached from
// its refusal is as ignored as a dropped one.
const IGNORED_SHARE_SITES = {
  'a voided call': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  void inspectOutboundContent({ channel: 'share', value: body });
  return publish(body);
}
`,
  'a verdict only logged': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  console.log(await inspectOutboundContent({ channel: 'share', value: body }));
  return publish(body);
}
`,
  'a bound verdict only logged': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  const verdict = await inspectOutboundContent({ channel: 'share', value: body });
  logger.info({ verdict }, 'inspected');
  return publish(body);
}
`,
  'a verdict whose blocked branch only warns': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  const verdict = await inspectOutboundContent({ channel: 'share', value: body });
  if (verdict.action === 'blocked') console.warn('blocked');
  return publish(body);
}
`,
  'a verdict short-circuited into a logger': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  const verdict = await inspectOutboundContent({ channel: 'share', value: body });
  verdict.blocked && console.warn('blocked');
  return publish(body);
}
`,
  'a verdict serialised into a logger': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  const verdict = await inspectOutboundContent({ channel: 'share', value: body });
  console.log(JSON.stringify(verdict));
  return publish(body);
}
`,
  'a call whose refusal is swallowed': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  await inspectOutboundContent({ channel: 'share', value: body }).catch(() => {});
  return publish(body);
}
`,
};

test('a voided, logged or swallowed verdict does not wire its channel', () => {
  for (const [shape, source] of Object.entries(IGNORED_SHARE_SITES)) {
    const result = run(fixture({ ...WITHOUT_SHARE, 'apps/web/app/api/share/route.ts': source }));
    assert.equal(result.code, 1, `share was credited through ${shape}`);
    assert.match(result.output, /the channel 'share' is declared but nothing calls/);
  }
});

test('a verdict returned or passed to code that is not a logger wires its channel', () => {
  for (const decision of [
    "return inspectOutboundContent({ channel: 'share', value: body });",
    "return refuseIfBlocked(await inspectOutboundContent({ channel: 'share', value: body }));",
    "await inspectOutboundContent({ channel: 'share', value: body }).then((verdict) => { if (verdict.blocked) throw new Error('blocked'); });",
    "const verdict = await inspectOutboundContent({ channel: 'share', value: body }); verdict.blocked && refuse(verdict);",
  ]) {
    const result = run(
      fixture({
        ...WITHOUT_SHARE,
        'apps/web/app/api/share/route.ts': `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const body = await request.json();
  ${decision}
}
`,
      }),
    );
    assert.equal(result.code, 0, `${decision}\n${result.output}`);
  }
});
