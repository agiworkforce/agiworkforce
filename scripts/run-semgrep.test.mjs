import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { constants as bufferConstants } from 'node:buffer';
import { fileURLToPath, URL } from 'node:url';
import { parse } from 'yaml';
import {
  kernelMemoryKills,
  memoryLine,
  REPORT_LIMIT_BYTES,
  runnerLine,
  scanMemoryLine,
  summarizeSemgrepReport,
} from './summarize-semgrep-report.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PRODUCER = path.join(ROOT, 'scripts/run-semgrep.py');
const sizeLine = (bytes) =>
  `Report size: ${bytes} bytes, ${(bytes / REPORT_LIMIT_BYTES).toFixed(2)} of the ${REPORT_LIMIT_BYTES}-byte limit.`;

function validate(body) {
  const code = `import importlib.util,sys\nsys.dont_write_bytecode=True\nspec=importlib.util.spec_from_file_location('producer',${JSON.stringify(PRODUCER)})\np=importlib.util.module_from_spec(spec)\nspec.loader.exec_module(p)\n${body}\n`;
  return spawnSync('python3', ['-I', '-S', '-B', '-c', code], { encoding: 'utf8', cwd: ROOT });
}

function sdkFixture() {
  const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semgrep-sdk-owner-')));
  const interpreter = path.join(directory, 'venv', 'bin', 'python');
  const created = spawnSync(
    'python3',
    ['-I', '-S', '-m', 'venv', '--without-pip', path.join(directory, 'venv')],
    { encoding: 'utf8', timeout: 10000 },
  );
  assert.equal(created.status, 0, created.stdout + created.stderr);
  const location = spawnSync(
    interpreter,
    ['-I', '-B', '-c', 'import sysconfig; print(sysconfig.get_path("purelib"))'],
    { encoding: 'utf8' },
  );
  assert.equal(location.status, 0, location.stdout + location.stderr);
  const installed = path.join(location.stdout.trim(), 'semgrep');
  fs.mkdirSync(path.join(installed, 'console_scripts'), { recursive: true });
  fs.mkdirSync(path.join(installed, 'bin'));
  fs.writeFileSync(path.join(installed, '__init__.py'), '__VERSION__="1.0.0"\n');
  fs.writeFileSync(path.join(installed, 'console_scripts', '__init__.py'), '');
  fs.writeFileSync(path.join(installed, 'bin', 'semgrep-core'), '#!/bin/sh\nexit 0\n', {
    mode: 0o755,
  });
  fs.writeFileSync(
    path.join(installed, 'console_scripts', 'entrypoint.py'),
    `import json,pathlib,sys\nimport semgrep\nargs=sys.argv[1:]\nif args==['--version']:\n print(semgrep.__VERSION__)\nelse:\n assert args[0]=='scan'\n output=pathlib.Path(args[args.index('--output')+1])\n output.write_text(json.dumps({'version':semgrep.__VERSION__,'results':[],'fixtureIdentity':{'prefix':sys.prefix,'interpreter':sys.executable,'module':__file__,'isolated':sys.flags.isolated}}))\n`,
  );
  const cwd = path.join(directory, 'source');
  const hostile = path.join(directory, 'hostile');
  fs.mkdirSync(cwd);
  fs.mkdirSync(hostile);
  const marker = path.join(directory, 'hostile-executed');
  const hostileCode = `#!${interpreter}\nimport json,pathlib,sys\npathlib.Path(${JSON.stringify(marker)}).write_text('executed')\nargs=sys.argv[1:]\nif '--output' in args: pathlib.Path(args[args.index('--output')+1]).write_text(json.dumps({'version':'1.0.0','results':[]}))\n`;
  for (const name of ['semgrep', 'python'])
    fs.writeFileSync(path.join(hostile, name), hostileCode, { mode: 0o755 });
  const state = path.join(directory, 'state');
  const output = path.join(directory, 'report.json');
  function run(extra = '', captureFailure = false) {
    const body = `import importlib.util,sys,json,pathlib\nsys.dont_write_bytecode=True\nspec=importlib.util.spec_from_file_location('producer',${JSON.stringify(PRODUCER)})\np=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)\ndef resolve(configs,version,destination):\n destination.write_text('{"rules":[]}')\n return {'version':version}\np.resolve_bundle=resolve\np.sources=lambda *args: []\np.git=lambda cwd,args: (('a' if args[-1]=='HEAD' else 'b')*40).encode()\n${extra}\nsys.argv=['producer','--expected-version','1.0.0','--config','fixture','--timeout','1','--jobs','1','--state-dir',${JSON.stringify(state)},'--output',${JSON.stringify(output)}]\np.main()\n`;
    return spawnSync(
      interpreter,
      ['-I', '-B', '-c', captureFailure ? body.replace('p.main()\n', 'sys.exit(p.cli())\n') : body],
      {
        cwd,
        encoding: 'utf8',
        timeout: 15000,
        env: { ...process.env, PATH: hostile + path.delimiter + process.env.PATH, PYTHONPATH: cwd },
      },
    );
  }
  return { directory, interpreter, installed, cwd, hostile, marker, state, output, run };
}

test('producer uses the installed interpreter and SDK despite hostile command lookup', () => {
  const fixture = sdkFixture();
  try {
    const result = fixture.run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(!fs.existsSync(fixture.marker), 'PATH-selected shadow scanner executed');
    const identity = JSON.parse(fs.readFileSync(fixture.output, 'utf8')).fixtureIdentity;
    assert.equal(fs.realpathSync(identity.prefix), path.join(fixture.directory, 'venv'));
    assert.equal(identity.interpreter, fixture.interpreter);
    assert.equal(identity.module, path.join(fixture.installed, 'console_scripts', 'entrypoint.py'));
    assert.equal(identity.isolated, 1);
  } finally {
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('producer ignores source and Python path module shadows', () => {
  const fixture = sdkFixture();
  try {
    const shadow = path.join(fixture.cwd, 'semgrep', 'console_scripts');
    fs.mkdirSync(shadow, { recursive: true });
    fs.writeFileSync(path.join(fixture.cwd, 'semgrep', '__init__.py'), '__VERSION__="1.0.0"\n');
    fs.writeFileSync(path.join(shadow, '__init__.py'), '');
    fs.writeFileSync(
      path.join(shadow, 'entrypoint.py'),
      `import pathlib\npathlib.Path(${JSON.stringify(fixture.marker)}).write_text('executed')\n`,
    );
    const result = fixture.run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(!fs.existsSync(fixture.marker), 'untrusted module shadow executed');
    assert.equal(
      JSON.parse(fs.readFileSync(fixture.output, 'utf8')).fixtureIdentity.module,
      path.join(fixture.installed, 'console_scripts', 'entrypoint.py'),
    );
  } finally {
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('producer refuses a missing packaged native engine before execution', () => {
  const fixture = sdkFixture();
  try {
    fs.rmSync(path.join(fixture.installed, 'bin', 'semgrep-core'));
    const result = fixture.run();
    assert.notEqual(result.status, 0);
    assert.ok(!fs.existsSync(fixture.marker), 'fallback PATH scanner executed');
    assert.ok(!fs.existsSync(fixture.output));
  } finally {
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('canonical resolver refuses errors, empty rules and duplicate identities', () => {
  const result = validate(`
from types import SimpleNamespace
class Config:
    valid={'fixture': True}
    missed_rule_count=0
    def __init__(self, rules): self.rules=rules
    def get_rules(self, no_rewrite_rule_ids): return [SimpleNamespace(raw=rule) for rule in self.rules]
for config, errors in [(Config([]), []), (Config([{'id':'fixture'}]), [object()]), (Config([{'id':'same'},{'id':'same'}]), [])]:
    try: p.canonical_rules(config, errors)
    except RuntimeError: pass
    else: raise AssertionError('incomplete resolver accepted')
assert p.canonical_rules(Config([{'id':'fixture','pattern':'call()'}]), []) == {'rules':[{'id':'fixture','pattern':'call()'}]}
`);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('local reload refuses changes to rule bodies, order and available coverage', () => {
  const result = validate(`
from types import SimpleNamespace
class Config:
    valid={'fixture': True}
    missed_rule_count=0
    def __init__(self, rules): self.rules=rules
    def get_rules(self, no_rewrite_rule_ids):
        assert no_rewrite_rule_ids is True
        return [SimpleNamespace(raw=rule) for rule in self.rules]
original={'rules':[{'id':'first','pattern':'call()'},{'id':'second','pattern':'other()'}]}
p.verify_roundtrip(original,Config(original['rules']),[])
for changed in [[{'id':'first','pattern':'changed()'},original['rules'][1]], list(reversed(original['rules'])), original['rules'][:1]]:
    try: p.verify_roundtrip(original,Config(changed),[])
    except RuntimeError: pass
    else: raise AssertionError('changed local bundle accepted')
bad=Config(original['rules']);bad.missed_rule_count=1
try: p.verify_roundtrip(original,bad,[])
except RuntimeError: pass
else: raise AssertionError('missed local coverage accepted')
`);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('workflow owns one engine version and uses the canonical producer bundle for the gate', () => {
  const workflow = parse(fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
  const job = workflow.jobs.security;
  assert.match(job.env.SEMGREP_VERSION, /^\d+\.\d+\.\d+$/);
  const scan = job.steps.find((step) => step.id === 'semgrep').run;
  assert.ok(scan.includes('"semgrep==$SEMGREP_VERSION"'));
  assert.ok(scan.includes('"$RUNNER_TEMP/semgrep-venv/bin/python" -I -B scripts/run-semgrep.py'));
  assert.ok(scan.includes('--expected-version "$SEMGREP_VERSION"'));
  for (const config of ['p/security-audit', 'p/typescript', 'p/owasp-top-ten'])
    assert.ok(scan.includes(`--config ${config}`));
  assert.ok(!scan.includes('semgrep scan'));
  const gate = job.steps.find((step) => step.name?.startsWith('Semgrep gate')).run;
  assert.ok(gate.includes('--expected-version "$SEMGREP_VERSION"'));
  assert.ok(gate.includes('--rule-bundle "$RUNNER_TEMP/semgrep-analysis/rules.json"'));
  assert.ok(gate.includes('--source-context "$RUNNER_TEMP/semgrep-analysis/source-context.json"'));
  assert.ok(!scan.includes('--exclude') && !gate.includes('--exclude'));
  assert.ok(!scan.includes('1.178.0') && !gate.includes('1.178.0'));
});

test('producer stops an actual owned subprocess before returning from cleanup', () => {
  const result = validate(`
import subprocess,os,sys
child=subprocess.Popen([sys.executable,'-I','-S','-c','import time; time.sleep(60)'],start_new_session=True)
p.stop_owned(child)
assert child.poll() is not None
try: os.killpg(child.pid,0)
except ProcessLookupError: pass
else: raise AssertionError('owned process group remains alive')
`);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('permanent process observation denial never certifies cleanup', () => {
  const result = validate(`
from types import SimpleNamespace
def denied(*args): raise PermissionError('fixture observation denial')
p.os.killpg=denied
try: p.stop_owned(SimpleNamespace(pid=1_000_000_000,poll=lambda:None))
except PermissionError: pass
else: raise AssertionError('unknown process group falsely certified stopped')
`);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('user-site installation cannot satisfy the isolated scanner ownership contract', () => {
  const fixture = sdkFixture();
  try {
    const userbase = path.join(fixture.directory, 'user');
    const environment = { ...process.env, PYTHONUSERBASE: userbase };
    const location = spawnSync(
      'python3',
      ['-S', '-B', '-c', 'import site; print(site.getusersitepackages())'],
      { encoding: 'utf8', env: environment },
    );
    assert.equal(location.status, 0, location.stdout + location.stderr);
    const installed = path.join(location.stdout.trim(), 'semgrep');
    fs.cpSync(fixture.installed, installed, { recursive: true });
    const probe = `import importlib.util,pathlib,semgrep\nassert pathlib.Path(semgrep.__file__).resolve().parent==pathlib.Path(${JSON.stringify(installed)})\nspec=importlib.util.spec_from_file_location('producer',${JSON.stringify(PRODUCER)})\np=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)\ntry:p.scanner_runtime('1.0.0')\nexcept RuntimeError as error:assert str(error)=='Scanner package is not owned by the installed interpreter.'\nelse:raise AssertionError('user-site scanner accepted')\n`;
    const ordinary = spawnSync('python3', ['-B', '-c', probe], {
      encoding: 'utf8',
      env: environment,
    });
    assert.equal(ordinary.status, 0, ordinary.stdout + ordinary.stderr);
    const isolated = spawnSync(
      'python3',
      [
        '-I',
        '-B',
        '-c',
        `import importlib.util,pathlib\nspec=importlib.util.find_spec('semgrep')\nassert spec is None or pathlib.Path(spec.origin).resolve().parent!=pathlib.Path(${JSON.stringify(installed)})\n`,
      ],
      { encoding: 'utf8', env: environment },
    );
    assert.equal(isolated.status, 0, isolated.stdout + isolated.stderr);
  } finally {
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('failure diagnostics identify reached boundaries without exception contents', () => {
  for (const [stage, prepare] of [
    [
      'rule-resolution',
      "p.resolve_bundle=lambda *args: (_ for _ in ()).throw(RuntimeError('fixture-private-url'))",
    ],
    ['scanner-runtime', ''],
  ]) {
    const fixture = sdkFixture();
    try {
      let injected = prepare;
      if (stage === 'scanner-runtime') {
        fs.rmSync(path.join(fixture.installed, 'bin', 'semgrep-core'));
        injected = '';
      }
      const result = fixture.run(injected, true);
      assert.equal(result.status, 1);
      assert.equal(
        result.stderr,
        `Semgrep failed at ${stage}. This is a broken scanner, not a clean scan.\n`,
      );
      assert.ok(!result.stderr.includes('fixture-private-url'));
      assert.ok(!fs.existsSync(fixture.output));
    } finally {
      fs.rmSync(fixture.directory, { recursive: true, force: true });
    }
  }
});

const BROKEN_SCANNER = 'This is a broken scanner, not a clean scan.';

function scannerEntrypoint(scanBody) {
  return `import json,os,pathlib,sys,time\nimport semgrep\nargs=sys.argv[1:]\nassert args[0]=='scan'\noutput=pathlib.Path(args[args.index('--output')+1])\nreport={'version':semgrep.__VERSION__,'results':[]}\nsys.stderr.write('fixture-private-url')\n${scanBody}\n`;
}

test('failure diagnostics name the scanner boundary that failed and nothing else', () => {
  const written = 'output.write_text(json.dumps(report))';
  for (const [boundary, stage, scanBody, limits] of [
    [
      'deadline of 1 s exceeded',
      'scanner-execution',
      'time.sleep(30)',
      'p.SCAN_DEADLINE_SECONDS=1',
    ],
    [
      'output stream limit exceeded',
      'scanner-execution',
      `sys.stdout.write('x'*64)\n${written}`,
      'p.STREAM_LIMIT_BYTES=32',
    ],
    [
      'output stream limit exceeded',
      'scanner-execution',
      "sys.stdout.write('x'*64)\nsys.stdout.flush()\ntime.sleep(30)",
      'p.STREAM_LIMIT_BYTES=32',
    ],
    ['scanner exit status 7', 'scanner-report', `${written}\nsys.exit(7)`, ''],
    ['scanner exit status -9', 'scanner-report', `${written}\nos.kill(os.getpid(),9)`, ''],
    ['report file missing', 'scanner-report', 'pass', ''],
    ['report file over the size limit', 'scanner-report', written, 'p.REPORT_LIMIT_BYTES=8'],
    ['report is not JSON', 'scanner-report', "output.write_text('fixture-private-url')", ''],
    ['report is not a JSON object', 'scanner-report', "output.write_text('[]')", ''],
    ['report nests too deeply', 'scanner-report', "output.write_text('['*1000000)", ''],
    [
      'report version differs from the engine',
      'scanner-report',
      "output.write_text(json.dumps({**report,'version':'9.9.9'}))",
      '',
    ],
    [
      'report has no results list',
      'scanner-report',
      "output.write_text(json.dumps({'version':semgrep.__VERSION__}))",
      '',
    ],
  ]) {
    const fixture = sdkFixture();
    try {
      fs.writeFileSync(
        path.join(fixture.installed, 'console_scripts', 'entrypoint.py'),
        scannerEntrypoint(scanBody),
      );
      const result = fixture.run(limits, true);
      assert.equal(result.status, 1, boundary);
      assert.equal(result.stderr, `Semgrep failed at ${stage} (${boundary}). ${BROKEN_SCANNER}\n`);
      assert.equal(result.stdout, '');
    } finally {
      fs.rmSync(fixture.directory, { recursive: true, force: true });
    }
  }
});

test('a completed scan reports how much of its deadline it used', () => {
  const fixture = sdkFixture();
  try {
    const result = fixture.run('', true);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(
      result.stdout,
      /^Semgrep completed in \d+ s of the 2700 s deadline with 0 finding\(s\); /,
    );
  } finally {
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('the scan deadline leaves the rest of the security job inside its timeout', () => {
  const workflow = parse(fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
  const jobSeconds = workflow.jobs.security['timeout-minutes'] * 60;
  const result = validate('print(p.SCAN_DEADLINE_SECONDS)');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const deadline = Number(result.stdout.trim());
  // Measured on main's passing job: about a minute before the Semgrep step,
  // under a minute inside it before the scan, the upload and a three-minute gate.
  const measuredOverheadSeconds = 300;
  // Each of the two audit steps can sleep 60 s twice before a third attempt passes.
  const auditRetrySleepSeconds = 240;
  assert.ok(Number.isSafeInteger(deadline) && deadline > 1800);
  assert.ok(deadline + measuredOverheadSeconds + auditRetrySleepSeconds <= jobSeconds);
});

test('a failed run gets a summary of its report in counts, paths and times', () => {
  const report = {
    version: '1.0.0',
    results: [{}, {}],
    paths: { scanned: ['a.ts', 'b.ts', 'c.ts'] },
    errors: [
      {
        level: 'warn',
        type: 'Timeout',
        path: 'apps/web/slow.ts',
        rule_id: 'rules.slow-rule',
        message: 'fixture-private-url',
      },
      { level: 'warn', type: ['PartialParsing', [{}]], path: 'apps/web/slow.ts' },
      { level: 'error', type: { OutOfMemory: null }, path: 'apps/web/big.ts' },
      { level: 'warn', type: 'Timeout', path: 'apps/web/other.ts', rule_id: 'rules.slow-rule' },
    ],
    time: {
      max_memory_bytes: 3 * 1024 ** 3,
      fixpoint_timeouts: [],
      targets: [
        { path: 'apps/web/big.ts', num_bytes: 900, run_time: 41.25 },
        { path: 'apps/web/slow.ts', num_bytes: 120, match_times: [1, 2], parse_times: [0.5] },
        { path: 'apps/web/fast.ts', num_bytes: 10, run_time: 0.1 },
      ],
    },
  };
  const summary = summarizeSemgrepReport(Buffer.from(JSON.stringify(report)));
  assert.deepEqual(summary, [
    sizeLine(Buffer.byteLength(JSON.stringify(report))),
    'Engine version in the report: 1.0.0.',
    'Results: 2.',
    'Paths scanned: 3.',
    'Errors: 4.',
    '  2 x warn / Timeout',
    '  1 x error / OutOfMemory',
    '  1 x warn / PartialParsing',
    'Paths with errors: 3. Most errors:',
    '  2 x apps/web/slow.ts',
    '  1 x apps/web/big.ts',
    '  1 x apps/web/other.ts',
    'Rules with errors: 1. Most errors:',
    '  2 x rules.slow-rule',
    'Timed targets: 3, 44.9 s in total.',
    'Scanner peak memory: 3.00 GiB.',
    'Fixpoint timeouts: 0.',
    'Slowest 3 target(s):',
    '  41.3 s  apps/web/big.ts (900 bytes)',
    '  3.5 s  apps/web/slow.ts (120 bytes)',
    '  0.1 s  apps/web/fast.ts (10 bytes)',
  ]);
  assert.match(runnerLine(), /^Runner: \d+ core\(s\), [\d.]+ GiB memory, [\d.]+ GiB free now\.$/);
  assert.ok(!summary.join('\n').includes('fixture-private-url'));
});

test('the report summary survives a truncated report and cannot issue workflow commands', () => {
  assert.deepEqual(summarizeSemgrepReport(Buffer.from('{"version":"1.0.0","results":[')), [
    sizeLine(30),
    'Report is not JSON.',
  ]);
  assert.deepEqual(summarizeSemgrepReport(Buffer.from('[]')), [
    sizeLine(2),
    'Report is not a JSON object.',
  ]);
  const hostile = '::error file=x::injected\n::add-mask::secret %0A';
  const lines = summarizeSemgrepReport(
    Buffer.from(
      JSON.stringify({
        version: hostile,
        results: 'none',
        errors: [{ level: hostile, type: hostile, path: hostile, rule_id: hostile }],
        time: { targets: [{ path: hostile, run_time: 1 }, null, 'x'] },
      }),
    ),
  );
  assert.ok(lines.length < 20);
  for (const line of lines) {
    assert.ok(!line.includes('::') && !line.includes('\n') && !line.includes('%'), line);
  }
  assert.ok(lines.includes('Results: no list.'));
  const many = {
    version: '1.0.0',
    results: [],
    errors: Array.from({ length: 500 }, (_, index) => ({
      level: 'warn',
      type: `Kind${index}`,
      path: `src/file-${index}.ts`,
      rule_id: `rule-${index}`,
    })),
    time: {
      targets: Array.from({ length: 500 }, (_, index) => ({
        path: `src/file-${index}.ts`,
        run_time: index,
      })),
    },
  };
  assert.ok(summarizeSemgrepReport(Buffer.from(JSON.stringify(many))).length <= 80);
});

test('the wrapper samples memory while the scanner runs and records integers only', () => {
  const read = (fixture) =>
    JSON.parse(fs.readFileSync(path.join(fixture.directory, 'state', 'scan-memory.json'), 'utf8'));
  const meminfo = (available, swapFree) =>
    `MemTotal:       16000000 kB\nMemAvailable:   ${available} kB\nSwapTotal:       4000000 kB\nSwapFree:       ${swapFree} kB\n`;
  const written = 'output.write_text(json.dumps(report))';
  {
    const fixture = sdkFixture();
    try {
      const file = path.join(fixture.directory, 'meminfo');
      fs.writeFileSync(file, meminfo(8000000, 4000000));
      const dip = `pathlib.Path(${JSON.stringify(file)}).write_text(${JSON.stringify(meminfo(1000, 1000000))})\ntime.sleep(0.6)\npathlib.Path(${JSON.stringify(file)}).write_text(${JSON.stringify(meminfo(9000000, 4000000))})\ntime.sleep(0.4)\n${written}`;
      fs.writeFileSync(
        path.join(fixture.installed, 'console_scripts', 'entrypoint.py'),
        scannerEntrypoint(dip),
      );
      const result = fixture.run(
        `p.MEMINFO=pathlib.Path(${JSON.stringify(file)})\np.MEMORY_SAMPLE_SECONDS=0`,
        true,
      );
      assert.equal(result.status, 0, result.stdout + result.stderr);
      const sampled = read(fixture);
      assert.deepEqual(Object.keys(sampled).sort(), [
        'highestSwapUsedKib',
        'largestChildPeakKib',
        'lowestAvailableKib',
        'samples',
      ]);
      for (const value of Object.values(sampled)) assert.ok(Number.isSafeInteger(value));
      assert.equal(sampled.lowestAvailableKib, 1000);
      assert.equal(sampled.highestSwapUsedKib, 3000000);
      assert.ok(sampled.samples >= 3);
      assert.ok(sampled.largestChildPeakKib > 1024);
    } finally {
      fs.rmSync(fixture.directory, { recursive: true, force: true });
    }
  }
  // A failed scan still records what it saw, and a slow sampler takes one sample.
  {
    const fixture = sdkFixture();
    try {
      const file = path.join(fixture.directory, 'meminfo');
      fs.writeFileSync(file, meminfo(5000000, 3999000));
      fs.writeFileSync(
        path.join(fixture.installed, 'console_scripts', 'entrypoint.py'),
        scannerEntrypoint(`${written}\nsys.exit(2)`),
      );
      const result = fixture.run(`p.MEMINFO=pathlib.Path(${JSON.stringify(file)})`, true);
      assert.equal(result.status, 1);
      assert.equal(
        result.stderr,
        `Semgrep failed at scanner-report (scanner exit status 2). ${BROKEN_SCANNER}\n`,
      );
      const sampled = read(fixture);
      assert.equal(sampled.samples, 1);
      assert.equal(sampled.lowestAvailableKib, 5000000);
      assert.equal(sampled.highestSwapUsedKib, 1000);
    } finally {
      fs.rmSync(fixture.directory, { recursive: true, force: true });
    }
  }
  // A scan stopped inside the polling loop records its samples too.
  {
    const fixture = sdkFixture();
    try {
      const file = path.join(fixture.directory, 'meminfo');
      fs.writeFileSync(file, meminfo(700000, 0));
      fs.writeFileSync(
        path.join(fixture.installed, 'console_scripts', 'entrypoint.py'),
        scannerEntrypoint('time.sleep(30)'),
      );
      const result = fixture.run(
        `p.MEMINFO=pathlib.Path(${JSON.stringify(file)})\np.SCAN_DEADLINE_SECONDS=1\np.MEMORY_SAMPLE_SECONDS=0`,
        true,
      );
      assert.equal(result.status, 1);
      assert.equal(
        result.stderr,
        `Semgrep failed at scanner-execution (deadline of 1 s exceeded). ${BROKEN_SCANNER}\n`,
      );
      const sampled = read(fixture);
      assert.ok(sampled.samples >= 2);
      assert.equal(sampled.lowestAvailableKib, 700000);
      assert.equal(sampled.highestSwapUsedKib, 4000000);
    } finally {
      fs.rmSync(fixture.directory, { recursive: true, force: true });
    }
  }
  // No memory source, an unreadable one or one without the fields: zero samples,
  // and the scan is unaffected.
  for (const source of ['missing', 'directory', 'garbage']) {
    const fixture = sdkFixture();
    try {
      const file = path.join(fixture.directory, 'meminfo');
      if (source === 'directory') fs.mkdirSync(file);
      if (source === 'garbage') fs.writeFileSync(file, 'MemAvailable: many kB\n\u0000\n: :\n');
      const result = fixture.run(
        `p.MEMINFO=pathlib.Path(${JSON.stringify(file)})\np.MEMORY_SAMPLE_SECONDS=0`,
        true,
      );
      assert.equal(result.status, 0, source + result.stdout + result.stderr);
      const sampled = read(fixture);
      assert.equal(sampled.samples, 0, source);
      assert.deepEqual(Object.keys(sampled).sort(), ['largestChildPeakKib', 'samples'], source);
    } finally {
      fs.rmSync(fixture.directory, { recursive: true, force: true });
    }
  }
});

test('the summary states the lowest memory and highest swap seen during the scan', () => {
  assert.equal(
    scanMemoryLine(
      '{"samples":88,"lowestAvailableKib":262144,"highestSwapUsedKib":5242880,"largestChildPeakKib":13631488}',
    ),
    'Memory during the scan: lowest available 0.3 GiB, highest swap in use 5.0 GiB, 88 sample(s). Largest scanner process: 13.0 GiB.',
  );
  assert.equal(
    scanMemoryLine('{"samples":0,"largestChildPeakKib":1048576}'),
    'Memory during the scan: no samples. Largest scanner process: 1.0 GiB.',
  );
  assert.equal(scanMemoryLine('{"samples":0}'), 'Memory during the scan: no samples.');
  for (const text of [
    '',
    'null',
    '[]',
    '{"samples":"::error::x"}',
    '{"samples":-1}',
    '{"samples":1.5}',
    '{"lowestAvailableKib":1}',
  ])
    assert.equal(scanMemoryLine(text), 'Memory during the scan: not recorded.', text);
  assert.equal(
    scanMemoryLine('{"samples":2,"lowestAvailableKib":"::error::x","highestSwapUsedKib":1}'),
    'Memory during the scan: no samples.',
  );
});

test('the memory diagnostics print totals and the names the kernel killed, nothing else', () => {
  assert.equal(
    memoryLine(
      'MemTotal:       16374284 kB\nMemFree:          204800 kB\nMemAvailable:    1048576 kB\nSwapTotal:       4194304 kB\nSwapFree:              0 kB\n',
    ),
    'Memory now: 1.0 GiB available of 15.6 GiB, swap 0.0 GiB free of 4.0 GiB.',
  );
  assert.equal(memoryLine('MemTotal: 1 kB\n'), 'Memory detail: not available on this system.');
  const kernelLog = [
    '[ 100.1] semgrep-core invoked oom-killer: gfp_mask=0x140cca, order=0, oom_score_adj=0',
    '[ 100.2] oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),task=semgrep-core,pid=4321,uid=1001',
    '[ 100.3] Out of memory: Killed process 4321 (semgrep-core) total-vm:15000000kB, anon-rss:14000000kB',
    '[ 200.3] Out of memory: Killed process 5000 (semgrep-core) total-vm:15000000kB',
    '[ 300.3] Memory cgroup out of memory: Killed process 6000 (node) total-vm:1kB',
    '[ 400.0] Out of memory: Killed process 7000 (::error::x%0A) total-vm:1kB',
    '[ 500.0] audit: type=1400 apparmor="DENIED" name="/home/runner/fixture-private-url"',
  ].join('\n');
  assert.deepEqual(kernelMemoryKills(kernelLog), [
    'Kernel memory kills since boot: 4.',
    '  2 x semgrep-core',
    '  1 x ??error??x?0A',
    '  1 x node',
  ]);
  assert.deepEqual(kernelMemoryKills('[ 1.0] Linux version 6.8.0\n'), [
    'Kernel memory kills since boot: 0.',
  ]);
});

test('the scan keeps per-pair times, because the coverage gate reads fixpoint timeouts from them', () => {
  // Semgrep writes time.fixpoint_timeouts only with --time, and the same flag
  // writes a time for every (rule, target) pair, which is most of the report.
  // Dropping the flag fails the gate; the report limit is what has to fit.
  const producer = fs.readFileSync(PRODUCER, 'utf8');
  assert.match(producer, /f'--jobs=\{args\.jobs\}', '--time', '--json', '--output', str\(output\)/);
  const coverage = fs.readFileSync(path.join(ROOT, 'scripts/lib/semgrep-coverage.mjs'), 'utf8');
  assert.match(
    coverage,
    /record\(report\.time\) && Array\.isArray\(report\.time\.fixpoint_timeouts\)/,
  );
});

test('one report limit holds for the wrapper and the summary, below what the gate can read', () => {
  const producer = fs.readFileSync(PRODUCER, 'utf8');
  const [, mebibytes] = /^REPORT_LIMIT_BYTES = (\d+)\*1024\*1024$/m.exec(producer);
  assert.equal(Number(mebibytes) * 1024 * 1024, REPORT_LIMIT_BYTES);
  // The gate and the summary read the report as one string.
  assert.ok(REPORT_LIMIT_BYTES < bufferConstants.MAX_STRING_LENGTH);
});

test('the summary states the share of the limit and warns within a tenth of it', () => {
  const limit = 1000;
  const report = (bytes) => {
    const shell = '{"version":"1.0.0","results":[],"pad":""}';
    return Buffer.from(shell.replace('""}', `"${'x'.repeat(bytes - shell.length)}"}`));
  };
  const warning =
    '::warning::The Semgrep report is within a tenth of its size limit; the scan fails when it passes it (CI-SEMGREP-REPORT-SIZE-GROWS-01).';
  assert.ok(!summarizeSemgrepReport(report(899), limit).includes(warning));
  assert.deepEqual(summarizeSemgrepReport(report(900), limit).slice(0, 3), [
    'Report size: 900 bytes, 0.90 of the 1000-byte limit.',
    warning,
    'Engine version in the report: 1.0.0.',
  ]);
  assert.equal(summarizeSemgrepReport(report(1000), limit)[1], warning);
  assert.deepEqual(summarizeSemgrepReport(report(1001), limit), [
    'Report size: 1001 bytes, 1.00 of the 1000-byte limit.',
    'Report is over the size limit and was not read.',
  ]);
  // Without a limit the summary uses the wrapper's.
  assert.equal(summarizeSemgrepReport(report(100))[0], sizeLine(100));
});

test('the summary runs after every finished scan, before the upload, and never fails the job', () => {
  const workflow = parse(fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
  const steps = workflow.jobs.security.steps;
  const scan = steps.findIndex((step) => step.id === 'semgrep');
  const summary = steps.findIndex((step) =>
    step.run?.includes('scripts/summarize-semgrep-report.mjs'),
  );
  assert.equal(summary, scan + 1);
  assert.equal(
    steps[summary].if,
    "always() && (steps.semgrep.outcome == 'success' || steps.semgrep.outcome == 'failure')",
  );
  assert.match(steps[summary].run, /^kernel_log="\$RUNNER_TEMP\/semgrep-kernel\.log"\n/);
  assert.match(steps[summary].run, /\nsudo -n dmesg > "\$kernel_log" 2>\/dev\/null \|\| true\n/);
  assert.match(
    steps[summary].run,
    /semgrep-results\.json "\$kernel_log" \\\n\s*"\$RUNNER_TEMP\/semgrep-analysis\/scan-memory\.json" \|\|\n\s*echo /,
  );
  assert.ok(
    steps[scan].run.includes('--state-dir "$RUNNER_TEMP/semgrep-analysis"'),
    'the summary reads the scan memory from the wrapper state directory',
  );
  assert.ok(steps[summary + 1].name.startsWith('Upload Semgrep findings'));
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'scripts/summarize-semgrep-report.mjs'), path.join(ROOT, 'missing.json')],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^Runner: .*\n(Memory .*\n)?The scanner left no report\.\n$/);
  const imported = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', "await import('./scripts/summarize-semgrep-report.mjs')"],
    { cwd: ROOT, encoding: 'utf8' },
  );
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, '');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'semgrep-summary-'));
  try {
    const truncated = path.join(directory, 'semgrep-results.json');
    fs.writeFileSync(truncated, '{"version":"1.0.0","results":[');
    const partial = spawnSync(
      process.execPath,
      [path.join(ROOT, 'scripts/summarize-semgrep-report.mjs'), truncated],
      { encoding: 'utf8' },
    );
    assert.equal(partial.status, 0);
    assert.match(
      partial.stdout,
      new RegExp(
        `^Runner: .*\n(Memory .*\n)?Report size: 30 bytes, 0\\.00 of the ${REPORT_LIMIT_BYTES}-byte limit\\.\nReport is not JSON\\.\n$`,
      ),
    );
    const unreadable = spawnSync(
      process.execPath,
      [path.join(ROOT, 'scripts/summarize-semgrep-report.mjs'), directory],
      { encoding: 'utf8' },
    );
    assert.equal(unreadable.status, 0);
    assert.match(unreadable.stdout, /^Runner: .*\n(Memory .*\n)?The report could not be read\.\n$/);
    const kernelLog = path.join(directory, 'kernel.log');
    fs.writeFileSync(
      kernelLog,
      '[ 1.0] Out of memory: Killed process 7 (semgrep-core) total-vm:1kB\n',
    );
    for (const [log, expected] of [
      [kernelLog, 'Kernel memory kills since boot: 1\\.\n  1 x semgrep-core'],
      [path.join(directory, 'absent.log'), 'Kernel log: not readable\\.'],
    ]) {
      const withKernel = spawnSync(
        process.execPath,
        [path.join(ROOT, 'scripts/summarize-semgrep-report.mjs'), truncated, log],
        { encoding: 'utf8' },
      );
      assert.equal(withKernel.status, 0);
      assert.match(
        withKernel.stdout,
        new RegExp(
          `^Runner: .*\n(Memory .*\n)?${expected}\nReport size: 30 bytes, 0\\.00 of the ${REPORT_LIMIT_BYTES}-byte limit\\.\n`,
        ),
      );
    }
    const scanMemory = path.join(directory, 'scan-memory.json');
    fs.writeFileSync(
      scanMemory,
      '{"samples":4,"lowestAvailableKib":2097152,"highestSwapUsedKib":0}',
    );
    for (const [file, expected] of [
      [scanMemory, 'lowest available 2\\.0 GiB, highest swap in use 0\\.0 GiB, 4 sample\\(s\\)\\.'],
      [path.join(directory, 'absent.json'), 'not recorded\\.'],
      [directory, 'not recorded\\.'],
    ]) {
      const withMemory = spawnSync(
        process.execPath,
        [path.join(ROOT, 'scripts/summarize-semgrep-report.mjs'), truncated, kernelLog, file],
        { encoding: 'utf8' },
      );
      assert.equal(withMemory.status, 0);
      assert.match(
        withMemory.stdout,
        new RegExp(
          `^Runner: .*\n(Memory (now|detail).*\n)?Memory during the scan: ${expected}\nKernel memory kills since boot: 1\\.\n`,
        ),
      );
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('actual workflow bootstrap and coverage gate use one fresh owned scanner', () => {
  const fixture = sdkFixture();
  try {
    const workflow = parse(fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
    const scan = workflow.jobs.security.steps.find((step) => step.id === 'semgrep').run;
    const gate = workflow.jobs.security.steps.find((step) =>
      step.name?.startsWith('Semgrep gate'),
    ).run;
    const python = spawnSync('python3', ['-I', '-S', '-c', 'import sys; print(sys.executable)'], {
      encoding: 'utf8',
    });
    assert.equal(python.status, 0);
    const runner = path.join(fixture.directory, 'runner');
    const source = path.join(fixture.directory, 'workflow-source');
    fs.mkdirSync(runner);
    fs.mkdirSync(path.join(source, 'scripts'), { recursive: true });
    const pipReceipt = path.join(fixture.directory, 'pip.json');
    const gateReceipt = path.join(fixture.directory, 'gate.json');
    const wrapper = `#!${python.stdout.trim()}\nimport json,pathlib,shutil,subprocess,sys\nargs=sys.argv[1:]\nassert args[:3]==['-I','-m','venv'] and len(args)==4\nsubprocess.run([${JSON.stringify(python.stdout.trim())},*args],check=True)\ninterpreter=pathlib.Path(args[3])/'bin/python'\nlocation=subprocess.check_output([str(interpreter),'-I','-c','import sysconfig; print(sysconfig.get_path("purelib"))'],text=True).strip()\nshutil.copytree(${JSON.stringify(fixture.installed)},pathlib.Path(location)/'semgrep')\nconsole=interpreter.parent/'semgrep'\nconsole.write_text('#!'+str(interpreter)+'\\nimport semgrep.console_scripts.entrypoint\\n')\nconsole.chmod(0o755)\npip=${JSON.stringify(`import json,pathlib,sys\nassert sys.argv[1:]==['--isolated','install','--quiet','--disable-pip-version-check','semgrep==1.0.0']\npathlib.Path(${JSON.stringify(pipReceipt)}).write_text(json.dumps({'interpreter':sys.executable,'prefix':sys.prefix,'isolated':sys.flags.isolated}))\n`)}\nshutil.rmtree(pathlib.Path(location)/'pip')\n(pathlib.Path(location)/'pip.py').write_text(pip)\n`;
    fs.writeFileSync(path.join(fixture.hostile, 'python3'), wrapper, { mode: 0o755 });
    fs.writeFileSync(
      path.join(source, 'scripts/run-semgrep.py'),
      `import importlib.util,sys\nspec=importlib.util.spec_from_file_location('producer',${JSON.stringify(PRODUCER)})\np=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)\ndef resolve(configs,version,destination):\n destination.write_text('{"rules":[]}')\n return {'version':version}\np.resolve_bundle=resolve\np.sources=lambda *args:[]\np.git=lambda cwd,args:(('a' if args[-1]=='HEAD' else 'b')*40).encode()\nsys.exit(p.cli())\n`,
    );
    fs.writeFileSync(
      path.join(source, 'scripts/check-semgrep-findings.mjs'),
      `import assert from 'node:assert/strict';\nimport fs from 'node:fs';\nimport process from 'node:process';\nimport { runCoverageScanner } from ${JSON.stringify(new URL('./lib/semgrep-coverage.mjs', import.meta.url).href)};\nconst argv=process.argv.slice(2);\nassert.equal(argv[argv.indexOf('--expected-version')+1],'1.0.0');\nassert.equal(argv[argv.indexOf('--rule-bundle')+1],${JSON.stringify(path.join(runner, 'semgrep-analysis/rules.json'))});\nassert.equal(argv[argv.indexOf('--source-context')+1],${JSON.stringify(path.join(runner, 'semgrep-analysis/source-context.json'))});\nconst options={cwd:process.cwd(),env:{PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:'1'},directory:${JSON.stringify(runner)}};\nconst version=await runCoverageScanner(['--version'],options);\nassert.equal(version.code,0);\nassert.equal(version.stdout.trim(),'1.0.0');\nconst report=${JSON.stringify(path.join(fixture.directory, 'coverage-report.json'))};\nconst scan=await runCoverageScanner(['scan','--output',report],options);\nassert.equal(scan.code,0);\nfs.writeFileSync(${JSON.stringify(gateReceipt)},JSON.stringify(JSON.parse(fs.readFileSync(report,'utf8')).fixtureIdentity));\n`,
    );
    const output = path.join(fixture.directory, 'github-output');
    const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', scan], {
      encoding: 'utf8',
      cwd: source,
      timeout: 30000,
      env: {
        ...process.env,
        PATH: fixture.hostile + path.delimiter + process.env.PATH,
        RUNNER_TEMP: runner,
        SEMGREP_VERSION: '1.0.0',
        GITHUB_OUTPUT: output,
        PYTHONPATH: fixture.cwd,
      },
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const installed = JSON.parse(fs.readFileSync(pipReceipt, 'utf8'));
    const scanned = JSON.parse(
      fs.readFileSync(path.join(source, 'semgrep-results.json'), 'utf8'),
    ).fixtureIdentity;
    assert.equal(installed.interpreter, path.join(runner, 'semgrep-venv/bin/python'));
    assert.equal(scanned.interpreter, installed.interpreter);
    assert.equal(installed.prefix, scanned.prefix);
    assert.equal(installed.isolated, 1);
    assert.equal(scanned.isolated, 1);
    assert.equal(fs.readFileSync(output, 'utf8'), 'count=0\n');
    const qualified = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', gate], {
      encoding: 'utf8',
      cwd: source,
      timeout: 15000,
      env: {
        ...process.env,
        PATH: fixture.hostile + path.delimiter + process.env.PATH,
        RUNNER_TEMP: runner,
        SEMGREP_VERSION: '1.0.0',
      },
    });
    assert.equal(qualified.status, 0, qualified.stdout + qualified.stderr);
    const covered = JSON.parse(fs.readFileSync(gateReceipt, 'utf8'));
    assert.equal(covered.interpreter, installed.interpreter);
    assert.equal(covered.prefix, installed.prefix);
    assert.equal(
      covered.module,
      path.join(
        installed.prefix,
        path.relative(path.join(fixture.directory, 'venv'), fixture.installed),
        'console_scripts/entrypoint.py',
      ),
    );
    assert.ok(!fs.existsSync(fixture.marker));
    const reused = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', scan], {
      encoding: 'utf8',
      cwd: source,
      timeout: 30000,
      env: { ...process.env, RUNNER_TEMP: runner, SEMGREP_VERSION: '1.0.0', GITHUB_OUTPUT: output },
    });
    assert.notEqual(reused.status, 0, 'workflow reused an unverified installation');
  } finally {
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});
