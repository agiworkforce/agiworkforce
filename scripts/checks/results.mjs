// What `pnpm checks` remembers about a commit, and how it is read back: which
// lanes still have to run, the verdict, and the text a merge note carries. All
// of it is pure except load and save.
import fs from 'node:fs';
import path from 'node:path';

const VERSION = 1;

export function recordPath(stateRoot, commit) {
  return path.join(stateRoot, 'results', `${commit}.json`);
}

export function loadRecord(stateRoot, commit) {
  try {
    const record = JSON.parse(fs.readFileSync(recordPath(stateRoot, commit), 'utf8'));
    return record.version === VERSION && record.commit === commit ? record : null;
  } catch {
    return null;
  }
}

export function saveRecord(stateRoot, record) {
  const file = recordPath(stateRoot, record.commit);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.${process.pid}`, `${JSON.stringify(record, null, 2)}\n`);
  fs.renameSync(`${file}.${process.pid}`, file);
  return file;
}

/** A merge commit has another name than the branch it took in, but often the same files. */
export function findRecordByTree(stateRoot, tree) {
  const folder = path.join(stateRoot, 'results');
  if (!fs.existsSync(folder)) return null;
  const records = fs
    .readdirSync(folder)
    .filter((file) => file.endsWith('.json'))
    .map((file) => loadRecord(stateRoot, file.slice(0, -'.json'.length)))
    .filter((record) => record?.tree === tree)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return records[0] ?? null;
}

/**
 * Sorts every lane into: wanted (this machine can run it and the plan selects
 * it), skipped (selected, but this machine cannot), replaced (only speaks to
 * GitHub) and untouched (the change does not reach it).
 */
export function sortLanes(lanes, replaced) {
  const sorted = { wanted: [], skipped: [], replaced: [], untouched: [] };
  for (const lane of lanes) {
    if (lane.planning) continue;
    if (replaced[lane.id]) sorted.replaced.push({ id: lane.id, why: replaced[lane.id] });
    else if (!lane.selected) sorted.untouched.push({ id: lane.id, why: lane.selection });
    else if (!lane.supported) sorted.skipped.push({ id: lane.id, why: lane.reasons[0] });
    else sorted.wanted.push(lane);
  }
  return sorted;
}

/** A pass counts again for the same commit when it covered at least what is asked now. */
export function covers(previous, { scope, base }) {
  if (previous?.result !== 'passed') return false;
  return previous.scope === 'all' || (previous.scope === scope && previous.base === base);
}

/**
 * The record of a run that starts. `again` names the lanes it will run: what they had is dropped
 * first, so a lane that never gets its turn does not keep the result of an earlier run.
 */
export function mergeRecord(previous, { commit, tree, plan, machine, lanes, at, again = [] }) {
  const kept = Object.entries(previous?.lanes ?? {}).filter(([id]) => !again.includes(id));
  return {
    version: VERSION,
    commit,
    tree,
    updatedAt: at,
    machine,
    plan,
    lanes: { ...Object.fromEntries(kept), ...lanes },
  };
}

/** Where a commit stands: each wanted lane passed, failed, or was never run for this plan. */
export function standing(record) {
  const rows = record.plan.wanted.map((id) => {
    const lane = record.lanes[id];
    if (!lane) return { id, state: 'not run' };
    if (lane.result === 'passed' && !covers(lane, record.plan)) return { id, state: 'not run' };
    return { id, state: lane.result, lane };
  });
  const passed = rows.filter((row) => row.state === 'passed').length;
  return { rows, passed, green: rows.length > 0 && passed === rows.length };
}

function table(rows) {
  const width = Math.max(4, ...rows.map(([id]) => id.length));
  return rows
    .map(([id, state, minutes, rest]) =>
      `${id.padEnd(width)}  ${state.padEnd(8)} ${minutes.padStart(6)}  ${rest}`.trimEnd(),
    )
    .join('\n');
}

/**
 * Why a result does not speak for a merge into the base as it is now, or ''. A commit that is on
 * the base already has nothing left to merge.
 */
export function outdated(plan, { baseRef, mergeBase, onBase, behind }) {
  if (onBase) return '';
  if (behind)
    return `origin/${baseRef} has commits this one lacks; bring the branch up to date, commit and run pnpm checks again`;
  if (plan.scope === 'change' && plan.base !== mergeBase)
    return `the lanes were chosen against ${plan.base.slice(0, 12)}, and this commit leaves origin/${baseRef} at ${mergeBase.slice(0, 12)}; run pnpm checks again`;
  return '';
}

/** The short text for the terminal and for the pull request. */
export function report(record, { sameFilesAs = null, stale = '' } = {}) {
  const { plan } = record;
  const { rows, passed, green } = standing(record);
  const lines = [
    `Checks of ${record.commit}${sameFilesAs ? ` (the same files as ${sameFilesAs})` : ''}`,
    `${record.machine}, ${record.updatedAt}, ${plan.scope === 'change' ? `the lanes this change touches against ${plan.base.slice(0, 12)}` : 'every lane'}`,
    '',
    table([
      ['lane', 'result', 'min', 'failed at'],
      ...rows.map(({ id, state, lane }) => [
        id,
        state,
        lane ? lane.minutes.toFixed(1) : '',
        lane?.failingStep ?? '',
      ]),
    ]),
  ];
  const failed = rows.filter((row) => row.lane && row.state !== 'passed');
  if (failed.length)
    lines.push('', 'Logs of what failed:', ...failed.map((row) => `  ${row.lane.log}`));
  if (plan.skipped.length)
    lines.push(
      '',
      'NOT CHECKED, this machine cannot run:',
      ...plan.skipped.map(({ id, why }) => `  ${id}: ${why}`),
    );
  if (plan.untouched.length)
    lines.push('', `Not touched by this change: ${plan.untouched.map(({ id }) => id).join(', ')}`);
  lines.push(
    '',
    rows.length === 0
      ? 'Nothing was checked: the change touches no lane this machine can run.'
      : `${green && !stale ? 'GREEN' : 'NOT GREEN'}: ${passed} of ${rows.length} lanes passed` +
          (plan.skipped.length ? `, ${plan.skipped.length} not checked on this machine` : ''),
  );
  if (stale) lines.push(`NOT UP TO DATE: ${stale}.`);
  return lines.join('\n');
}
