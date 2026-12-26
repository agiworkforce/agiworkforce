import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CELL_STATES,
  CONCEPT_REGISTRY_PATH,
  FEATURE_REGISTRY_PATH,
  MAP_PATH,
  MATRIX_PATH,
  MODEL_CATALOG_PATH,
  RENDERED_PATH,
  REPO_ROOT,
  collectViolations,
  declaredMaturity,
  mountReachesEntry,
  readMaturities,
  readSurfaces,
  renderMatrix,
} from './check-surface-feature-matrix.mjs';
import {
  LEDGER_PATH,
  STATE_LABELS,
  countStates,
  deriveCell,
  generate,
  ledgerContradiction,
  ledgerRollup,
  verificationFor,
  withLedgerJudgement,
} from './generate-surface-feature-matrix.mjs';

const roots = [];

function write(root, relativePath, contents) {
  const absolute = path.join(root, relativePath);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, contents);
}

function writePage(root, relativePath, script) {
  write(root, relativePath, `<script type="module" src="${script}"></script>\n`);
}

const SURFACES = ['web', 'cli'];
const ENTRY = 'apps/web/features/chat/ChatPage.tsx';
const MOUNT = 'apps/web/features/chat/index.ts';
const WORKFLOW = '.github/workflows/deploy-production.yml';
const BRANCH_WORK = 'docs/work/branches.md';
const SWITCH = 'packages/contracts/types/src/release.ts';
const SPEC = 'docs/specs/composer/README.md';
const REGISTRY = { work: { label: 'Work', maturity: 'beta' } };

function ledgerItem(id, cells) {
  return { id, section: 1, text: id, criterion: id, rollup: 'done', cells };
}

const LEDGER = [
  ledgerItem('S1.01', { web: { s: 'done' }, cli: { s: 'n/a', why: 'No composer.' } }),
  ledgerItem('S1.02', { web: { s: 'missing' }, cli: { s: 'n/a', why: 'No composer.' } }),
];

function baseMap(overrides = {}) {
  return {
    why: 'Where each feature lives.',
    reviewedOn: '2026-12-26',
    branchWork: BRANCH_WORK,
    surfaceNotes: { web: 'The web application.', cli: 'The command line.' },
    releaseWorkflows: { web: WORKFLOW, cli: null },
    groups: [{ id: 'core', title: 'Core' }],
    features: [
      {
        id: 'chat',
        label: 'Chat',
        group: 'core',
        featureId: 'work',
        ledgerItems: ['S1.01', 'S1.02'],
        surfaces: {
          web: { reach: { via: 'import', entry: ENTRY, mount: MOUNT } },
          cli: { absent: 'The terminal has no composer.' },
        },
      },
    ],
    ...overrides,
  };
}

function scaffold(map, { stale, mountSource, ledger = LEDGER, records = [] } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'surface-matrix-'));
  roots.push(root);
  write(root, CONCEPT_REGISTRY_PATH, JSON.stringify({ originSurfaces: SURFACES }, null, 2));
  write(root, FEATURE_REGISTRY_PATH, JSON.stringify({ features: REGISTRY }, null, 2));
  write(
    root,
    MODEL_CATALOG_PATH,
    "export const FEATURE_MATURITIES = [\n  'experimental',\n  'beta',\n  'general_availability',\n  'deprecated',\n] as const;\n",
  );
  write(root, WORKFLOW, 'name: deploy\n');
  write(root, BRANCH_WORK, '# Branches\n');
  write(root, SWITCH, "export const COMPOSER_RELEASE:\n  ReleaseState = 'coming_soon';\n");
  write(root, SPEC, '# Composer\n\nPhase 3 adds `agi chat`, a composer\nin the terminal.\n');
  write(root, ENTRY, 'export function ChatPage() {}\n');
  write(root, MOUNT, mountSource ?? "export { ChatPage } from './ChatPage';\n");
  write(root, LEDGER_PATH, `${ledger.map((item) => JSON.stringify(item)).join('\n')}\n`);
  if (records.length > 0) {
    write(
      root,
      'audit/ledger/verification-records.jsonl',
      `${records.map((record) => JSON.stringify(record)).join('\n')}\n`,
    );
  }
  write(root, MAP_PATH, JSON.stringify(map, null, 2));
  const fresh = generate(root);
  write(root, MATRIX_PATH, stale?.json ?? fresh.json);
  write(root, RENDERED_PATH, stale?.markdown ?? fresh.markdown);
  return root;
}

function acknowledged(map, surface, kind) {
  map.features[0].ledgerDisagreements = {
    [surface]: { kind, reason: 'Needs a code-reading pass.' },
  };
  return map;
}

const rollup = (counts) => ({
  items: 0,
  done: 0,
  partial: 0,
  missing: 0,
  'n/a': 0,
  unverified: 0,
  ...counts,
});

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('a map whose present cells are reached passes', () => {
  assert.deepEqual(collectViolations(scaffold(baseMap())), []);
});

test('a mount that does not reach its entry fails', () => {
  const violations = collectViolations(
    scaffold(baseMap(), { mountSource: "export { Other } from './Other';\n" }),
  );
  assert.equal(violations.length, 1);
  assert.match(violations[0], /does not import/);
});

test('a state written into the evidence fails, because the state is derived', () => {
  const map = baseMap();
  map.features[0].surfaces.cli = { state: 'absent', absent: 'No composer.' };
  const violations = collectViolations(scaffold(map));
  assert.ok(
    violations.some((violation) => /exactly one of reach, absent, settledBy/.test(violation)),
  );
});

test('a maturity word written as a cell state fails', () => {
  const map = baseMap();
  map.features[0].surfaces.cli = { state: 'general_availability', reach: { entry: ENTRY } };
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /a maturity word/.test(violation)));
});

test('a reach with only one path fails', () => {
  const map = baseMap();
  map.features[0].surfaces.web = { reach: { via: 'import', entry: ENTRY } };
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /carries no mount/.test(violation)));
});

test('a directory as an entry point fails, because a directory is not an entry point', () => {
  const map = baseMap();
  map.features[0].surfaces.web.reach.entry = 'apps/web/features/chat';
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /A directory is not an entry\s+point/.test(violation)));
});

test('naming the same file as entry and mount fails', () => {
  const map = baseMap();
  map.features[0].surfaces.web.reach.mount = ENTRY;
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /reaches nothing/.test(violation)));
});

test('a partial cell that does not name what is missing fails', () => {
  const map = baseMap();
  map.features[0].surfaces.web.reach.missing = '';
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /carries no missing/.test(violation)));
});

test('a surface that says nothing about a release workflow fails', () => {
  const map = baseMap();
  delete map.releaseWorkflows.cli;
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /Never whether it has run/.test(violation)));
});

test('a release workflow path that is gone fails', () => {
  const map = baseMap({ releaseWorkflows: { web: '.github/workflows/gone.yml', cli: null } });
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /which is gone/.test(violation)));
});

test('a row that declares its own maturity fails', () => {
  const map = baseMap();
  map.features[0].maturity = 'general_availability';
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /Maturity comes from/.test(violation)));
});

test('a registry feature no row names fails', () => {
  const map = baseMap();
  map.features[0].featureId = null;
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /the feature registry has "work"/.test(violation)));
});

test('an unverified cell with no way to settle it fails', () => {
  const map = baseMap();
  map.features[0].surfaces.cli = { settledBy: '' };
  const violations = collectViolations(scaffold(map));
  assert.ok(violations.some((violation) => /carries no settledBy/.test(violation)));
});

test('a row that names no ledger item, or one the ledger lacks, fails', () => {
  const empty = baseMap();
  empty.features[0].ledgerItems = [];
  assert.ok(collectViolations(scaffold(empty)).some((v) => /names no ledger item/.test(v)));

  const ghost = baseMap();
  ghost.features[0].ledgerItems = ['S1.01', 'S9.99'];
  assert.ok(collectViolations(scaffold(ghost)).some((v) => /ledger item "S9.99"/.test(v)));
});

test('a code-bearing cell the ledger gives no support is a disagreement until acknowledged', () => {
  const ledger = [
    ledgerItem('S1.01', { web: { s: 'missing' }, cli: { s: 'n/a' } }),
    ledgerItem('S1.02', { web: { s: 'n/a' }, cli: { s: 'n/a' } }),
  ];
  const violations = collectViolations(scaffold(baseMap(), { ledger }));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /on web: the cell reads present and the ledger contradicts it/);

  const map = acknowledged(baseMap(), 'web', 'ledger-has-no-support');
  assert.deepEqual(collectViolations(scaffold(map, { ledger })), []);
});

test('an absent cell with a criterion done in the ledger is a disagreement until acknowledged', () => {
  const ledger = [
    ledgerItem('S1.01', { web: { s: 'done' }, cli: { s: 'done' } }),
    ledgerItem('S1.02', { web: { s: 'done' }, cli: { s: 'missing' } }),
  ];
  const violations = collectViolations(scaffold(baseMap(), { ledger }));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /on cli: the cell reads absent .*ledger-says-present/);
});

test('an acknowledgement the ledger no longer needs fails', () => {
  const map = acknowledged(baseMap(), 'web', 'ledger-has-no-support');
  const violations = collectViolations(scaffold(map));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /acknowledges a "ledger-has-no-support" disagreement/);
});

test('a committed matrix that differs from a fresh render fails', () => {
  const fresh = generate(scaffold(baseMap()));
  const violations = collectViolations(
    scaffold(baseMap(), { stale: { json: fresh.json.replace('"Chat"', '"Talk"') } }),
  );
  assert.equal(violations.length, 1);
  assert.match(violations[0], new RegExp(`${MATRIX_PATH} differs from a fresh render`));
});

test('a stale rendered document fails', () => {
  const violations = collectViolations(scaffold(baseMap(), { stale: { markdown: '# stale\n' } }));
  assert.equal(violations.length, 1);
  assert.match(violations[0], new RegExp(`${RENDERED_PATH} differs from a fresh render`));
});

test('the state of a cell comes from its evidence and nothing else', () => {
  assert.equal(deriveCell({ reach: { via: 'import', entry: 'a', mount: 'b' } }).state, 'present');
  assert.equal(
    deriveCell({ reach: { via: 'import', entry: 'a', mount: 'b', missing: 'x' } }).state,
    'partial',
  );
  assert.deepEqual(deriveCell({ absent: 'why' }), { state: 'absent', why: 'why' });
  assert.deepEqual(deriveCell({ settledBy: 'a spec' }), {
    state: 'unverified',
    settledBy: 'a spec',
  });
  assert.deepEqual(deriveCell({}), {});
});

test('the ledger rollup counts only the items that have a cell on the surface', () => {
  const ledger = new Map(LEDGER.map((item) => [item.id, item]));
  assert.deepEqual(
    ledgerRollup(['S1.01', 'S1.02', 'S9.99'], ledger, 'web'),
    rollup({ items: 2, done: 1, missing: 1 }),
  );
  assert.equal(ledgerRollup(['S1.01'], ledger, 'mobile').items, 0);
});

test('only a cell the ledger positively contradicts is a contradiction', () => {
  const none = 'ledger-has-no-support';
  assert.equal(ledgerContradiction('present', rollup({ items: 2, 'n/a': 2 })), none);
  assert.equal(ledgerContradiction('partial', rollup({ items: 2, missing: 2 })), none);
  assert.equal(
    ledgerContradiction('present', rollup({ items: 2, missing: 1, unverified: 1 })),
    null,
  );
  assert.equal(ledgerContradiction('present', rollup({ items: 2, done: 1, missing: 1 })), null);
  assert.equal(
    ledgerContradiction('absent', rollup({ items: 2, done: 1, missing: 1 })),
    'ledger-says-present',
  );
  assert.equal(ledgerContradiction('absent', rollup({ items: 2, missing: 2 })), null);
  assert.equal(ledgerContradiction('unverified', rollup({ items: 2, done: 2 })), null);
  assert.equal(ledgerContradiction('present', rollup()), null);
});

test('verification joins a cell through a ledger item on the same surface, newest first', () => {
  const record = (id, surface, testedOn, outcome, build) => ({
    id,
    surface,
    tested_on: testedOn,
    outcome,
    build_tested: build.repeat(40),
  });
  const records = [
    record('S1.01', 'web', '2026-11-01', 'fail', 'a'),
    record('S1.02', 'web', '2026-11-20', 'pass', 'b'),
    record('S1.01', 'cli', '2026-11-25', 'pass', 'c'),
    record('test:apps/web/x.test.ts', 'web', '2026-11-26', 'pass', 'd'),
  ];
  const joined = verificationFor(['S1.01', 'S1.02'], records, 'web');
  assert.equal(joined.records, 2);
  assert.deepEqual(joined.latest, {
    outcome: 'pass',
    testedOn: '2026-11-20',
    buildTested: 'b'.repeat(40),
  });
  assert.equal(verificationFor(['S1.01'], records, 'mobile'), null);
});

test('a verification record reaches the committed matrix and its evidence line', () => {
  const records = [
    {
      id: 'S1.01',
      surface: 'web',
      tested_on: '2026-11-20',
      outcome: 'pass',
      build_tested: 'b'.repeat(40),
    },
  ];
  const root = scaffold(baseMap(), { records });
  const { matrix, markdown } = generate(root);
  assert.equal(matrix.features[0].cells.web.verification.latest.outcome, 'pass');
  assert.equal(matrix.features[0].cells.cli.verification, null);
  assert.match(markdown, /Verified: pass on 2026-11-20 at bbbbbbbbbb\./);
  assert.match(markdown, /Verified: no record\./);
  assert.deepEqual(collectViolations(root), []);
});

test('the rendered document says what it does not say, and never claims a release ran', () => {
  const { matrix } = generate(scaffold(baseMap()));
  const rendered = renderMatrix(matrix, SURFACES, REGISTRY);
  assert.match(rendered, /## What this matrix does not say/);
  assert.match(rendered, /Presence in the tree is not availability to a user/);
  assert.match(rendered, /Whether it has ever run is not in this tree/);
  assert.match(rendered, /no release workflow for this surface exists in the tree/);
  assert.doesNotMatch(rendered, /\bGA\b/);
});

test('a row outside the registry shows no maturity rather than guessing one', () => {
  assert.equal(declaredMaturity(REGISTRY, 'work'), 'beta');
  assert.equal(declaredMaturity(REGISTRY, null), 'not in the feature registry');
  assert.equal(declaredMaturity(REGISTRY, 'ghost'), 'not in the feature registry');
});

test('each mount relation is decided from the two files', () => {
  const root = scaffold(baseMap());
  assert.equal(
    mountReachesEntry({ repoRoot: root, entry: ENTRY, mount: MOUNT, via: 'import' }),
    true,
  );
  assert.equal(
    mountReachesEntry({ repoRoot: root, entry: ENTRY, mount: MOUNT, via: 'route' }),
    false,
  );
  assert.equal(
    mountReachesEntry({ repoRoot: root, entry: ENTRY, mount: MOUNT, via: 'module' }),
    false,
  );
});

test('the vocabularies are read from the tree, not restated here', () => {
  assert.equal(readSurfaces(REPO_ROOT).includes('api'), true);
  assert.deepEqual(readMaturities(REPO_ROOT), [
    'experimental',
    'beta',
    'general_availability',
    'deprecated',
  ]);
});

const stateOf = (root, surface) => generate(root).matrix.features[0].cells[surface].state;

const switchedOff = (offAs) => {
  const map = baseMap();
  Object.assign(map.features[0].surfaces.web.reach, { switch: SWITCH, offAs });
  return map;
};

const planned = (plan) => {
  const map = baseMap();
  map.features[0].surfaces.cli = {
    planned: {
      document: SPEC,
      names: '`agi chat`, a composer in the',
      why: 'Nothing yet.',
      ...plan,
    },
  };
  return map;
};

test('every state has a label and a list of what its cell owes', () => {
  assert.deepEqual(Object.keys(CELL_STATES).sort(), Object.keys(STATE_LABELS).sort());
});

test('a cell behind a switch reads switched off and names the switch', () => {
  const root = scaffold(switchedOff("COMPOSER_RELEASE: ReleaseState = 'coming_soon'"));
  assert.deepEqual(collectViolations(root), []);
  assert.equal(stateOf(root, 'web'), 'switched_off');
  const { markdown } = generate(root);
  assert.match(markdown, /\| Chat \| beta \| Switched off \|/);
  assert.match(markdown, /switched off\. .*Off in `packages\/contracts\/types\/src\/release\.ts`/);
});

test('a switched-off cell fails the day its switch no longer reads off', () => {
  const violations = collectViolations(scaffold(switchedOff("COMPOSER_RELEASE = 'released'")));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /no longer reads/);
});

test('a switched-off cell with a missing switch file, or none named, fails', () => {
  const gone = switchedOff('off');
  gone.features[0].surfaces.web.reach.switch = 'packages/gone.ts';
  assert.ok(
    collectViolations(scaffold(gone)).some((v) => /switch "packages\/gone.ts" is not/.test(v)),
  );

  const unnamed = switchedOff('off');
  delete unnamed.features[0].surfaces.web.reach.switch;
  assert.ok(collectViolations(scaffold(unnamed)).some((v) => /carries no switch/.test(v)));
});

test('a misspelled reach key fails instead of reading as present', () => {
  const map = baseMap();
  map.features[0].surfaces.web.reach.swtich = SWITCH;
  const violations = collectViolations(scaffold(map));
  assert.equal(violations.length, 1);
  assert.match(violations[0], /reach holds \["swtich"\]/);
});

test('code under roots the shipped app never loads reads internal only', () => {
  const root = scaffold(baseMap({ internalRoots: { web: ['apps/web/features/'] } }));
  assert.deepEqual(collectViolations(root), []);
  assert.equal(stateOf(root, 'web'), 'internal_only');
  assert.match(generate(root).markdown, /internal only\. .*The shipped app never loads it\./);
});

test('an entry that shipped code mounts is not internal, and a bad internal root fails', () => {
  const reach = { via: 'import', entry: 'old/lib/a.ts', mount: 'shell/main.ts' };
  assert.equal(deriveCell({ reach }, ['old/']).state, 'present');

  const violations = collectViolations(
    scaffold(baseMap({ internalRoots: { web: ['apps/gone/'], tv: ['apps/web/'] } })),
  );
  assert.ok(violations.some((violation) => /"apps\/gone\/" is not a directory/.test(violation)));
  assert.ok(violations.some((violation) => /internalRoots names "tv"/.test(violation)));
});

test('a planned cell names a document that names the work', () => {
  const root = scaffold(planned());
  assert.deepEqual(collectViolations(root), []);
  assert.equal(stateOf(root, 'cli'), 'planned');
  assert.match(generate(root).markdown, /planned\. Nothing yet\. Named in `docs\/specs/);
});

test('a planned cell fails when its document is gone, silent or not a plan', () => {
  const only = (plan) => {
    const violations = collectViolations(scaffold(planned(plan)));
    assert.equal(violations.length, 1);
    return violations[0];
  };
  assert.match(only({ document: 'docs/specs/gone.md' }), /which is gone/);
  assert.match(only({ names: 'agi paint' }), /does not name the work/);
  assert.match(only({ document: BRANCH_WORK }), /is not under/);
  assert.match(only({ document: RENDERED_PATH }), /names this matrix/);
  assert.match(only({ why: '' }), /carries no why/);
});

test('an absent cell reads not applicable only when the ledger says so for every criterion', () => {
  assert.equal(stateOf(scaffold(baseMap()), 'cli'), 'not_applicable');

  const missing = [
    ledgerItem('S1.01', { web: { s: 'done' }, cli: { s: 'n/a' } }),
    ledgerItem('S1.02', { web: { s: 'done' }, cli: { s: 'missing' } }),
  ];
  assert.equal(stateOf(scaffold(baseMap(), { ledger: missing }), 'cli'), 'absent');

  const absent = { state: 'absent', why: 'No composer.' };
  assert.equal(withLedgerJudgement(absent, rollup()).state, 'absent');
  const present = { state: 'present' };
  assert.equal(withLedgerJudgement(present, rollup({ items: 1, 'n/a': 1 })).state, 'present');
});

test('a person can say a feature does not apply where the ledger is mixed', () => {
  const map = baseMap();
  map.features[0].surfaces.cli = { notApplicable: 'A terminal has no composer.' };
  const ledger = [
    ledgerItem('S1.01', { web: { s: 'done' }, cli: { s: 'n/a' } }),
    ledgerItem('S1.02', { web: { s: 'done' }, cli: { s: 'missing' } }),
  ];
  const root = scaffold(map, { ledger });
  assert.deepEqual(collectViolations(root), []);
  assert.equal(stateOf(root, 'cli'), 'not_applicable');

  map.features[0].surfaces.cli = { notApplicable: ' ' };
  assert.ok(collectViolations(scaffold(map, { ledger })).some((v) => /carries no why/.test(v)));
});

test('the new states answer to the ledger as code or as no code', () => {
  for (const state of ['switched_off', 'internal_only']) {
    assert.equal(
      ledgerContradiction(state, rollup({ items: 1, missing: 1 })),
      'ledger-has-no-support',
    );
  }
  for (const state of ['planned', 'not_applicable']) {
    assert.equal(ledgerContradiction(state, rollup({ items: 1, done: 1 })), 'ledger-says-present');
  }
});

test('the page counts each state per surface', () => {
  const { matrix, markdown } = generate(scaffold(baseMap()));
  const counts = countStates(matrix.features, SURFACES);
  assert.deepEqual(counts.present, { web: 1, cli: 0 });
  assert.deepEqual(counts.not_applicable, { web: 0, cli: 1 });
  assert.match(markdown, /\| Present \| 1 \| 0 \| 1 \|/);
});

test('the page carries the date of the map and links the branch document', () => {
  const { markdown } = generate(scaffold(baseMap()));
  assert.match(markdown, /Last updated: 2026-12-26/);
  assert.match(markdown, /\[branches\.md\]\(\.\.\/work\/branches\.md\)/);

  const violations = collectViolations(
    scaffold(baseMap({ reviewedOn: 'today', branchWork: 'docs/work/gone.md' })),
  );
  assert.ok(violations.some((violation) => /reviewedOn is not a date/.test(violation)));
  assert.ok(violations.some((violation) => /branchWork "docs\/work\/gone.md"/.test(violation)));
});

test('a row the ledger does not describe says so instead of borrowing criteria', () => {
  const map = baseMap();
  map.features[0].ledgerItems = [];
  map.features[0].ledgerGap = 'No criterion describes this window.';
  assert.deepEqual(collectViolations(scaffold(map)), []);

  map.features[0].ledgerItems = ['S1.01'];
  assert.ok(collectViolations(scaffold(map)).some((v) => /it stands alone/.test(v)));
});

test('a crate-private module and an extension page script are mounts', () => {
  const root = scaffold(baseMap());
  write(root, 'cli/src/lib.rs', 'pub(crate) mod approval;\n// mod other;\n');
  writePage(root, 'ext/src/options.html', './options.js');
  const reaches = (entry, mount, via) => mountReachesEntry({ repoRoot: root, entry, mount, via });
  assert.equal(reaches('cli/src/approval.rs', 'cli/src/lib.rs', 'module'), true);
  assert.equal(reaches('cli/src/other.rs', 'cli/src/lib.rs', 'module'), false);
  assert.equal(reaches('ext/src/options.ts', 'ext/src/options.html', 'script'), true);
  assert.equal(reaches('ext/src/popup.ts', 'ext/src/options.html', 'script'), false);
});
