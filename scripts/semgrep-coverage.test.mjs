import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, URL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { parse } from 'yaml';
import {
  VERIFIED_STRUCTURAL_SEMGREP,
  qualifyInternalCoverage,
  structuralRules,
  warningIdentity,
} from './lib/semgrep-coverage.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCE = 'apps/web/lib/hooks/useChatStream.ts';
const PYTHON_SOURCE = 'knowledge-base/tools/04_build_indexes.py';
const RULE = 'fixture.taint.sinks';
const VERSION = 'fixture-engine';
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const rule = () => ({
  id: RULE,
  mode: 'taint',
  languages: ['js', 'ts'],
  'pattern-sources': [{ pattern: 'source(...)' }],
  'pattern-sinks': [
    { patterns: [{ pattern: 'document.$METHOD($VALUE)' }] },
    { patterns: [{ pattern: '$ELEMENT.$METHOD($VALUE)' }] },
  ],
});

async function fixture(change = () => {}, behavior = 'complete', source = SOURCE) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-test-'));
  try {
    const cwd = path.join(directory, 'checkout');
    fs.mkdirSync(path.dirname(path.join(cwd, source)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, source), path.join(cwd, source));
    for (const argv of [
      ['init', '-q'],
      ['add', source],
      [
        '-c',
        'user.name=coverage fixture',
        '-c',
        'user.email=coverage-fixture@example.invalid',
        'commit',
        '-qm',
        'test: synthetic scanner coverage fixture',
      ],
    ]) {
      execFileSync('git', argv, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    }
    const bundle = { rules: [rule()] };
    const report = {
      version: VERSION,
      engine_requested: 'OSS',
      results: [],
      errors: [],
      skipped_rules: [],
      paths: { scanned: [source] },
      time: {
        fixpoint_timeouts: [
          {
            error_type: 'Fixpoint timeout',
            message: `[rules: 1, first: ${RULE}]`,
            location: { path: source, start: { line: 1 } },
          },
        ],
      },
    };
    const context = {
      version: VERSION,
      sourceBeforeAfterEqual: true,
      actualScannerExit: 0,
      head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim(),
      tree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd, encoding: 'utf8' }).trim(),
      sources: [
        {
          path: source,
          sha256: hash(fs.readFileSync(path.join(cwd, source))),
          bytes: fs.statSync(path.join(cwd, source)).size,
          symlink: false,
        },
      ],
    };
    const state = { bundle, report, context, cwd, matches: [] };
    change(state);
    const bundlePath = path.join(directory, 'bundle.json');
    const reportPath = path.join(directory, 'report.json');
    const contextPath = path.join(directory, 'context.json');
    fs.writeFileSync(bundlePath, JSON.stringify(bundle));
    fs.writeFileSync(reportPath, JSON.stringify(report));
    context.rulesSha256 ??= hash(fs.readFileSync(bundlePath));
    context.reportSha256 ??= hash(fs.readFileSync(reportPath));
    fs.writeFileSync(contextPath, JSON.stringify(context));
    const replayedRules = [];
    const execute = async (argv, options) => {
      if (options.timeoutMs !== undefined) {
        assert.ok(Number.isSafeInteger(options.timeoutMs));
        assert.ok(options.timeoutMs > 0 && options.timeoutMs <= 120_000);
      }
      if (argv[0] === '--version')
        return { code: 0, stdout: behavior === 'wrong-version' ? 'other-engine' : VERSION };
      if (behavior === 'execution-error') throw new Error('synthetic-private-scanner-message');
      if (!argv.includes('--disable-nosem')) {
        const original = JSON.parse(fs.readFileSync(argv[argv.indexOf('--config') + 1], 'utf8'));
        assert.equal(original.rules.length, 1);
        const replayed = original.rules[0];
        assert.deepEqual(
          replayed,
          bundle.rules.find((item) => item.id === replayed.id),
        );
        replayedRules.push(replayed.id);
        const output = argv[argv.indexOf('--output') + 1];
        const targets = argv.slice(argv.indexOf('--output') + 2);
        assert.equal(targets.length, 1);
        assert.equal(fs.realpathSync(targets[0]), fs.realpathSync(path.join(cwd, source)));
        assert.ok(argv.includes('--timeout=30'));
        assert.ok(argv.includes('--jobs=1'));
        const replay = {
          version: VERSION,
          engine_requested: 'OSS',
          results: [],
          errors: [],
          skipped_rules: [],
          paths: { scanned: targets },
          time: { rules: [replayed.id], fixpoint_timeouts: [] },
        };
        if (
          replayed.id === RULE &&
          (behavior === 'replay-warning' ||
            (report.time.fixpoint_timeouts[0]?.message.startsWith('[rules: 1,') &&
              !behavior.startsWith('replay-')))
        )
          replay.time.fixpoint_timeouts.push({
            error_type: 'Fixpoint timeout',
            message: `[rules: 1, first: ${RULE}]`,
            location: { path: targets[0], start: { line: 1 } },
          });
        if (behavior === 'replay-unknown-warning')
          replay.time.fixpoint_timeouts.push({
            error_type: 'unknown',
            message: `[rules: 1, first: ${replayed.id}]`,
            location: { path: targets[0], start: { line: 1 } },
          });
        if (behavior === 'replay-wrong-rule-warning')
          replay.time.fixpoint_timeouts.push({
            error_type: 'Fixpoint timeout',
            message: '[rules: 1, first: fixture.other.rule]',
            location: { path: targets[0], start: { line: 1 } },
          });
        if (behavior === 'replay-grouped-warning')
          replay.time.fixpoint_timeouts.push({
            error_type: 'Fixpoint timeout',
            message: `[rules: 2, first: ${replayed.id}]`,
            location: { path: targets[0], start: { line: 1 } },
          });
        if (behavior === 'replay-foreign-warning')
          replay.time.fixpoint_timeouts.push({
            error_type: 'Fixpoint timeout',
            message: `[rules: 1, first: ${replayed.id}]`,
            location: { path: 'another.ts', start: { line: 1 } },
          });
        if (behavior === 'replay-finding')
          replay.results.push({ path: targets[0], check_id: replayed.id, start: { line: 1 } });
        if (behavior === 'replay-wrong-version') replay.version = 'other-engine';
        if (behavior === 'replay-wrong-engine') replay.engine_requested = 'PRO';
        if (behavior === 'replay-missing-rule') replay.time.rules = [];
        if (behavior === 'replay-extra-rule') replay.time.rules.push('fixture.other.rule');
        if (behavior === 'replay-missing-target') replay.paths.scanned = [];
        if (behavior === 'replay-extra-target') replay.paths.scanned.push('another.ts');
        if (behavior === 'replay-parse-error') replay.errors.push({ type: 'Syntax error' });
        if (behavior === 'replay-skipped-rule') replay.skipped_rules.push({ rule_id: replayed.id });
        if (behavior === 'replay-source-drift') fs.appendFileSync(path.join(cwd, source), '\n');
        fs.writeFileSync(output, JSON.stringify(replay));
        return { code: behavior === 'replay-nonzero-exit' ? 2 : 0, stdout: '' };
      }
      assert.ok(argv.includes('--disable-nosem'));
      assert.ok(argv.includes('--time'));
      if (behavior === 'source-drift') fs.appendFileSync(path.join(cwd, source), '\n');
      const output = argv[argv.indexOf('--output') + 1];
      const targets = argv.slice(argv.indexOf('--output') + 2);
      const controls = targets.at(-1);
      const configured = JSON.parse(
        fs.readFileSync(argv[argv.indexOf('--config') + 1], 'utf8'),
      ).rules.map((item) => item.id);
      const results = [2, 3, 4, 5, 6].map((line) => ({
        path: controls,
        check_id: 'coverage-canary-0',
        start: { line },
      }));
      results.push({ path: controls, check_id: 'coverage-canary-1', start: { line: 9 } });
      const matches =
        behavior === 'potential-sink' ? ['coverage-source-0', 'coverage-sink-0'] : state.matches;
      for (const check_id of matches)
        results.push({ path: targets[0], check_id, start: { line: 2 } });
      const structural = {
        version: VERSION,
        results,
        errors: [],
        skipped_rules: [],
        paths: { scanned: targets },
        time: { rules: configured, fixpoint_timeouts: [] },
      };
      if (behavior === 'missing-control')
        structural.results = results.filter((match) => match.check_id !== 'coverage-canary-1');
      if (behavior === 'negative-receiver')
        structural.results.push({
          path: controls,
          check_id: 'coverage-canary-0',
          start: { line: 12 },
        });
      if (behavior === 'unknown-check')
        structural.results.push({
          path: targets[0],
          check_id: 'coverage-other',
          start: { line: 1 },
        });
      if (behavior === 'empty-targets') structural.paths.scanned = [];
      if (behavior === 'duplicate-target') structural.paths.scanned.push(targets[0]);
      if (behavior === 'parse-error') structural.errors.push({ type: 'Syntax error' });
      if (behavior === 'skipped-rule')
        structural.skipped_rules.push({ rule_id: 'coverage-sink-0' });
      if (behavior === 'missing-rule-timing') structural.time.rules.pop();
      if (behavior === 'structural-timeout')
        structural.time.fixpoint_timeouts.push({
          error_type: 'Fixpoint timeout',
          message: '[rules: 1, first: coverage-sink-0]',
          location: { path: targets[0], start: { line: 1 } },
        });
      fs.writeFileSync(
        output,
        behavior === 'invalid-json' ? 'synthetic-private-invalid-json' : JSON.stringify(structural),
      );
      return { code: behavior === 'nonzero-exit' ? 2 : 0, stdout: '' };
    };
    const result = await qualifyInternalCoverage({
      report,
      reportPath,
      bundlePath,
      contextPath,
      expectedVersion: VERSION,
      cwd,
      execute,
    });
    if (report.time.fixpoint_timeouts.some((warning) => warning.message.startsWith('[rules: 2,'))) {
      assert.deepEqual(
        replayedRules.sort(),
        bundle.rules
          .filter((item) => item.mode === 'taint')
          .map((item) => item.id)
          .sort(),
      );
    }
    return result;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test('a source-bound single-rule warning requires all whole sources and six calibrated canary matches', async () => {
  assert.deepEqual(await fixture(), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 1,
    convergedReplayPairs: 0,
  });
});

function complexSingleton({ bundle }) {
  const original = bundle.rules[0];
  original.options = { taint_unify_mvars: true };
  original['pattern-sinks'] = [
    {
      patterns: [
        { pattern: 'html($VALUE)' },
        {
          'metavariable-pattern': {
            metavariable: '$VALUE',
            language: 'generic',
            pattern: '<$TAG ...',
          },
        },
      ],
      requires: 'SOURCE and not CLEAN',
    },
  ];
  original['pattern-sources'] = [{ pattern: 'source(...)', label: 'SOURCE' }];
  original['pattern-sanitizers'] = [{ pattern: 'sanitize(...)' }];
}

test('a direct warning replays the complete original rule with options and labeled sinks unchanged', async () => {
  assert.deepEqual(await fixture(complexSingleton, 'replay-complete'), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 0,
    convergedReplayPairs: 1,
  });
});

const pythonSingleton = ({ bundle }) => {
  bundle.rules[0].languages = ['python'];
};
const languages =
  (...values) =>
  ({ bundle }) => {
    bundle.rules[0].languages = values;
  };

test('a Python singleton that converges with no finding on native replay qualifies', async () => {
  assert.deepEqual(await fixture(pythonSingleton, 'replay-complete', PYTHON_SOURCE), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 0,
    convergedReplayPairs: 1,
  });
});

test('a Python singleton that times out again on replay is refused, with no structural fallback', async () => {
  for (const behavior of ['replay-warning', 'complete'])
    await assert.rejects(
      fixture(pythonSingleton, behavior, PYTHON_SOURCE),
      new RegExp(
        `Replay-only singleton taint analysis did not converge\\. Rule "${RULE}", source "${PYTHON_SOURCE}"\\.$`,
      ),
    );
});

test('a Python singleton whose replay finds something is refused', async () => {
  await assert.rejects(
    fixture(pythonSingleton, 'replay-finding', PYTHON_SOURCE),
    /Singleton taint analysis is incomplete or has a finding\./,
  );
});

for (const [name, change, source] of [
  ['an unknown language', languages('ruby'), PYTHON_SOURCE],
  ['a Python and JavaScript mix', languages('python', 'js'), PYTHON_SOURCE],
  ['a generic taint rule', languages('generic'), PYTHON_SOURCE],
  ['a Python rule on a TypeScript source', pythonSingleton, SOURCE],
  [
    'a Python search rule',
    (state) => {
      pythonSingleton(state);
      state.bundle.rules[0].mode = 'search';
    },
    PYTHON_SOURCE,
  ],
]) {
  test(`a singleton diagnostic with ${name} is refused before any replay`, async () => {
    await assert.rejects(
      fixture(change, 'replay-complete', source),
      /Singleton diagnostic rule or engine is unsupported\.$/,
    );
  });
}

const structurallyQualified = {
  nativeWarnings: 1,
  structurallyQualifiedPairs: 1,
  convergedReplayPairs: 0,
};
const unresolved = `Internal warning has a potential sink and remains unresolved. Rule ${JSON.stringify(RULE)}, source ${JSON.stringify(SOURCE)}.`;
const withMatches =
  (...matches) =>
  (state) => {
    complexSingleton(state);
    state.matches.push(...matches);
  };
const cleanSource = (state) => {
  state.bundle.rules[0]['pattern-sources'].push({ pattern: 'clean(...)', label: 'CLEAN' });
};

test('a non-convergent rule with options, labels and one sink qualifies when its file has no sink', async () => {
  assert.deepEqual(await fixture(complexSingleton, 'replay-warning'), structurallyQualified);
});

test('a sink with no source in its file cannot produce a finding', async () => {
  assert.deepEqual(
    await fixture(withMatches('coverage-sink-0'), 'replay-warning'),
    structurallyQualified,
  );
});

test('a source with no sink in its file cannot produce a finding', async () => {
  assert.deepEqual(
    await fixture(withMatches('coverage-source-0'), 'replay-warning'),
    structurallyQualified,
  );
});

test('a sink whose required label no matched source supplies is unreachable', async () => {
  assert.deepEqual(
    await fixture((state) => {
      withMatches('coverage-source-1', 'coverage-sink-0')(state);
      cleanSource(state);
    }, 'replay-warning'),
    structurallyQualified,
  );
});

test('a reachable source and sink in one file fail closed and name the rule and source', async () => {
  await assert.rejects(
    fixture(withMatches('coverage-source-0', 'coverage-sink-0'), 'replay-warning'),
    (error) => error.message === unresolved,
  );
});

test('a propagator label counts as taint the sink may require', async () => {
  await assert.rejects(
    fixture((state) => {
      withMatches('coverage-source-1', 'coverage-sink-0')(state);
      cleanSource(state);
      state.bundle.rules[0]['pattern-propagators'] = [
        { pattern: '$TO = wrap($FROM)', from: '$FROM', to: '$TO', label: 'SOURCE' },
      ];
    }, 'replay-warning'),
    (error) => error.message === unresolved,
  );
});

test('a sink without requires is reachable only from the default source label', async () => {
  const both = (state) => state.matches.push('coverage-source-0', 'coverage-sink-0');
  await assert.rejects(fixture(both), (error) => error.message === unresolved);
  assert.deepEqual(
    await fixture((state) => {
      both(state);
      state.bundle.rules[0]['pattern-sources'][0].label = 'OTHER';
    }),
    structurallyQualified,
  );
});

test('per-metavariable label requirements are never assumed unreachable', async () => {
  await assert.rejects(
    fixture((state) => {
      withMatches('coverage-source-1', 'coverage-sink-0')(state);
      cleanSource(state);
      state.bundle.rules[0]['pattern-sinks'][0].requires = [{ $VALUE: 'SOURCE' }];
    }, 'replay-warning'),
    (error) => error.message === unresolved,
  );
});

test('per-metavariable label requirements fail closed in a file with no source', async () => {
  await assert.rejects(
    fixture((state) => {
      withMatches('coverage-sink-0')(state);
      state.bundle.rules[0]['pattern-sinks'][0].requires = [{ $VALUE: 'not CLEAN' }];
      state.bundle.rules[0]['pattern-propagators'] = [
        { pattern: 'Object.assign($TO, $FROM)', from: '$FROM', to: '$TO' },
      ];
    }, 'replay-warning'),
    (error) => error.message === unresolved,
  );
});

test('a malformed label requirement fails closed', async () => {
  await assert.rejects(
    fixture((state) => {
      withMatches('coverage-source-0', 'coverage-sink-0')(state);
      state.bundle.rules[0]['pattern-sinks'][0].requires = 'SOURCE and';
    }, 'replay-warning'),
    /Taint label requirement is malformed/,
  );
});

function aggregate({ bundle, report }) {
  bundle.rules.push({
    id: 'fixture.other.taint',
    mode: 'taint',
    languages: ['typescript'],
    options: { symbolic_propagation: true },
    'pattern-sources': [{ pattern: 'source(...)' }],
    'pattern-sinks': [{ pattern: 'sink(...)' }],
    'pattern-sanitizers': [{ pattern: 'sanitize(...)' }],
    'pattern-propagators': [{ pattern: '$TO = $FROM', from: '$FROM', to: '$TO' }],
  });
  report.engine_requested = 'OSS';
  report.time.fixpoint_timeouts[0].message = '[rules: 2, first: fixture.other.taint]';
}

test('an aggregate warning replays every original applicable taint object unchanged', async () => {
  assert.deepEqual(await fixture(aggregate), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 0,
    convergedReplayPairs: 2,
  });
});

test('a replay retains its exact native warning and requires the calibrated structural predicate', async () => {
  assert.deepEqual(await fixture(aggregate, 'replay-warning'), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 1,
    convergedReplayPairs: 1,
  });
});

test('replays that together outlast one scanner deadline still qualify within the coverage budget', async (t) => {
  const clock = [0, 1, 2, 90_000, 90_001, 150_000];
  t.mock.method(performance, 'now', () => clock.shift() ?? 150_001);
  assert.deepEqual(await fixture(aggregate), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 0,
    convergedReplayPairs: 2,
  });
});

test('a replay that records several timeouts of its one rule still qualifies structurally', async () => {
  assert.deepEqual(
    await fixture(complexSingleton, 'replay-grouped-warning'),
    structurallyQualified,
  );
  assert.deepEqual(await fixture(aggregate, 'replay-grouped-warning'), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 2,
    convergedReplayPairs: 0,
  });
});

test('an aggregate diagnostic may count more timeouts than there are applicable rules', async () => {
  assert.deepEqual(
    await fixture((state) => {
      aggregate(state);
      state.report.time.fixpoint_timeouts[0].message = '[rules: 5, first: fixture.other.taint]';
    }),
    { nativeWarnings: 1, structurallyQualifiedPairs: 0, convergedReplayPairs: 2 },
  );
});

test('replays and structural scans that need twelve minutes finish within the coverage budget', async (t) => {
  const clock = [0, 1, 2, 90_000, 90_001, 720_000];
  t.mock.method(performance, 'now', () => clock.shift() ?? 720_001);
  assert.deepEqual(await fixture(aggregate), {
    nativeWarnings: 1,
    structurallyQualifiedPairs: 0,
    convergedReplayPairs: 2,
  });
});

test('all coverage scanner commands share one fifteen-minute budget', async (t) => {
  const clock = [0, 1, 2, 90_000, 90_001, 900_001];
  t.mock.method(performance, 'now', () => clock.shift() ?? 900_001);
  await assert.rejects(fixture(aggregate), /Aggregate coverage deadline exceeded/);
});

for (const behavior of [
  'replay-unknown-warning',
  'replay-wrong-rule-warning',
  'replay-foreign-warning',
  'replay-finding',
  'replay-wrong-version',
  'replay-wrong-engine',
  'replay-missing-rule',
  'replay-extra-rule',
  'replay-missing-target',
  'replay-extra-target',
  'replay-parse-error',
  'replay-skipped-rule',
  'replay-nonzero-exit',
  'replay-source-drift',
]) {
  test(`${behavior} refuses aggregate coverage`, async () => {
    await assert.rejects(fixture(aggregate, behavior));
  });
  test(`${behavior} refuses direct singleton coverage`, async () => {
    await assert.rejects(fixture(complexSingleton, behavior));
  });
  test(`${behavior} refuses Python singleton replay`, async () => {
    await assert.rejects(fixture(pythonSingleton, behavior, PYTHON_SOURCE));
  });
}

for (const [name, change] of [
  [
    'zero count',
    ({ report }) => {
      report.time.fixpoint_timeouts[0].message = '[rules: 0, first: fixture.other.taint]';
    },
  ],
  [
    'leading-zero count',
    ({ report }) => {
      report.time.fixpoint_timeouts[0].message = '[rules: 02, first: fixture.other.taint]';
    },
  ],
  [
    'unsafe count',
    ({ report }) => {
      report.time.fixpoint_timeouts[0].message =
        '[rules: 9007199254740992, first: fixture.other.taint]';
    },
  ],
  [
    'omitted taint rule',
    ({ bundle }) => {
      bundle.rules.pop();
    },
  ],
  [
    'first rule is non-taint',
    ({ bundle }) => {
      bundle.rules[1].mode = 'search';
    },
  ],
  [
    'unsupported rule mode',
    ({ bundle }) => {
      bundle.rules[1].mode = 'join';
    },
  ],
  [
    'unsupported mixed language',
    ({ bundle }) => {
      bundle.rules[1].languages.push('python');
    },
  ],
  [
    'missing taint language',
    ({ bundle }) => {
      bundle.rules[1].languages = [];
    },
  ],
  [
    'unsupported generic taint',
    ({ bundle }) => {
      bundle.rules[1].languages = ['generic'];
    },
  ],
  [
    'unsupported engine',
    ({ report }) => {
      report.engine_requested = 'PRO';
    },
  ],
  [
    'unknown first rule',
    ({ report }) => {
      report.time.fixpoint_timeouts[0].message = '[rules: 2, first: unknown.rule]';
    },
  ],
]) {
  test(`${name} refuses aggregate coverage before reanalysis`, async () => {
    await assert.rejects(
      fixture((state) => {
        aggregate(state);
        change(state);
      }),
    );
  });
}

for (const behavior of [
  'potential-sink',
  'missing-control',
  'negative-receiver',
  'unknown-check',
  'missing-rule-timing',
  'structural-timeout',
  'empty-targets',
  'duplicate-target',
  'parse-error',
  'skipped-rule',
  'invalid-json',
  'nonzero-exit',
  'wrong-version',
  'execution-error',
  'source-drift',
]) {
  test(`${behavior} never qualifies internal coverage`, async () => {
    await assert.rejects(fixture(() => {}, behavior));
  });
}

for (const [name, change] of [
  [
    'unknown rule',
    ({ report }) => {
      report.time.fixpoint_timeouts[0].message = '[rules: 1, first: unknown.rule]';
    },
  ],
  [
    'wrong source hash',
    ({ context }) => {
      context.sources[0].sha256 = '0'.repeat(64);
    },
  ],
  [
    'wrong report hash',
    ({ context }) => {
      context.reportSha256 = '0'.repeat(64);
    },
  ],
  [
    'wrong bundle hash',
    ({ context }) => {
      context.rulesSha256 = '0'.repeat(64);
    },
  ],
  [
    'wrong source revision',
    ({ context }) => {
      context.head = '0'.repeat(40);
    },
  ],
  [
    'unproven source stability',
    ({ context }) => {
      context.sourceBeforeAfterEqual = false;
    },
  ],
  [
    'failed original scanner',
    ({ context }) => {
      context.actualScannerExit = 2;
    },
  ],
  [
    'duplicate rule',
    ({ bundle }) => {
      bundle.rules.push(rule());
    },
  ],
  [
    'duplicate source',
    ({ context }) => {
      context.sources.push(context.sources[0]);
    },
  ],
  [
    'unsupported sink side effects',
    ({ bundle }) => {
      bundle.rules[0]['pattern-sinks'][0]['by-side-effect'] = true;
    },
  ],
  [
    'two formulas in one sink',
    ({ bundle }) => {
      bundle.rules[0]['pattern-sinks'][0]['pattern-regex'] = 'document';
    },
  ],
  [
    'missing sources',
    ({ bundle }) => {
      delete bundle.rules[0]['pattern-sources'];
    },
  ],
  [
    'non-string source label',
    ({ bundle }) => {
      bundle.rules[0]['pattern-sources'][0].label = ['SOURCE'];
    },
  ],
  [
    'non-string propagator label',
    ({ bundle }) => {
      bundle.rules[0]['pattern-propagators'] = [
        { pattern: '$TO = $FROM', from: '$FROM', to: '$TO', label: 1 },
      ];
    },
  ],
  [
    'unknown diagnostic kind',
    ({ report }) => {
      report.time.fixpoint_timeouts[0].error_type = 'unknown';
    },
  ],
  [
    'position outside source',
    ({ report }) => {
      report.time.fixpoint_timeouts[0].location.start.line = Number.MAX_SAFE_INTEGER;
    },
  ],
  [
    'empty warnings with wrong report provenance',
    ({ report, context }) => {
      report.time.fixpoint_timeouts = [];
      context.reportSha256 = '0'.repeat(64);
    },
  ],
  [
    'empty warnings with wrong source provenance',
    ({ report, context }) => {
      report.time.fixpoint_timeouts = [];
      context.head = '0'.repeat(40);
    },
  ],
  [
    'empty warnings with wrong source bytes',
    ({ report, context }) => {
      report.time.fixpoint_timeouts = [];
      context.sources[0].sha256 = '0'.repeat(64);
    },
  ],
  [
    'empty warnings with incomplete inventory',
    ({ report, context }) => {
      report.time.fixpoint_timeouts = [];
      context.sources = [];
    },
  ],
  [
    'empty warnings with added source',
    ({ report, cwd }) => {
      report.time.fixpoint_timeouts = [];
      fs.writeFileSync(path.join(cwd, 'added.ts'), 'export const added = true;\n');
    },
  ],
]) {
  test(`${name} refuses instead of trusting original report claims`, async () => {
    await assert.rejects(fixture(change));
  });
}

test('zero warnings still require valid original provenance when it is supplied', async () => {
  assert.deepEqual(
    await fixture(({ report }) => {
      report.time.fixpoint_timeouts = [];
    }),
    { nativeWarnings: 0, structurallyQualifiedPairs: 0, convergedReplayPairs: 0 },
  );
});

test('a warning cannot select a path outside the original source set', () => {
  assert.throws(() =>
    warningIdentity(
      {
        error_type: 'Fixpoint timeout',
        message: `[rules: 1, first: ${RULE}]`,
        location: { path: '../outside.ts', start: { line: 1 } },
      },
      new Set([SOURCE]),
    ),
  );
});

test('the workflow runs the semgrep engine the structural predicate was verified against', () => {
  const workflow = parse(fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
  assert.equal(
    workflow.jobs.security.env.SEMGREP_VERSION,
    VERIFIED_STRUCTURAL_SEMGREP,
    'Raise VERIFIED_STRUCTURAL_SEMGREP only after confirming in the new Semgrep source that taint source and sink formulas still match through Match_search_mode.matches_of_formula with the rule options, that a sink without requires still needs the __SOURCE__ label, and that a finding under a string requires still needs a real source taint.',
  );
});

test('structural extraction keeps each formula and the rule options and drops only taint keys', () => {
  const original = rule();
  original.options = { symbolic_propagation: true };
  original['pattern-sources'][0].label = 'SOURCE';
  original['pattern-sinks'][0].requires = 'SOURCE';
  original['pattern-sinks'][0].patterns.push({ 'pattern-not': 'document.write("...")' });
  const derived = structuralRules(original);
  assert.deepEqual(
    derived.map((item) => item.id),
    ['coverage-source-0', 'coverage-sink-0', 'coverage-sink-1'],
  );
  assert.strictEqual(derived[1].patterns, original['pattern-sinks'][0].patterns);
  assert.strictEqual(derived[1].languages, original.languages);
  assert.strictEqual(derived[1].options, original.options);
  assert.equal(derived[0].label, undefined);
  assert.equal(derived[1].requires, undefined);
  original['pattern-sinks'][0]['pattern-regex'] = 'document';
  assert.throws(() => structuralRules(original), /unsupported sink semantics/);
});
