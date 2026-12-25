import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = '.github/actions/disable-microsoft-apt-source/disable.sh';
const WORKFLOWS = path.join(ROOT, '.github/workflows');
const HOSTED = { RUNNER_OS: 'Linux', RUNNER_ENVIRONMENT: 'github-hosted' };
const NOTHING = 'No packages.microsoft.com apt source to disable.\n';
const MS_LINE =
  'deb [arch=amd64,arm64,armhf signed-by=/usr/share/keyrings/microsoft-prod.gpg] https://packages.microsoft.com/ubuntu/24.04/prod noble main';
const UBUNTU_SOURCES = [
  'Types: deb',
  'URIs: mirror+file:/etc/apt/apt-mirrors.txt',
  'Suites: noble noble-updates',
  'Components: main restricted universe multiverse',
  'Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg',
  '',
].join('\n');
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

// A fixture apt directory: files maps a path under it to its content.
function fixture(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'disable-ms-apt-'));
  mkdirSync(path.join(dir, 'sources.list.d'));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

function read(dir, name) {
  return readFileSync(path.join(dir, name), 'utf8');
}

function run(dir, env = HOSTED) {
  return spawnSync('bash', [path.join(ROOT, SCRIPT)], {
    cwd: ROOT,
    encoding: 'utf8',
    // A sudo that cannot be used unless a case names one: the test must never
    // reach the machine's real sudo.
    env: { PATH: process.env.PATH, AGI_APT_SUDO: 'false', AGI_APT_DIR: dir, ...env },
  });
}

function withFixture(files, body) {
  const dir = fixture(files);
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a one-line .list entry for packages.microsoft.com is commented out and reported', () => {
  withFixture({ 'sources.list.d/microsoft-prod.list': `${MS_LINE}\n` }, (dir) => {
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      `Disabled apt source in ${path.join(dir, 'sources.list.d/microsoft-prod.list')}: https://packages.microsoft.com/ubuntu/24.04/prod\n`,
    );
    assert.equal(read(dir, 'sources.list.d/microsoft-prod.list'), `# ${MS_LINE}\n`);
  });
});

test('in a multi-entry .list file only the Microsoft lines change, deb-src included', () => {
  const before = [
    '# a comment mentioning https://packages.microsoft.com/ubuntu/24.04/prod',
    'deb https://archive.ubuntu.com/ubuntu noble main',
    '  deb-src https://USER@Packages.Microsoft.com:443/ubuntu/24.04/prod noble main  # trailing',
    'deb[arch=amd64] https://packages.microsoft.com/repos/edge stable main',
    'deb https://download.docker.com/linux/ubuntu noble stable',
    '',
  ].join('\n');
  withFixture({ 'sources.list.d/mixed.list': before }, (dir) => {
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split('\n');
    assert.equal(lines.length, 2);
    assert.match(
      lines[0],
      /mixed\.list: https:\/\/USER@Packages\.Microsoft\.com:443\/ubuntu\/24\.04\/prod$/,
    );
    assert.match(lines[1], /mixed\.list: https:\/\/packages\.microsoft\.com\/repos\/edge$/);
    const after = read(dir, 'sources.list.d/mixed.list').split('\n');
    const original = before.split('\n');
    assert.equal(after[0], original[0]);
    assert.equal(after[1], original[1]);
    assert.equal(after[2], `# ${original[2]}`);
    assert.equal(after[3], `# ${original[3]}`);
    assert.equal(after[4], original[4]);
    assert.equal(after[5], '');
  });
});

test('the main sources.list is read as well', () => {
  withFixture({ 'sources.list': `deb https://packages.microsoft.com/x noble main\n` }, (dir) => {
    const result = run(dir);
    assert.match(result.stdout, /sources\.list: https:\/\/packages\.microsoft\.com\/x\n$/);
    assert.equal(read(dir, 'sources.list'), '# deb https://packages.microsoft.com/x noble main\n');
  });
});

test('a deb822 stanza gets Enabled: no and its neighbours stay byte for byte', () => {
  const microsoft = [
    'Types: deb',
    'URIs: https://packages.microsoft.com/ubuntu/24.04/prod',
    'Suites: noble',
    'Components: main',
    'Signed-By: /usr/share/keyrings/packages.microsoft.com.gpg',
  ].join('\n');
  const other = [
    'Types: deb',
    'URIs: https://download.docker.com/linux/ubuntu',
    'Suites: noble',
    'Components: stable',
  ].join('\n');
  const before = `${UBUNTU_SOURCES}\n# the Microsoft stanza\n${microsoft}\n\n${other}\n`;
  withFixture({ 'sources.list.d/extra.sources': before }, (dir) => {
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      `Disabled apt source in ${path.join(dir, 'sources.list.d/extra.sources')}: https://packages.microsoft.com/ubuntu/24.04/prod\n`,
    );
    assert.equal(
      read(dir, 'sources.list.d/extra.sources'),
      `${UBUNTU_SOURCES}\n# the Microsoft stanza\n${microsoft}\nEnabled: no\n\n${other}\n`,
    );
  });
});

test('a deb822 stanza with several Microsoft URIs, a continuation line and Enabled: yes', () => {
  const before = [
    'Types: deb',
    'URIs: https://packages.microsoft.com/a',
    ' https://packages.microsoft.com/b',
    'Enabled: yes',
    'Suites: noble',
    '',
  ].join('\n');
  withFixture({ 'sources.list.d/two.sources': before }, (dir) => {
    const result = run(dir);
    assert.deepEqual(
      result.stdout
        .trim()
        .split('\n')
        .map((line) => line.replace(/^.*two\.sources: /, '')),
      ['https://packages.microsoft.com/a', 'https://packages.microsoft.com/b'],
    );
    assert.equal(
      read(dir, 'sources.list.d/two.sources'),
      before.replace('Enabled: yes', 'Enabled: no'),
    );
  });
});

test('a stanza that mixes Microsoft with another host is left alone with a warning', () => {
  const before =
    'Types: deb\nURIs: https://packages.microsoft.com/a https://example.org/b\nSuites: noble\n';
  withFixture({ 'sources.list.d/mixed.sources': before }, (dir) => {
    const result = run(dir);
    assert.equal(result.status, 0);
    assert.match(
      result.stdout,
      /^::warning::.*mixed\.sources lists https:\/\/packages\.microsoft\.com\/a beside other hosts/,
    );
    assert.match(result.stdout, /No packages\.microsoft\.com apt source to disable\.\n$/);
    assert.equal(read(dir, 'sources.list.d/mixed.sources'), before);
  });
});

test('look-alike hosts and the host in a comment or a signed-by path are not matched', () => {
  const list = [
    'deb https://notpackages.microsoft.com/ubuntu noble main',
    'deb https://packages.microsoft.com.example.org/ubuntu noble main',
    'deb https://example.org/packages.microsoft.com noble main',
    'deb https://example.org/?host=packages.microsoft.com noble main',
    'deb [signed-by=/usr/share/keyrings/packages.microsoft.com.gpg] https://example.org/ubuntu noble main',
    'deb https://example.org/ubuntu noble main # https://packages.microsoft.com/ubuntu',
    '# deb https://packages.microsoft.com/ubuntu noble main',
    'deb mirror+file:/etc/apt/apt-mirrors.txt noble main',
    '',
  ].join('\n');
  const sources = [
    'Types: deb',
    'URIs: https://notpackages.microsoft.com/ubuntu https://packages.microsoft.com.example.org/x',
    'Signed-By: /usr/share/keyrings/packages.microsoft.com.gpg',
    '# URIs: https://packages.microsoft.com/ubuntu',
    'Suites: noble',
    '',
  ].join('\n');
  withFixture({ 'sources.list.d/a.list': list, 'sources.list.d/a.sources': sources }, (dir) => {
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, NOTHING);
    assert.equal(read(dir, 'sources.list.d/a.list'), list);
    assert.equal(read(dir, 'sources.list.d/a.sources'), sources);
  });
});

test('an entry that is already disabled is left alone and not reported', () => {
  const list = `# ${MS_LINE}\n`;
  const sources =
    'Types: deb\nURIs: https://packages.microsoft.com/ubuntu\nEnabled: no\nSuites: noble\n';
  withFixture({ 'sources.list.d/m.list': list, 'sources.list.d/m.sources': sources }, (dir) => {
    const result = run(dir);
    assert.equal(result.stdout, NOTHING);
    assert.equal(read(dir, 'sources.list.d/m.list'), list);
    assert.equal(read(dir, 'sources.list.d/m.sources'), sources);
    // A second run over a file the first run changed finds nothing more.
    writeFileSync(path.join(dir, 'sources.list.d/m2.list'), `${MS_LINE}\n`);
    assert.match(run(dir).stdout, /Disabled apt source/);
    assert.equal(run(dir).stdout, NOTHING);
  });
});

test('the runner image layout: Microsoft is disabled, the Ubuntu and other sources are not', () => {
  const docker = 'deb [arch=amd64] https://download.docker.com/linux/ubuntu noble stable\n';
  withFixture(
    {
      'sources.list.d/microsoft-prod.list': `${MS_LINE}\n`,
      'sources.list.d/ubuntu.sources': UBUNTU_SOURCES,
      'sources.list.d/docker.list': docker,
      'sources.list.d/microsoft-prod.list.save': `${MS_LINE}\n`,
    },
    (dir) => {
      const result = run(dir);
      assert.equal(result.stdout.trim().split('\n').length, 1);
      assert.equal(read(dir, 'sources.list.d/ubuntu.sources'), UBUNTU_SOURCES);
      assert.equal(read(dir, 'sources.list.d/docker.list'), docker);
      // apt ignores a name without .list or .sources, so the script does too.
      assert.equal(read(dir, 'sources.list.d/microsoft-prod.list.save'), `${MS_LINE}\n`);
    },
  );
});

test('no Microsoft entry prints one line; a missing directory is not an error', () => {
  withFixture({ 'sources.list.d/ubuntu.sources': UBUNTU_SOURCES }, (dir) => {
    const result = run(dir);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, NOTHING);
  });
  const missing = path.join(tmpdir(), 'disable-ms-apt-missing', 'apt');
  const result = run(missing);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, NOTHING);
});

test('an unreadable or unwritable file is a warning, never a failure', { skip: isRoot }, () => {
  const unreadable = `${MS_LINE}\n`;
  withFixture({ 'sources.list.d/unreadable.list': unreadable }, (dir) => {
    chmodSync(path.join(dir, 'sources.list.d/unreadable.list'), 0o000);
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /^::warning::Cannot read .*unreadable\.list; it is left as it is\.\n/,
    );
    chmodSync(path.join(dir, 'sources.list.d/unreadable.list'), 0o644);
    assert.equal(read(dir, 'sources.list.d/unreadable.list'), unreadable);
  });
  withFixture({ 'sources.list.d/readonly.list': `${MS_LINE}\n` }, (dir) => {
    chmodSync(path.join(dir, 'sources.list.d/readonly.list'), 0o444);
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /^::warning::Cannot write .*readonly\.list; it is left as it is\.\n/,
    );
    assert.match(result.stdout, /No packages\.microsoft\.com apt source to disable\.\n$/);
    assert.equal(read(dir, 'sources.list.d/readonly.list'), `${MS_LINE}\n`);
  });
});

test('sudo is used only for a file the caller cannot write', { skip: isRoot }, () => {
  withFixture(
    {
      'sources.list.d/own.list': `${MS_LINE}\n`,
      'sources.list.d/root-owned.list': `${MS_LINE}\n`,
    },
    (dir) => {
      const log = path.join(dir, 'sudo.log');
      const sudo = path.join(dir, 'fake-sudo');
      // Stands in for sudo: it records the call, makes the target writable the
      // way root would see it, and runs the command.
      writeFileSync(sudo, `#!/bin/sh\necho "$@" >> "${log}"\nchmod u+w "$2"\nexec "$@"\n`, {
        mode: 0o755,
      });
      chmodSync(path.join(dir, 'sources.list.d/root-owned.list'), 0o444);
      const result = run(dir, { ...HOSTED, AGI_APT_SUDO: sudo });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim().split('\n').length, 2);
      assert.equal(read(dir, 'sources.list.d/own.list'), `# ${MS_LINE}\n`);
      assert.equal(read(dir, 'sources.list.d/root-owned.list'), `# ${MS_LINE}\n`);
      const calls = readFileSync(log, 'utf8').trim().split('\n');
      assert.deepEqual(calls, [`tee ${path.join(dir, 'sources.list.d/root-owned.list')}`]);
    },
  );
});

// A stand-in for a tool the script calls, first on PATH.
function withFakeTool(name, body, run) {
  const bin = mkdtempSync(path.join(tmpdir(), 'disable-ms-apt-bin-'));
  try {
    writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
    run(`${bin}:${process.env.PATH}`);
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

test('an awk that rejects the program is a warning that says why, and the file is untouched', () => {
  withFixture({ 'sources.list.d/microsoft-prod.list': `${MS_LINE}\n` }, (dir) => {
    withFakeTool('awk', 'echo "awk: syntax error ::error::x at line 3" >&2; exit 2', (PATH) => {
      const result = run(dir, { ...HOSTED, PATH });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        result.stdout,
        `::warning::Cannot parse ${dir}/sources.list.d/microsoft-prod.list; it is left as it is. awk said: awk  syntax error   error  x at line 3 \n${NOTHING}`,
      );
      assert.equal(read(dir, 'sources.list.d/microsoft-prod.list'), `${MS_LINE}\n`);
    });
  });
});

test('a rewrite that lost lines never replaces the file', () => {
  const original = `deb http://archive.ubuntu.com/ubuntu noble main\n${MS_LINE}\n`;
  withFixture({ 'sources.list.d/mixed.list': original }, (dir) => {
    // Reports an entry as disabled but writes nothing to the output file.
    withFakeTool(
      'awk',
      'printf "D\\thttps://packages.microsoft.com/ubuntu/24.04/prod\\n"',
      (PATH) => {
        const result = run(dir, { ...HOSTED, PATH });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(
          result.stdout,
          `::warning::The rewritten ${dir}/sources.list.d/mixed.list lost lines; it is left as it is.\n${NOTHING}`,
        );
        assert.equal(read(dir, 'sources.list.d/mixed.list'), original);
      },
    );
  });
});

test('no scratch directory is a warning, and nothing is read or changed', () => {
  withFixture({ 'sources.list.d/microsoft-prod.list': `${MS_LINE}\n` }, (dir) => {
    const result = run(dir, { ...HOSTED, TMPDIR: path.join(dir, 'absent') });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      '::warning::No scratch directory; the apt sources are left as they are.\n',
    );
    assert.equal(read(dir, 'sources.list.d/microsoft-prod.list'), `${MS_LINE}\n`);
  });
});

test('nothing changes unless the runner is a GitHub-hosted Linux runner', () => {
  for (const env of [
    {},
    { RUNNER_OS: 'macOS', RUNNER_ENVIRONMENT: 'github-hosted' },
    { RUNNER_OS: 'Windows', RUNNER_ENVIRONMENT: 'github-hosted' },
    { RUNNER_OS: 'Linux', RUNNER_ENVIRONMENT: 'self-hosted' },
    { RUNNER_OS: 'Linux' },
    { RUNNER_ENVIRONMENT: 'github-hosted' },
    { CI: 'true', GITHUB_ACTIONS: 'true' },
  ]) {
    withFixture({ 'sources.list.d/microsoft-prod.list': `${MS_LINE}\n` }, (dir) => {
      const result = run(dir, env);
      assert.equal(result.status, 0, JSON.stringify(env));
      assert.match(result.stdout, /^Not a GitHub-hosted Linux runner;/, JSON.stringify(env));
      assert.equal(read(dir, 'sources.list.d/microsoft-prod.list'), `${MS_LINE}\n`);
    });
  }
});

// Every site that runs apt-get update or playwright install --with-deps must be
// preceded directly by the step below. A job that cannot take the step is named
// here with its reason; a stale entry fails too.
const EXCEPTIONS = new Map([
  [
    'release-desktop.yml#clean-install-linux',
    'runs in a ubuntu:24.04 container as root: the stock image has no Microsoft source and the repository is not checked out',
  ],
]);
const GUARD_STEP = {
  name: 'Disable the Microsoft apt source',
  shell: 'bash',
  run: `bash ${SCRIPT} ||\n  echo "::warning::The Microsoft apt source was not disabled; apt runs with every configured source."\n`,
};
// Every form that refreshes the package index: Playwright's two commands that
// install system dependencies, and apt or apt-get update with or without sudo.
const SITE =
  /playwright install\b[^\n]*--with-deps|playwright install-deps\b|^\s*(sudo\s+(-\S+\s+)*)?apt(-get)?\s+(-\S+\s+)*update\b/m;

function sites() {
  const found = [];
  for (const file of readdirSync(WORKFLOWS)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort()) {
    const workflow = parse(readFileSync(path.join(WORKFLOWS, file), 'utf8'));
    for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
      (job.steps ?? []).forEach((step, index) => {
        const code = (step.run ?? '')
          .split('\n')
          .filter((line) => !line.trim().startsWith('#'))
          .join('\n');
        if (SITE.test(code)) found.push({ file, id, job, workflow, step, index });
      });
    }
  }
  return found;
}

test('the site pattern catches each way a step refreshes the package index', () => {
  for (const line of [
    'pnpm exec playwright install --with-deps chromium',
    'pnpm exec playwright install chromium --with-deps',
    'npx playwright install-deps',
    'sudo apt-get update',
    'apt-get update',
    '  sudo apt-get -y update',
    'sudo apt update',
    'apt update',
    'sudo -E apt-get update',
  ])
    assert.ok(SITE.test(line), line);
  for (const line of [
    'pnpm exec playwright install chromium',
    'sudo apt-get install -y xvfb',
    'echo "run apt-get update first"',
    'pnpm update',
  ])
    assert.ok(!SITE.test(line), line);
});

test('every apt-get update and playwright install --with-deps step is preceded by the guard step', () => {
  const all = sites();
  assert.ok(all.length >= 20, `found only ${all.length} sites`);
  const excepted = new Set();
  for (const { file, id, job, workflow, step, index } of all) {
    const where = `${file}#${id} step "${step.name}"`;
    const key = `${file}#${id}`;
    if (EXCEPTIONS.has(key)) {
      excepted.add(key);
      assert.ok(job.container, `${where}: only a container job may be excepted`);
      continue;
    }
    assert.equal(job.container, undefined, `${where}: a container job needs an EXCEPTIONS entry`);
    if (/^windows-/.test(job['runs-on'])) {
      assert.equal(step.if, "runner.os == 'Linux'", `${where}: it would run apt on Windows`);
      continue;
    }
    assert.match(String(job['runs-on']), /ubuntu-|matrix\./, where);
    assert.equal(job.defaults?.run?.['working-directory'], undefined, where);
    assert.equal(workflow.defaults?.run?.['working-directory'], undefined, where);
    const before = job.steps[index - 1];
    assert.deepEqual(before, GUARD_STEP, `${where} is not directly preceded by the guard step`);
    const checkout = job.steps
      .slice(0, index - 1)
      .find((prior) => String(prior.uses).startsWith('actions/checkout@'));
    assert.ok(checkout, `${where}: the script is read from the checkout, which has not run yet`);
    assert.equal(
      checkout.with?.path,
      undefined,
      `${where}: the checkout is not at the workspace root, so the script path does not resolve`,
    );
  }
  for (const key of EXCEPTIONS.keys()) {
    assert.ok(excepted.has(key), `${key} is excepted but has no apt or playwright site`);
  }
});

test('the guard step is plain: it runs the script and cannot fail the job', () => {
  const guards = [];
  for (const file of readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name))) {
    const workflow = parse(readFileSync(path.join(WORKFLOWS, file), 'utf8'));
    for (const job of Object.values(workflow.jobs ?? {})) {
      for (const step of job.steps ?? []) {
        if (String(step.run ?? '').includes(SCRIPT)) guards.push(step);
      }
    }
  }
  assert.ok(guards.length >= 20);
  for (const step of guards) assert.deepEqual(step, GUARD_STEP);
});

test('the guard step, run as the workflow runs it off a hosted Linux runner, succeeds and changes nothing', () => {
  const result = spawnSync(
    'bash',
    ['--noprofile', '--norc', '-eo', 'pipefail', '-c', GUARD_STEP.run],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, RUNNER_OS: 'macOS', RUNNER_ENVIRONMENT: 'self-hosted' },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    'Not a GitHub-hosted Linux runner; the apt sources are left as they are.\n',
  );
});

test('a script that fails to start still leaves the job running, with a warning', () => {
  const broken = GUARD_STEP.run.replace(SCRIPT, '.github/actions/missing/disable.sh');
  const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', broken], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { PATH: process.env.PATH },
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^::warning::The Microsoft apt source was not disabled;/);
});
