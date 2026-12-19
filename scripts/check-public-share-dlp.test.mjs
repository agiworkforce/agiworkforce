import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-public-share-dlp.mjs',
);

function fixture(files) {
  const root = makeTempDir('share-dlp-');
  for (const [relative, source] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, source);
  }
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

const INSPECTING_ROUTE = `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
export async function POST(request) {
  const outbound = await inspectOutboundContent({ text: request.body });
  if (outbound.blocked) return null;
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, [request.body]);
}
`;

test('passes a share route that inspects before it publishes', () => {
  const result = run(fixture({ 'apps/web/app/api/share/route.ts': INSPECTING_ROUTE }));
  assert.equal(result.code, 0);
  assert.match(result.output, /1 public share writers/);
});

test('fails a share route that writes the public row with no inspection', () => {
  const result = run(
    fixture({
      'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
      'apps/web/app/api/quick-share/route.ts': `
export async function POST(request) {
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, []);
}
`,
    }),
  );

  assert.equal(result.code, 1);
  assert.match(result.output, /quick-share\/route\.ts/);
  assert.match(result.output, /without inspecting/);
});

test('fails when inspection happens only after the public row is written', () => {
  const result = run(
    fixture({
      'apps/web/app/api/share/route.ts': `
export async function POST(request) {
  const row = await db.query(\`insert into shared_sessions (token) values ($1)\`, []);
  await inspectOutboundContent({ text: request.body });
  return row;
}
`,
    }),
  );

  assert.equal(result.code, 1);
  assert.match(result.output, /without inspecting/);
});

test('follows a publishing service to the route that calls it', () => {
  const service = `
export async function publishArtifactRecord(db, input) {
  return db.query(
    \`insert into public.published_artifacts (token, user_id, content) values ($1, $2, $3)\`,
    [input.token, input.userId, input.content],
  );
}
export async function getPublishedArtifactByToken(db, token) {
  return db.query(\`select * from public.published_artifacts where token = $1\`, [token]);
}
`;

  const leaky = run(
    fixture({
      'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
      'apps/web/lib/services/published-artifact-service.ts': service,
      'apps/web/app/api/artifacts/publish/route.ts': `
import { publishArtifactRecord } from '@/lib/services/published-artifact-service';
export async function POST(request) {
  return publishArtifactRecord(db, await request.json());
}
`,
    }),
  );
  assert.equal(leaky.code, 1);
  assert.match(leaky.output, /calls publishArtifactRecord/);

  const guarded = run(
    fixture({
      'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
      'apps/web/lib/services/published-artifact-service.ts': service,
      'apps/web/app/api/artifacts/publish/route.ts': `
import { scanForSecrets, redactSecrets } from '@/lib/security/secrets-audit';
import { publishArtifactRecord } from '@/lib/services/published-artifact-service';
export async function POST(request) {
  const body = await request.json();
  const detections = scanForSecrets(body.content);
  const content = detections.length > 0 ? redactSecrets(body.content) : body.content;
  return publishArtifactRecord(db, { ...body, content });
}
`,
    }),
  );
  assert.equal(guarded.code, 0);
});

test('does not accuse a route that only reads a published share back', () => {
  const result = run(
    fixture({
      'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
      'apps/web/lib/services/published-artifact-service.ts': `
export async function publishArtifactRecord(db, input) {
  return db.query(\`insert into public.published_artifacts (token) values ($1)\`, [input.token]);
}
export async function getPublishedArtifactByToken(db, token) {
  return db.query(\`select * from public.published_artifacts where token = $1\`, [token]);
}
`,
      'apps/web/app/api/shared-artifact/[token]/route.ts': `
import { getPublishedArtifactByToken } from '@/lib/services/published-artifact-service';
export async function GET(request, context) {
  return getPublishedArtifactByToken(db, (await context.params).token);
}
`,
    }),
  );

  assert.equal(result.code, 0);
});

test('fails when no public share write is found at all', () => {
  const result = run(
    fixture({ 'apps/web/lib/services/noop.ts': 'export const noop = () => null;\n' }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /table list is stale/);
});

const PUBLICATION_POLICY_PATH = 'apps/web/lib/services/published-artifact-publication-policy.ts';
const RESTORE_ROUTE_PATH = 'apps/web/app/api/artifacts/publish/[token]/versions/[version]/route.ts';
const PUBLICATION_POLICY = `
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
import { buildExternalSharingGateResponse } from '@/lib/managed-compute-gate';
import { moderateManagedPrompt } from '@/lib/moderation';
function refuseModeratedPublication(userId, title, content) {
  const moderation = moderateManagedPrompt({ userId, segments: [title, content], surface: 'published-artifact' });
  if (!moderation.allowed) {
    throw createError.validation('refused');
  }
}
export async function preparePublishedArtifactPublication(db, input) {
  const sharingGateResponse = await buildExternalSharingGateResponse(input.userId, input.request);
  if (sharingGateResponse) return sharingGateResponse;
  refuseModeratedPublication(input.userId, input.title, input.content);
  const outbound = await inspectOutboundContent({ value: input.content, userId: input.userId });
  if (outbound.action === 'blocked') {
    throw createError.validation(outbound.message);
  }
  return { content: outbound.value };
}
`;
const RESTORE_SERVICE = `
export async function restorePublishedArtifactRecord(db, input) {
  return db.query(\`update public.published_artifacts set content = $1 where token = $2\`, [input.content, input.token]);
}
export async function renamePublishedArtifact(db, input) {
  return db.query(\`update public.published_artifacts set title = $1 where token = $2\`, [input.title, input.token]);
}
export async function recordPublishedVersion(db, input) {
  return db.query(\`update public.published_artifacts set version = $1 where token = $2\`, [input.version, input.token]);
}
`;
const RESTORE_ROUTE = `
import { preparePublishedArtifactPublication } from '@/lib/services/published-artifact-publication-policy';
import { restorePublishedArtifactRecord } from '@/lib/services/published-artifact-service';
export async function POST(request) {
  const preparation = await preparePublishedArtifactPublication(db, input);
  if (preparation instanceof Response) return preparation;
  return restorePublishedArtifactRecord(db, { ...input, content: preparation.content });
}
`;

function restoreFiles(route = RESTORE_ROUTE, policy = PUBLICATION_POLICY) {
  return {
    [PUBLICATION_POLICY_PATH]: policy,
    'apps/web/lib/services/published-artifact-service.ts': RESTORE_SERVICE,
    [RESTORE_ROUTE_PATH]: route,
  };
}

test('discovers an UPDATE-only restore and traces the imported policy implementation', () => {
  const result = run(fixture(restoreFiles()));
  assert.equal(result.code, 0);
  assert.match(result.output, /1 public share writers/);
});

test('rejects an UPDATE-only restore with no preparation', () => {
  const result = run(
    fixture(
      restoreFiles(`
export async function POST(request) {
  return restorePublishedArtifactRecord(db, input);
}
`),
    ),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /calls restorePublishedArtifactRecord/);
});

test('rejects a direct content UPDATE with no inspection', () => {
  const result = run(
    fixture({
      [RESTORE_ROUTE_PATH]: `
export async function POST(request) {
  return db.query(\`update published_artifacts set content = $1 where token = $2\`, []);
}
`,
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /without inspecting/);
});

test('does not classify metadata-only updates as content publication', () => {
  const result = run(
    fixture({
      ...restoreFiles(),
      'apps/web/app/api/artifacts/rename/route.ts': `
export async function POST() {
  await renamePublishedArtifact(db, input);
  return recordPublishedVersion(db, input);
}
`,
    }),
  );
  assert.equal(result.code, 0);
});

for (const [name, route, policy] of [
  [
    'wrong helper import',
    RESTORE_ROUTE.replace('publication-policy', 'unrelated-policy'),
    PUBLICATION_POLICY,
  ],
  ['missing helper implementation', RESTORE_ROUTE, ''],
  [
    'missing inspection',
    RESTORE_ROUTE,
    PUBLICATION_POLICY.replace('await inspectOutboundContent(', 'await unrelatedInspection('),
  ],
  [
    'wrong inspector import',
    RESTORE_ROUTE,
    PUBLICATION_POLICY.replace('security/outbound-content-inspection', 'security/unrelated'),
  ],
  [
    'missing sharing gate',
    RESTORE_ROUTE,
    PUBLICATION_POLICY.replace('await buildExternalSharingGateResponse(', 'await unrelatedGate('),
  ],
  [
    'missing moderation refusal',
    RESTORE_ROUTE,
    PUBLICATION_POLICY.replace('if (!moderation.allowed) {', 'if (false) {'),
  ],
  [
    'missing outbound refusal',
    RESTORE_ROUTE,
    PUBLICATION_POLICY.replace("if (outbound.action === 'blocked') {", 'if (false) {'),
  ],
  [
    'unawaited preparation',
    RESTORE_ROUTE.replace(
      'await preparePublishedArtifactPublication(',
      'preparePublishedArtifactPublication(',
    ),
    PUBLICATION_POLICY,
  ],
  [
    'missing route refusal',
    RESTORE_ROUTE.replace('if (preparation instanceof Response) return preparation;', ''),
    PUBLICATION_POLICY,
  ],
  [
    'preparation after write',
    RESTORE_ROUTE.replace(
      'const preparation = await preparePublishedArtifactPublication(db, input);',
      'await restorePublishedArtifactRecord(db, input);\n  const preparation = await preparePublishedArtifactPublication(db, input);',
    ),
    PUBLICATION_POLICY,
  ],
  [
    'helper gate after inspection',
    RESTORE_ROUTE,
    PUBLICATION_POLICY.replace(
      'const sharingGateResponse = await buildExternalSharingGateResponse(input.userId, input.request);',
      '',
    ).replace(
      'return { content: outbound.value };',
      'const sharingGateResponse = await buildExternalSharingGateResponse(input.userId, input.request);\n  return { content: outbound.value };',
    ),
  ],
]) {
  test(`rejects delegated publication with ${name}`, () => {
    const result = run(fixture(restoreFiles(route, policy)));
    assert.equal(result.code, 1);
    assert.match(result.output, /calls restorePublishedArtifactRecord/);
  });
}

// AUDIT-OUTBOUND-INSPECTION-TEXT-CREDIT-01 (public-share half): admission comes
// from an inspection call on the write's own path whose decision is kept, never
// from a comment, an inspector in an unrelated function or an ignored verdict.
const UNINSPECTED_SHARES = {
  'a commented inspection': `
export async function POST(request) {
  // const outbound = await inspectOutboundContent({ value: request.body });
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, []);
}
`,
  'an inspector in an unrelated function': `
function auditLater(body) {
  const detections = scanForSecrets(body);
  return detections.length;
}
export async function POST(request) {
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, []);
}
`,
  'a verdict the route drops': `
export async function POST(request) {
  await inspectOutboundContent({ value: request.body });
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, []);
}
`,
  'a verdict bound and never read': `
export async function POST(request) {
  const outbound = await inspectOutboundContent({ value: request.body });
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, []);
}
`,
  'a helper whose returned scan the route drops': `
function auditBody(body) {
  return scanForSecrets(body);
}
export async function POST(request) {
  const body = await request.json();
  auditBody(body);
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, [body]);
}
`,
  'a second handler that writes with nothing in front of it': `
export async function POST(request) {
  const outbound = await inspectOutboundContent({ value: request.body });
  if (outbound.action === 'blocked') return null;
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, []);
}
export async function PUT(request) {
  return db.query(\`insert into shared_sessions (token, user_id) values ($1, $2)\`, []);
}
`,
};

test('an inert or ignored inspection does not admit a public write', () => {
  for (const [shape, source] of Object.entries(UNINSPECTED_SHARES)) {
    const result = run(fixture({ 'apps/web/app/api/share/route.ts': source }));
    assert.equal(result.code, 1, `${shape} was admitted`);
    assert.match(result.output, /publishes to a public URL without inspecting/);
  }
});

test('an inspection in a same-file helper the handler calls before writing admits it', () => {
  const result = run(
    fixture({
      'apps/web/app/api/share/route.ts': `
async function inspectSnapshot(messages) {
  const outbound = await inspectOutboundContent({ channel: 'share', value: messages });
  if (outbound.action === 'blocked') throw new Error(outbound.message);
  return outbound.value;
}
async function handleCreateShare(request) {
  const messages = await inspectSnapshot(await request.json());
  const [row] = await db.query(\`insert into shared_sessions (token, messages) values ($1, $2)\`, [messages]);
  return row;
}
export const POST = handleCreateShare;
`,
    }),
  );
  assert.equal(result.code, 0, result.output);
});

test('a route that calls a publishing function after only a commented inspection fails', () => {
  const result = run(
    fixture({
      'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
      'apps/web/lib/services/schedule-share-service.ts': `
export async function saveScheduleShare(db, userId, taskId, snapshot) {
  return db.query(\`insert into scheduled_task_shares (task_id, snapshot) values ($1, $2)\`, [taskId, snapshot]);
}
`,
      'apps/web/app/api/schedules/[id]/share/route.ts': `
import { saveScheduleShare } from '@/lib/services/schedule-share-service';
export async function POST(request) {
  // const outbound = await inspectOutboundContent({ channel: 'share', value: task });
  return saveScheduleShare(db, userId, taskId, await request.json());
}
`,
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /calls saveScheduleShare/);
});

test('a publishing function named only in a comment is not a call', () => {
  const result = run(
    fixture({
      'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
      'apps/web/lib/services/schedule-share-service.ts': `
export async function saveScheduleShare(db, userId, taskId, snapshot) {
  return db.query(\`insert into scheduled_task_shares (task_id, snapshot) values ($1, $2)\`, [taskId, snapshot]);
}
`,
      'apps/web/app/api/schedules/[id]/route.ts': `
export async function GET() {
  // saveScheduleShare(db, userId, taskId, snapshot) lives in the share route
  return null;
}
`,
    }),
  );
  assert.equal(result.code, 0, result.output);
});

// AUDIT-OUTBOUND-INSPECTION-TEXT-CREDIT-01: the inspection has to be of the value that is
// written, and its refusal has to stand in front of the write on every path to it.
const WRITE =
  'return db.query(`insert into shared_sessions (token, body) values ($1, $2)`, [token, body]);';
const NON_ENFORCING_SHARES = {
  'a voided inspection': `
export async function POST(request) {
  const body = await request.json();
  void inspectOutboundContent({ channel: 'share', value: body });
  ${WRITE}
}
`,
  'a verdict only logged': `
export async function POST(request) {
  const body = await request.json();
  const outbound = await inspectOutboundContent({ channel: 'share', value: body });
  console.log(outbound);
  ${WRITE}
}
`,
  'a refusal swallowed by .catch': `
export async function POST(request) {
  const body = await request.json();
  await inspectOutboundContent({ channel: 'share', value: body }).catch(() => {});
  ${WRITE}
}
`,
  'a verdict read after the write': `
export async function POST(request) {
  const body = await request.json();
  const outbound = await inspectOutboundContent({ channel: 'share', value: body });
  const row = await db.query(\`insert into shared_sessions (token, body) values ($1, $2)\`, [token, body]);
  if (outbound.action === 'blocked') throw new Error('blocked');
  return row;
}
`,
  'a refusal on a branch the write can skip': `
export async function POST(request) {
  const body = await request.json();
  if (request.headers.get('x-review')) {
    const outbound = await inspectOutboundContent({ channel: 'share', value: body });
    if (outbound.action === 'blocked') throw new Error('blocked');
  }
  ${WRITE}
}
`,
  'an inspection short-circuited by a condition': `
export async function POST(request) {
  const body = await request.json();
  const outbound = request.flag && (await inspectOutboundContent({ channel: 'share', value: body }));
  if (outbound && outbound.action === 'blocked') throw new Error('blocked');
  ${WRITE}
}
`,
  'a refusal that does not leave': `
export async function POST(request) {
  const body = await request.json();
  const outbound = await inspectOutboundContent({ channel: 'share', value: body });
  if (outbound.action === 'blocked') console.warn('blocked');
  ${WRITE}
}
`,
  'a scan whose answer is only carried into the row': `
export async function POST(request) {
  const body = await request.json();
  const detections = scanForSecrets(body);
  return db.query(\`insert into shared_sessions (token, body, flagged) values ($1, $2, $3)\`, [token, body, detections.length]);
}
`,
  'a scan whose answer is carried one hop into the row': `
export async function POST(request) {
  const body = await request.json();
  const detections = scanForSecrets(body);
  const flagged = detections.length > 0;
  return db.query(\`insert into shared_sessions (token, body, flagged) values ($1, $2, $3)\`, [token, body, flagged]);
}
`,
  'a redactor whose input is written instead of its output': `
export async function POST(request) {
  const body = await request.json();
  const clean = redactSecrets(body);
  ${WRITE}
}
`,
  'a part of the written value inspected': `
export async function POST(request) {
  const body = await request.json();
  const outbound = await inspectOutboundContent({ channel: 'share', value: body.title });
  if (outbound.action === 'blocked') throw new Error('blocked');
  ${WRITE}
}
`,
  'a different value from the one written': `
export async function POST(request) {
  const body = await request.json();
  const outbound = await inspectOutboundContent({ channel: 'share', value: request.title });
  if (outbound.action === 'blocked') throw new Error('blocked');
  ${WRITE}
}
`,
};

test('an inspection that does not enforce, or is of other content, does not admit a write', () => {
  for (const [shape, source] of Object.entries(NON_ENFORCING_SHARES)) {
    const result = run(fixture({ 'apps/web/app/api/share/route.ts': source }));
    assert.equal(result.code, 1, `${shape} was admitted`);
    assert.match(result.output, /publishes to a public URL without inspecting/);
  }
});

test('an inspection that dominates the write, refuses and is of the written value admits it', () => {
  for (const source of [
    `
export async function POST(request) {
  const body = await request.json();
  const outbound = await inspectOutboundContent({ channel: 'share', value: body });
  if (outbound.action === 'blocked') throw new Error('blocked');
  ${WRITE}
}
`,
    `
export async function POST(request) {
  const body = await request.json();
  const outbound = await inspectOutboundContent({ channel: 'share', value: body });
  if (outbound.action === 'blocked') return null;
  const stored = outbound.value;
  return db.query(\`insert into shared_sessions (token, body) values ($1, $2)\`, [token, stored]);
}
`,
  ]) {
    const result = run(fixture({ 'apps/web/app/api/share/route.ts': source }));
    assert.equal(result.code, 0, result.output);
  }
});

test('a publishing function called through a namespace is still judged', () => {
  const service = `
export async function publishArtifactRecord(db, input) {
  return db.query(
    \`insert into public.published_artifacts (token, content) values ($1, $2)\`,
    [input.token, input.content],
  );
}
`;
  const leaky = run(
    fixture({
      'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
      'apps/web/lib/services/published-artifact-service.ts': service,
      'apps/web/app/api/artifacts/publish/route.ts': `
import * as artifacts from '@/lib/services/published-artifact-service';
export async function POST(request) {
  return artifacts.publishArtifactRecord(db, await request.json());
}
`,
    }),
  );
  assert.equal(leaky.code, 1);
  assert.match(leaky.output, /calls publishArtifactRecord/);
});

// AUDIT-OUTBOUND-INSPECTION-TEXT-CREDIT-01: the publisher is judged however a route names it.
test('a publishing function imported under another name, or called through .call, is still judged', () => {
  const service = `
export async function publishArtifactRecord(db, input) {
  return db.query(
    \`insert into public.published_artifacts (token, content) values ($1, $2)\`,
    [input.token, input.content],
  );
}
`;
  for (const route of [
    `
import { publishArtifactRecord as pub } from '@/lib/services/published-artifact-service';
export async function POST(request) {
  return pub(db, await request.json());
}
`,
    `
import { publishArtifactRecord } from '@/lib/services/published-artifact-service';
export async function POST(request) {
  return publishArtifactRecord.call(null, db, await request.json());
}
`,
  ]) {
    const leaky = run(
      fixture({
        'apps/web/app/api/share/route.ts': INSPECTING_ROUTE,
        'apps/web/lib/services/published-artifact-service.ts': service,
        'apps/web/app/api/artifacts/publish/route.ts': route,
      }),
    );
    assert.equal(leaky.code, 1, route);
    assert.match(leaky.output, /calls publishArtifactRecord/);
  }
});

test('a throwing assert helper whose result is not bound still inspects what it was given', () => {
  const result = run(
    fixture({
      'apps/web/app/api/share/route.ts': `
async function assertClean(value) {
  const outbound = await inspectOutboundContent({ channel: 'share', value });
  if (outbound.action === 'blocked') throw new Error('blocked');
}
export async function POST(request) {
  const body = await request.json();
  await assertClean(body);
  ${WRITE}
}
`,
    }),
  );
  assert.equal(result.code, 0, result.output);
});
