import assert from 'node:assert/strict';
import test from 'node:test';

import { validateRender } from './check-agent-context-indexes.mjs';

const BANNER = { $generated: 'GENERATED FILE' };
const INDEXES = { 'dependency-graph.json': { ...BANNER, typescript: {} } };
const SHARD = 'knowledge-graph/files/root.jsonl';
const MANIFEST = 'knowledge-graph/manifest.json';

function shard(...records) {
  return `${[BANNER, ...records].map((record) => JSON.stringify(record)).join('\n')}\n`;
}

function render({ manifest = {}, files = {} } = {}) {
  const graph = {
    [SHARD]: shard({ path: 'a', imports: ['b'] }, { path: 'tools/runs/', folded: 2 }),
    'knowledge-graph/units.json': `${JSON.stringify({ ...BANNER, units: [] })}\n`,
    ...files,
  };
  const listed = Object.keys(graph).concat(MANIFEST);
  graph[MANIFEST] = JSON.stringify({
    ...BANNER,
    trackedFiles: 3,
    shards: [SHARD],
    files: listed,
    ...manifest,
  });
  return graph;
}

const TRACKED = ['a', 'tools/runs/x.json', 'tools/runs/y.json'];

function problems(graphFiles, extra = {}) {
  return validateRender({ indexes: INDEXES, graphFiles, tracked: TRACKED, ...extra });
}

test('a complete render that covers every tracked file is valid', () => {
  assert.deepEqual(problems(render()), []);
});

test('a committed copy of the render fails', () => {
  assert.deepEqual(
    problems(render(), { committed: [`docs/agent-context/generated/${MANIFEST}`] }),
    [
      `docs/agent-context/generated/${MANIFEST} is tracked; the render is not committed (E39): git rm --cached it`,
    ],
  );
});

test('a tracked file missing from every shard fails', () => {
  const graph = render({
    files: { [SHARD]: shard({ path: 'z', imports: ['b'] }, { path: 'tools/runs/', folded: 2 }) },
  });
  assert.deepEqual(problems(graph), [
    'shard records name paths git does not track: z',
    'tracked files are in no shard record: a',
  ]);
});

test('a folded count that disagrees with the files git lists in its directory fails', () => {
  const graph = render({
    files: { [SHARD]: shard({ path: 'a', imports: ['b'] }, { path: 'tools/runs/', folded: 3 }) },
  });
  assert.deepEqual(problems(graph), [
    'tools/runs/ folds 3 files, git lists 2 there outside other records',
  ]);
  const stray = render({
    files: {
      [SHARD]: shard(
        { path: 'a', imports: ['b'] },
        { path: 'tools/runs/', folded: 2 },
        { path: 'gone/', folded: 1 },
      ),
    },
  });
  assert.deepEqual(problems(stray), ['gone/ folds 1 files, git lists none there']);
});

test('a render in which no record resolves an import fails', () => {
  const graph = render({
    files: { [SHARD]: shard({ path: 'a' }, { path: 'tools/runs/', folded: 2 }) },
  });
  assert.deepEqual(problems(graph), [
    'no shard record resolves an import; the source parser or resolver is broken',
  ]);
});

test('a manifest whose count disagrees with git fails', () => {
  assert.deepEqual(problems(render({ manifest: { trackedFiles: 4 } })), [
    'manifest counts 4 tracked files, git lists 3',
  ]);
});

test('a file listed but not rendered, or rendered but not listed, fails', () => {
  const graph = render();
  graph[MANIFEST] = JSON.stringify({
    ...JSON.parse(graph[MANIFEST]),
    files: [MANIFEST, SHARD, 'knowledge-graph/gone.json'],
  });
  assert.deepEqual(problems(graph), [
    'knowledge-graph/units.json is rendered but the manifest does not list it',
    'knowledge-graph/gone.json is listed in the manifest but not rendered',
  ]);
});

test('a shard line that does not parse, lacks a path or repeats one fails', () => {
  const graph = render({
    files: {
      [SHARD]: `${shard({ path: 'a', imports: ['b'] }, { path: 'a' }, { role: 'x' })}{oops\n`,
    },
  });
  const found = problems(graph);
  assert.ok(found.includes('a appears in more than one record'));
  assert.ok(found.includes(`${SHARD} line 4 has no path`));
  assert.ok(found.some((problem) => problem.startsWith(`${SHARD} line 5 does not parse`)));
});

test('an index without its banner fails', () => {
  const found = validateRender({
    indexes: { 'module-summaries.json': { units: [] } },
    graphFiles: render(),
    tracked: TRACKED,
  });
  assert.deepEqual(found, [
    'module-summaries.json has no $generated banner',
    'module-summaries.json is empty',
  ]);
});
