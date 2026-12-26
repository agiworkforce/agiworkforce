import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  RollbackError,
  chooseRollbackTarget,
  listProductionDeployments,
  parseArguments,
  parseRollbackFloor,
  readEnvironment,
  readRollbackFloor,
  requestRollback,
  runRollback,
  teamQuery,
} from './rollback.mjs';

const CONFIG = { token: 'token', orgId: 'team_abc', projectId: 'prj_1' };

const SERVING = { id: 'dpl_new', createdAt: 3000 };
const DEPLOYMENTS = [
  { uid: 'dpl_rejected', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 4000 },
  { uid: 'dpl_new', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 3000 },
  { uid: 'dpl_good', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 2000 },
  { uid: 'dpl_broken', readyState: 'ERROR', createdAt: 2500 },
  { uid: 'dpl_older', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 1000 },
];

test('a rollback without a reason is refused', () => {
  assert.throws(() => parseArguments([]), RollbackError);
  assert.deepEqual(parseArguments(['--reason', 'bad deploy']).reason, 'bad deploy');
});

test('a drill never acts', () => {
  const options = parseArguments(['--drill']);
  assert.equal(options.drill, true);
  assert.equal(options.dryRun, true);
});

test('an unknown argument is refused rather than ignored', () => {
  assert.throws(() => parseArguments(['--force']), RollbackError);
});

test('a missing credential names itself instead of failing at the API', () => {
  assert.throws(
    () => readEnvironment({ VERCEL_TOKEN: 'token' }),
    (error) =>
      error.details.includes('VERCEL_ORG_ID') && error.details.includes('VERCEL_PROJECT_ID'),
  );
});

test('a personal account sends no teamId', () => {
  assert.equal(teamQuery('prj_personal').get('teamId'), null);
  assert.equal(teamQuery('team_abc').get('teamId'), 'team_abc');
});

test('the target is the newest ready deployment older than the one serving', () => {
  const target = chooseRollbackTarget(SERVING, DEPLOYMENTS);
  assert.equal(target.uid, 'dpl_good');
});

test('a deployment that was already rolled back away from is never the target', () => {
  const target = chooseRollbackTarget(SERVING, DEPLOYMENTS);
  assert.notEqual(target.uid, 'dpl_rejected');
});

test('a failed build is never the target', () => {
  const target = chooseRollbackTarget({ id: 'dpl_new', createdAt: 3000 }, [
    { uid: 'dpl_broken', readyState: 'ERROR', createdAt: 2900 },
    { uid: 'dpl_good', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 2000 },
  ]);
  assert.equal(target.uid, 'dpl_good');
});

test('an explicit target must be a ready production deployment', () => {
  assert.equal(chooseRollbackTarget(SERVING, DEPLOYMENTS, 'dpl_older').uid, 'dpl_older');
  assert.throws(() => chooseRollbackTarget(SERVING, DEPLOYMENTS, 'dpl_broken'), RollbackError);
  assert.throws(() => chooseRollbackTarget(SERVING, DEPLOYMENTS, 'dpl_unknown'), RollbackError);
});

test('rolling back to the deployment already serving is refused', () => {
  assert.throws(() => chooseRollbackTarget(SERVING, DEPLOYMENTS, 'dpl_new'), RollbackError);
});

test('a project with no earlier deployment refuses rather than picking the current one', () => {
  assert.throws(
    () =>
      chooseRollbackTarget({ id: 'dpl_only', createdAt: 1 }, [
        { uid: 'dpl_only', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 1 },
      ]),
    RollbackError,
  );
  assert.throws(() => chooseRollbackTarget(null, DEPLOYMENTS), RollbackError);
});

test('a build that was uploaded and never made live is not a way back', () => {
  const staged = {
    uid: 'dpl_staged',
    readyState: 'READY',
    readySubstate: 'STAGED',
    createdAt: 2900,
  };
  const rolling = { ...staged, uid: 'dpl_rolling', readySubstate: 'ROLLING', createdAt: 2800 };
  const refused = {
    uid: 'dpl_refused',
    readyState: 'READY',
    readySubstate: 'PROMOTED',
    isRollbackCandidate: false,
    createdAt: 2700,
  };
  const listing = [staged, rolling, refused, ...DEPLOYMENTS];

  assert.equal(chooseRollbackTarget(SERVING, listing).uid, 'dpl_good');
  for (const requested of ['dpl_staged', 'dpl_rolling', 'dpl_refused']) {
    assert.throws(
      () => chooseRollbackTarget(SERVING, listing, requested),
      (error) => error instanceof RollbackError && error.message.includes(requested),
    );
  }
});

test('a build that may never have been live is only used when a person names it', () => {
  const unknown = { uid: 'dpl_unknown', readyState: 'READY', createdAt: 2900 };
  const listing = [unknown, ...DEPLOYMENTS];

  assert.throws(
    () => chooseRollbackTarget(SERVING, listing),
    (error) =>
      error instanceof RollbackError &&
      error.message.includes('dpl_unknown') &&
      error.message.includes('--to'),
  );
  assert.equal(chooseRollbackTarget(SERVING, listing, 'dpl_unknown').uid, 'dpl_unknown');
});

test('the deployment listing asks only for ready production builds that can be gone back to', async () => {
  let seen = null;
  await listProductionDeployments(async (url) => {
    seen = new URL(url);
    return { ok: true, json: async () => ({ deployments: DEPLOYMENTS }) };
  }, CONFIG);

  assert.equal(seen.searchParams.get('target'), 'production');
  assert.equal(seen.searchParams.get('state'), 'READY');
  assert.equal(seen.searchParams.get('rollbackCandidate'), 'true');
  assert.equal(seen.searchParams.get('projectId'), 'prj_1');
  assert.equal(seen.searchParams.get('teamId'), 'team_abc');
});

test('the rollback call carries the reason and builds nothing', async () => {
  let seen = null;
  let method = null;
  await requestRollback(
    async (url, init) => {
      seen = new URL(url);
      method = init.method;
      return { ok: true, json: async () => ({}) };
    },
    CONFIG,
    'dpl_good',
    'verification failed',
  );

  assert.equal(method, 'POST');
  assert.equal(seen.pathname, '/v1/projects/prj_1/rollback/dpl_good');
  assert.equal(seen.searchParams.get('description'), 'verification failed');
});

test('a refused rollback is an error, not a silent no-op', async () => {
  await assert.rejects(
    () => requestRollback(async () => ({ ok: false, status: 403 }), CONFIG, 'dpl_good', 'why'),
    RollbackError,
  );
});

function recordingFetch(calls) {
  return async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET' });
    if (url.includes('/v9/projects/')) {
      return { ok: true, status: 200, json: async () => ({ targets: { production: SERVING } }) };
    }
    if (url.includes('/v7/deployments')) {
      return { ok: true, status: 200, json: async () => ({ deployments: DEPLOYMENTS }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
}

const ENV = {
  VERCEL_TOKEN: 'token',
  VERCEL_ORG_ID: 'team_abc',
  VERCEL_PROJECT_ID: 'prj_1',
  GITHUB_ACTOR: 'operator',
};

test('a dry run resolves the plan and issues no write of any kind', async () => {
  const calls = [];
  const result = await runRollback({
    readFloor: () => null,
    argv: ['--dry-run', '--reason', 'checking the path'],
    env: ENV,
    fetchImpl: recordingFetch(calls),
  });

  assert.deepEqual(result, { rolledBack: false, targetId: 'dpl_good', currentId: 'dpl_new' });
  assert.deepEqual(
    calls.map((call) => call.method),
    ['GET', 'GET'],
  );
  assert.ok(!calls.some((call) => call.url.includes('/rollback/')));
});

test('a dry run writes no audit event, so it cannot be mistaken for a rollback', async () => {
  const calls = [];
  await runRollback({
    readFloor: () => null,
    argv: ['--dry-run', '--reason', 'checking the path'],
    env: { ...ENV, AGI_DATABASE_URL: 'postgresql://127.0.0.1:1/nothing-listens-here' },
    fetchImpl: recordingFetch(calls),
  });
  assert.equal(calls.length, 2);
});

test('a real rollback posts to the rollback endpoint after reading the plan', async () => {
  const calls = [];
  const result = await runRollback({
    readFloor: () => null,
    argv: ['--reason', 'bad deploy'],
    env: ENV,
    fetchImpl: recordingFetch(calls),
  });

  assert.equal(result.rolledBack, true);
  assert.equal(result.targetId, 'dpl_good');
  const write = calls.find((call) => call.method === 'POST');
  assert.ok(write, 'no POST was made');
  assert.ok(write.url.includes('/rollback/dpl_good'));
  assert.ok(decodeURIComponent(write.url).includes('description=bad+deploy'));
});

test('an audit-storage failure after an accepted rollback is a warning, not a failed command', async () => {
  const calls = [];
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    const result = await runRollback({
      readFloor: () => null,
      argv: ['--reason', 'bad deploy'],
      env: { ...ENV, AGI_DATABASE_URL: 'postgresql://fixture.invalid/audit' },
      fetchImpl: recordingFetch(calls),
      recordEventImpl: async () => {
        throw new Error('fixture audit outage');
      },
    });
    assert.equal(result.rolledBack, true);
    assert.equal(result.auditRecorded, false);
    assert.equal(result.targetId, 'dpl_good');
  } finally {
    console.warn = originalWarn;
  }
  assert.ok(calls.some((call) => call.method === 'POST'));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /dpl_good/u);
  assert.match(warnings[0], /fixture audit outage/u);
});

test('a refused rollback never reaches the audit trail', async () => {
  await assert.rejects(
    runRollback({
      readFloor: () => null,
      argv: ['--reason', 'bad deploy'],
      env: ENV,
      fetchImpl: async (url, init = {}) =>
        init.method === 'POST' ? { ok: false, status: 403 } : recordingFetch([])(url, init),
      recordEventImpl: () => assert.fail('a refused rollback must not be audited as done'),
    }),
    RollbackError,
  );
});

for (const env of [{}, { VERCEL_TOKEN: 'fixture-token', VERCEL_ORG_ID: ' \t ' }]) {
  test(`a drill reports missing prerequisites without contacting Vercel or the database (${Object.keys(env).join(', ') || 'all missing'})`, async () => {
    const reports = [];
    const result = await runRollback({
      argv: ['--drill'],
      env,
      fetchImpl: () => assert.fail('an unconfigured drill must not contact Vercel'),
      recordEventImpl: () => assert.fail('an unconfigured drill must not write an audit event'),
      report: (report) => reports.push(report),
    });

    const missing = env.VERCEL_TOKEN
      ? ['VERCEL_ORG_ID', 'VERCEL_PROJECT_ID']
      : ['VERCEL_TOKEN', 'VERCEL_ORG_ID', 'VERCEL_PROJECT_ID'];
    assert.deepEqual(result, { rolledBack: false, notRun: true, missing });
    assert.equal(reports.length, 1);
    for (const name of missing) {
      assert.ok(reports[0].reason.includes(name));
      assert.ok(reports[0].unblockedBy.includes(name));
    }
    if (env.VERCEL_TOKEN) assert.ok(!reports[0].reason.includes('VERCEL_TOKEN'));
    assert.ok(!JSON.stringify(reports).includes('fixture-token'));
    assert.equal(reports[0].flawId, 'CI-ROLLBACK-DRILL-CONFIG-MISSING-01');
  });
}

for (const argv of [
  ['--reason', 'fixture'],
  ['--dry-run', '--reason', 'fixture'],
]) {
  test(`missing credentials still block a rollback outside the drill (${argv.join(' ')})`, async () => {
    await assert.rejects(
      runRollback({
        argv,
        env: {},
        fetchImpl: () => assert.fail('missing credentials must stop before the API'),
        recordEventImpl: () => assert.fail('missing credentials must stop before audit storage'),
        report: () => assert.fail('only a drill may report missing prerequisites'),
      }),
      RollbackError,
    );
  });
}

test('a configured drill resolves its target and records the drill without requesting rollback', async () => {
  const calls = [];
  const events = [];
  const result = await runRollback({
    readFloor: () => null,
    argv: ['--drill', '--reason', 'fixture drill'],
    env: { ...ENV, AGI_DATABASE_URL: 'postgresql://fixture.invalid/audit' },
    fetchImpl: recordingFetch(calls),
    recordEventImpl: async (_config, event) => events.push(event),
    report: () => assert.fail('configured drills must not report a missing prerequisite'),
  });

  assert.deepEqual(result, { rolledBack: false, targetId: 'dpl_good', currentId: 'dpl_new' });
  assert.deepEqual(
    calls.map((call) => call.method),
    ['GET', 'GET'],
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'rollback_drill');
  assert.equal(events[0].outcome, 'succeeded');
  assert.equal(events[0].deploymentId, 'dpl_good');
});

test('a configured drill fails when Vercel refuses its credentials', async () => {
  await assert.rejects(
    runRollback({
      readFloor: () => null,
      argv: ['--drill'],
      env: ENV,
      fetchImpl: async () => ({ ok: false, status: 403 }),
      recordEventImpl: () => assert.fail('a failed lookup must not record success'),
      report: () => assert.fail('an API failure is not a missing prerequisite'),
    }),
    /Vercel project lookup returned 403/u,
  );
});

test('a configured drill fails when there is no earlier ready deployment', async () => {
  await assert.rejects(
    runRollback({
      readFloor: () => null,
      argv: ['--drill'],
      env: ENV,
      fetchImpl: async (url) => ({
        ok: true,
        json: async () =>
          url.includes('/v9/projects/')
            ? { targets: { production: SERVING } }
            : { deployments: [] },
      }),
      recordEventImpl: () => assert.fail('a failed resolution must not record success'),
      report: () => assert.fail('a failed resolution is not missing configuration'),
    }),
    /No earlier ready production deployment/u,
  );
});

test('a configured drill preserves an audit-storage failure', async () => {
  await assert.rejects(
    runRollback({
      readFloor: () => null,
      argv: ['--drill'],
      env: { ...ENV, AGI_DATABASE_URL: 'postgresql://fixture.invalid/audit' },
      fetchImpl: recordingFetch([]),
      recordEventImpl: async () => {
        throw new Error('fixture audit write failed');
      },
      report: () => assert.fail('an audit-storage failure is not a missing prerequisite'),
    }),
    /fixture audit write failed/u,
  );
});

const FLOOR = {
  deploymentId: 'dpl_good',
  createdAt: 2000,
  reason: 'first build with a stored-size check',
};

test("with no floor recorded the choice is today's", () => {
  assert.equal(chooseRollbackTarget(SERVING, DEPLOYMENTS, null, null).uid, 'dpl_good');
  assert.equal(chooseRollbackTarget(SERVING, DEPLOYMENTS, 'dpl_older', null).uid, 'dpl_older');
  assert.equal(chooseRollbackTarget(SERVING, DEPLOYMENTS).uid, 'dpl_good');
  assert.throws(
    () =>
      chooseRollbackTarget({ id: 'dpl_only', createdAt: 1 }, [
        { uid: 'dpl_only', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 1 },
      ]),
    /No earlier ready production deployment exists/u,
  );
});

test('refuses a requested target older than the floor', () => {
  assert.throws(
    () => chooseRollbackTarget(SERVING, DEPLOYMENTS, 'dpl_older', FLOOR),
    (error) =>
      error instanceof RollbackError &&
      error.message.includes('dpl_older') &&
      error.message.includes('dpl_good') &&
      error.message.includes(FLOOR.reason),
  );
});

test('a requested target at or after the floor is allowed', () => {
  assert.equal(chooseRollbackTarget(SERVING, DEPLOYMENTS, 'dpl_good', FLOOR).uid, 'dpl_good');
  assert.equal(
    chooseRollbackTarget({ id: 'dpl_rejected', createdAt: 4000 }, DEPLOYMENTS, 'dpl_new', FLOOR)
      .uid,
    'dpl_new',
  );
});

test('a requested target with no creation time cannot be shown to be at or after the floor', () => {
  assert.throws(
    () =>
      chooseRollbackTarget(
        SERVING,
        [{ uid: 'dpl_undated', readyState: 'READY', readySubstate: 'PROMOTED' }],
        'dpl_undated',
        FLOOR,
      ),
    RollbackError,
  );
});

test('automatic choice skips deployments older than the floor and refuses when none is left', () => {
  const laterFloor = { ...FLOOR, deploymentId: 'dpl_new', createdAt: 3000 };
  assert.throws(
    () => chooseRollbackTarget(SERVING, DEPLOYMENTS, null, laterFloor),
    (error) =>
      error instanceof RollbackError &&
      error.message.includes('dpl_new') &&
      error.message.includes(laterFloor.reason),
  );

  const skipped = chooseRollbackTarget(
    SERVING,
    [
      { uid: 'dpl_new', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 3000 },
      { uid: 'dpl_below', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 2500 },
      { uid: 'dpl_at', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 2000 },
      { uid: 'dpl_old', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 1000 },
    ],
    null,
    FLOOR,
  );
  assert.equal(skipped.uid, 'dpl_below');

  const atFloor = chooseRollbackTarget(
    { id: 'dpl_new', createdAt: 3000 },
    [
      { uid: 'dpl_new', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 3000 },
      { uid: 'dpl_at', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 2000 },
      { uid: 'dpl_old', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 1000 },
    ],
    null,
    FLOOR,
  );
  assert.equal(atFloor.uid, 'dpl_at');

  assert.throws(
    () =>
      chooseRollbackTarget(
        { id: 'dpl_at', createdAt: 2000 },
        [
          { uid: 'dpl_at', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 2000 },
          { uid: 'dpl_old', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 1000 },
        ],
        null,
        FLOOR,
      ),
    (error) => error instanceof RollbackError && error.message.includes(FLOOR.deploymentId),
  );
});

test('the floor file is read as null or as a complete record', () => {
  assert.equal(parseRollbackFloor({ web: null }), null);
  assert.deepEqual(parseRollbackFloor({ web: FLOOR }), FLOOR);
  for (const broken of [
    { web: { ...FLOOR, createdAt: '1970-01-01T00:00:02.000Z' } },
    { web: { ...FLOOR, createdAt: '2026-11-20T10:00:00' } },
    { web: { ...FLOOR, createdAt: '2026' } },
    { web: { ...FLOOR, createdAt: '12' } },
    { web: { ...FLOOR, createdAt: 2000.5 } },
    { web: { ...FLOOR, createdAt: -1 } },
    { web: { ...FLOOR, createdAt: Number.NaN } },
    { web: { ...FLOOR, createdAt: 8.64e15 + 1 } },
    {},
    { web: undefined },
    { web: {} },
    { web: { ...FLOOR, deploymentId: '' } },
    { web: { ...FLOOR, createdAt: 'not a date' } },
    { web: { ...FLOOR, createdAt: 0 } },
    { web: { ...FLOOR, reason: ' ' } },
    { web: 'dpl_good' },
  ]) {
    assert.throws(() => parseRollbackFloor(broken), RollbackError);
  }
});

test('the committed floor file is readable and a missing or malformed one stops the rollback', () => {
  assert.doesNotThrow(() => readRollbackFloor());
  const directory = mkdtempSync(join(tmpdir(), 'rollback-floor-'));
  try {
    assert.throws(() => readRollbackFloor(join(directory, 'absent.json')), RollbackError);
    const malformed = join(directory, 'malformed.json');
    writeFileSync(malformed, '{ not json');
    assert.throws(() => readRollbackFloor(malformed), RollbackError);
    const recorded = join(directory, 'recorded.json');
    writeFileSync(recorded, JSON.stringify({ web: FLOOR }));
    assert.deepEqual(readRollbackFloor(recorded), FLOOR);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a rollback with a floor recorded refuses an older named target before any write', async () => {
  const calls = [];
  await assert.rejects(
    runRollback({
      argv: ['--reason', 'bad deploy', '--to', 'dpl_older'],
      env: ENV,
      fetchImpl: recordingFetch(calls),
      readFloor: () => FLOOR,
      recordEventImpl: () => assert.fail('a refused target must not be audited as done'),
    }),
    /dpl_good/u,
  );
  assert.ok(!calls.some((call) => call.method === 'POST'));
});

test('a rollback whose floor file cannot be read stops before contacting Vercel', async () => {
  await assert.rejects(
    runRollback({
      argv: ['--reason', 'bad deploy'],
      env: ENV,
      fetchImpl: () => assert.fail('an unreadable floor must stop before the API'),
      readFloor: () => {
        throw new RollbackError('unreadable floor');
      },
    }),
    /unreadable floor/u,
  );
});

test('a dry run and a drill report the floor and still never act', async () => {
  for (const [argv, floor, expected] of [
    [['--dry-run', '--reason', 'checking'], FLOOR, /rollback floor dpl_good/u],
    [['--dry-run', '--reason', 'checking'], null, /no rollback floor recorded/u],
    [['--drill'], FLOOR, /rollback floor dpl_good/u],
  ]) {
    const calls = [];
    const events = [];
    const lines = [];
    const originalLog = console.log;
    console.log = (line) => lines.push(line);
    try {
      await runRollback({
        argv,
        env: { ...ENV, AGI_DATABASE_URL: 'postgresql://fixture.invalid/audit' },
        fetchImpl: recordingFetch(calls),
        recordEventImpl: async (_config, event) => events.push(event),
        readFloor: () => floor,
      });
    } finally {
      console.log = originalLog;
    }
    assert.ok(lines.some((line) => expected.test(line)));
    assert.ok(calls.every((call) => call.method === 'GET'));
    if (argv.includes('--drill')) {
      assert.equal(events.length, 1);
      assert.deepEqual(events[0].detail.rollbackFloor, floor);
    } else {
      assert.equal(events.length, 0);
    }
  }
});

test('a floor time that disagrees with the listed floor deployment stops every choice', () => {
  const lateFloor = { ...FLOOR, createdAt: 2500 };
  const secondsFloor = { ...FLOOR, createdAt: 2 };
  for (const floor of [lateFloor, secondsFloor]) {
    for (const requested of [null, 'dpl_good', 'dpl_older']) {
      assert.throws(
        () => chooseRollbackTarget(SERVING, DEPLOYMENTS, requested, floor),
        (error) =>
          error instanceof RollbackError &&
          error.message.includes('dpl_good') &&
          error.message.includes(String(floor.createdAt)) &&
          error.message.includes('2000'),
      );
    }
  }
});

test('a floor recorded in epoch seconds cannot disable the floor while its deployment is listed', () => {
  const nowSeconds = 1_795_000_000;
  const listing = [
    {
      uid: 'dpl_new',
      readyState: 'READY',
      readySubstate: 'PROMOTED',
      createdAt: 1_795_000_300_000,
    },
    {
      uid: 'dpl_floor',
      readyState: 'READY',
      readySubstate: 'PROMOTED',
      createdAt: 1_795_000_000_000,
    },
    {
      uid: 'dpl_before',
      readyState: 'READY',
      readySubstate: 'PROMOTED',
      createdAt: 1_794_000_000_000,
    },
  ];
  const floor = { deploymentId: 'dpl_floor', createdAt: nowSeconds, reason: 'size check' };
  assert.throws(
    () =>
      chooseRollbackTarget(
        { id: 'dpl_new', createdAt: 1_795_000_300_000 },
        listing,
        'dpl_before',
        floor,
      ),
    RollbackError,
  );
});

test('the floor deployment itself is always an allowed target', () => {
  const listing = [
    {
      uid: 'dpl_new',
      readyState: 'READY',
      readySubstate: 'PROMOTED',
      createdAt: 1_795_000_300_000,
    },
    {
      uid: 'dpl_floor',
      readyState: 'READY',
      readySubstate: 'PROMOTED',
      createdAt: 1_795_000_000_000,
    },
    {
      uid: 'dpl_before',
      readyState: 'READY',
      readySubstate: 'PROMOTED',
      createdAt: 1_794_000_000_000,
    },
  ];
  const floor = {
    deploymentId: 'dpl_floor',
    createdAt: 1_795_000_000_000,
    reason: 'size check',
  };
  const current = { id: 'dpl_new', createdAt: 1_795_000_300_000 };
  assert.equal(chooseRollbackTarget(current, listing, 'dpl_floor', floor).uid, 'dpl_floor');
  assert.equal(chooseRollbackTarget(current, listing, null, floor).uid, 'dpl_floor');
  assert.throws(() => chooseRollbackTarget(current, listing, 'dpl_before', floor), RollbackError);
});

test('a listed deployment whose creation time is not a number is below the floor', () => {
  const listing = [
    { uid: 'dpl_new', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 3000 },
    { uid: 'dpl_text', readyState: 'READY', readySubstate: 'PROMOTED', createdAt: 'not a number' },
    {
      uid: 'dpl_iso',
      readyState: 'READY',
      readySubstate: 'PROMOTED',
      createdAt: '1970-01-01T00:00:02.500Z',
    },
  ];
  for (const requested of ['dpl_text', 'dpl_iso']) {
    assert.throws(() => chooseRollbackTarget(SERVING, listing, requested, FLOOR), RollbackError);
  }
  assert.equal(chooseRollbackTarget(SERVING, listing, 'dpl_text', null).uid, 'dpl_text');
});

test('a dry run prints the floor time as an ISO instant', async () => {
  const lines = [];
  const originalLog = console.log;
  console.log = (line) => lines.push(line);
  try {
    await runRollback({
      argv: ['--dry-run', '--reason', 'checking'],
      env: ENV,
      fetchImpl: recordingFetch([]),
      readFloor: () => FLOOR,
    });
  } finally {
    console.log = originalLog;
  }
  assert.ok(lines.some((line) => line.includes('1970-01-01T00:00:02.000Z')));
  assert.ok(lines.includes('production serves dpl_new, createdAt 3000'));
});
