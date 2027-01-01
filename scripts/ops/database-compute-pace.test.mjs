import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  awakeStretches,
  computePace,
  describePace,
  readArguments,
} from './database-compute-pace.mjs';

const MINUTE = 60_000;
const at = (text) => Date.parse(`2027-01-${text}:00.000Z`);
const operation = (action, text, extra = {}) => ({
  action,
  status: 'finished',
  endpoint_id: 'ep-1',
  created_at: `2027-01-${text}:00.000Z`,
  ...extra,
});

/** Awake from the top of each hour for `minutes`, for `hours` hours from 1 January 00:00. */
function hourlyWakes(minutes, hours) {
  return Array.from({ length: hours }, (_, hour) => {
    const start = at('01T00:00') + hour * 60 * MINUTE;
    return [
      operation('start_compute', '01T00:00', { created_at: new Date(start).toISOString() }),
      operation('suspend_compute', '01T00:00', {
        created_at: new Date(start + minutes * MINUTE).toISOString(),
      }),
    ];
  }).flat();
}

const project = (awakeSeconds) => ({
  consumption_period_start: '2027-01-01T00:00:00Z',
  consumption_period_end: '2027-02-01T00:00:00Z',
  active_time_seconds: awakeSeconds,
  compute_time_seconds: awakeSeconds / 4,
});

test('pairs each start with the suspend that ended it, newest listed first as the CLI does', () => {
  const stretches = awakeStretches(
    [
      operation('start_compute', '01T02:00'),
      operation('suspend_compute', '01T01:09'),
      operation('apply_config', '01T01:03'),
      operation('start_compute', '01T01:00'),
      operation('suspend_compute', '01T00:30'),
    ],
    at('01T02:04'),
  );
  assert.deepEqual(stretches, [
    { startMs: at('01T01:00'), endMs: at('01T01:09'), running: false },
    { startMs: at('01T02:00'), endMs: at('01T02:04'), running: true },
  ]);
});

test('a start that failed did not wake anything', () => {
  assert.deepEqual(
    awakeStretches([operation('start_compute', '01T01:00', { status: 'failed' })], at('01T02:00')),
    [],
  );
});

test('twenty minutes an hour at a quarter unit ends the month near 62, which fits', () => {
  const pace = computePace({
    project: project(24 * 20 * 60),
    operations: hourlyWakes(20, 24),
    nowMs: at('02T00:00'),
  });
  assert.equal(Math.round(pace.awakeMinutesPerHour), 20);
  assert.equal(Math.round(pace.recentRate), 62);
  assert.equal(Math.round(pace.monthAverage), 62);
  assert.equal(pace.verdict, 'ok');
});

test('the recent rate decides, so a repaired or a new leak shows before the month average moves', () => {
  const pace = computePace({
    project: project(24 * 10 * 60),
    operations: hourlyWakes(45, 24),
    nowMs: at('02T00:00'),
  });
  assert.ok(pace.monthAverage < 80);
  assert.equal(pace.verdict, 'runs-out');
  assert.match(describePace(pace), /act today/);
});

test('asks for action between four fifths of the allowance and all of it', () => {
  const pace = computePace({
    project: project(24 * 29 * 60),
    operations: hourlyWakes(29, 24),
    nowMs: at('02T00:00'),
  });
  assert.ok(pace.recentRate > 80 && pace.recentRate < 100);
  assert.equal(pace.verdict, 'act');
});

test('falls back to the month average when the listing is too short, and refuses to guess a period', () => {
  const pace = computePace({
    project: project(24 * 20 * 60),
    operations: [operation('start_compute', '01T23:50')],
    nowMs: at('02T00:00'),
  });
  assert.equal(pace.recentRate, null);
  assert.equal(pace.verdict, 'ok');
  assert.throws(
    () => computePace({ project: {}, operations: [], nowMs: 0 }),
    /no consumption period/,
  );
});

test('takes the project from the command line only', () => {
  assert.deepEqual(readArguments(['some-project']), { projectId: 'some-project', allowance: 100 });
  assert.deepEqual(readArguments(['some-project', '--allowance', '50']), {
    projectId: 'some-project',
    allowance: 50,
  });
  for (const bad of [[], ['--allowance', '5'], ['p', '--allowance'], ['p', '--other', '5']]) {
    assert.throws(() => readArguments(bad), /usage/);
  }
});
