// Whole runs of `pnpm checks` on a small repository of their own, with a home and a state folder of
// their own, so that what is held here is what a person sees: the lanes, the exit code, the record.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const RUN = fileURLToPath(new URL('./run.mjs', import.meta.url));
// A person's own machine: `pnpm checks` refuses root outside a prepared cloud session.
const options = { skip: process.getuid?.() === 0 && 'root runs lanes as another user' };

const job = (steps, extra = '') => `    runs-on: ubuntu-24.04\n${extra}    steps:\n${steps}`;
const step = (run, extra = '') => `      - run: ${JSON.stringify(run)}\n${extra}`;

/** A repository with one job in each other workflow, and `jobs` in ci.yml. */
function repository(t, jobs) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'checks-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const place = (...names) => path.join(root, ...names);
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const repo = place('repo');
  const workflow = (body) => `on: push\njobs:\n${body}`;
  const listed = Object.entries(jobs(place))
    .map(([id, body]) => `  ${id}:\n${body}`)
    .join('\n');
  write(path.join(repo, '.github/workflows/ci.yml'), workflow(listed));
  for (const file of ['test-l1.yml', 'repo-operability.yml'])
    write(
      path.join(repo, '.github/workflows', file),
      workflow(`  other:\n${job(step('echo other'))}`),
    );
  write(path.join(repo, '.nvmrc'), process.versions.node.split('.')[0]);
  write(path.join(repo, 'rust-toolchain.toml'), '[toolchain]\nchannel = "1.0.0"\n');
  write(
    path.join(repo, 'package.json'),
    JSON.stringify({
      packageManager: 'pnpm@10.0.0',
      repository: { url: 'https://github.com/owner/repo.git' },
    }),
  );
  const environment = {
    PATH: process.env.PATH,
    HOME: place('home'),
    TMPDIR: os.tmpdir(),
    GIT_CONFIG_NOSYSTEM: '1',
    AGI_CHECKS_HOME: place('state'),
    AGI_HEAVY_LOCK_DIR: root,
    AGI_HEAVY_MIN_FREE_GB: '0',
    AGI_HEAVY_SLOTS: '2',
    AGI_UNLOCKED_MACHINE_GB: '1000000',
  };
  fs.mkdirSync(place('home'), { recursive: true });
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: environment,
    }).trim();
  git('init', '--quiet');
  const commit = (message) => {
    git('add', '.');
    git('commit', '--quiet', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const first = commit('first');
  git('update-ref', 'refs/remotes/origin/main', first);
  commit('change');
  return {
    place,
    write,
    git,
    commit,
    first,
    environment,
    checks: (...args) =>
      spawnSync(process.execPath, [RUN, ...args], {
        cwd: repo,
        encoding: 'utf8',
        env: environment,
        timeout: 120_000,
      }),
    start: (...args) =>
      spawn(process.execPath, [RUN, ...args], { cwd: repo, env: environment, stdio: 'ignore' }),
    record: () =>
      JSON.parse(
        fs.readFileSync(place('state/results', `${git('rev-parse', 'HEAD')}.json`), 'utf8'),
      ),
    log: (name) =>
      fs.readFileSync(
        place('state/logs', git('rev-parse', 'HEAD').slice(0, 12), `${name}.log`),
        'utf8',
      ),
  };
}

const quick = job(step('echo quick'));

test('a lane that runs out of time in a step that may fail has not passed', options, (t) => {
  const { checks, record } = repository(t, () => ({
    slow: job(
      `${step('sleep 60', '        name: May fail\n        continue-on-error: true\n')}${step('exit 1')}`,
      '    timeout-minutes: 0.02\n',
    ),
  }));
  const result = checks('--lane', 'ci/slow');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal(record().lanes['ci/slow'].result, 'timeout');
  assert.equal(record().lanes['ci/slow'].failingStep, 'May fail');
});

test('the status of a commit is green only for the base as it is now', options, (t) => {
  const { checks, git, commit, first } = repository(t, () => ({ quick }));
  const head = git('rev-parse', 'HEAD');
  const main = (commitId) => git('update-ref', 'refs/remotes/origin/main', commitId);

  assert.equal(checks().status, 0);
  const green = checks('--status');
  assert.equal(green.status, 0);
  assert.match(green.stdout, /\nGREEN: 3 of 3/);

  git('checkout', '--quiet', '--detach', first);
  main(commit('somebody else merged'));
  git('checkout', '--quiet', '--detach', head);
  const behind = checks('--status');
  assert.equal(behind.status, 1);
  assert.match(behind.stdout, /NOT GREEN[^\n]*\nNOT UP TO DATE: origin\/main has commits/);

  main(first);
  git('update-ref', 'refs/remotes/origin/feature-a', head);
  commit('on top of a branch');
  assert.equal(checks('--base', 'feature-a').status, 0);
  const otherBase = checks('--status');
  assert.equal(otherBase.status, 1);
  assert.match(otherBase.stdout, /NOT UP TO DATE: the lanes were chosen against/);
  assert.equal(JSON.parse(checks('--status', '--json').stdout).green, false);

  main(git('rev-parse', 'HEAD'));
  const merged = checks('--status');
  assert.equal(merged.status, 1);
  assert.match(merged.stdout, /NOT UP TO DATE: the lanes were chosen against origin\/feature-a/);
});

test('a commit on main is green for the change it brought, or for every lane', options, (t) => {
  const { checks, git } = repository(t, () => ({ quick }));
  const main = (commitId) => git('update-ref', 'refs/remotes/origin/main', commitId);
  assert.equal(checks().status, 0);
  main(git('rev-parse', 'HEAD'));
  assert.equal(checks('--status').status, 0, 'its change was checked before it was merged');

  git('commit', '--quiet', '--allow-empty', '-m', 'nobody checked this');
  main(git('rev-parse', 'HEAD'));
  checks();
  const itself = checks('--status');
  assert.equal(itself.status, 1);
  assert.match(itself.stdout, /NOT UP TO DATE: this commit was already on origin\/main/);

  git('commit', '--quiet', '--allow-empty', '-m', 'merges it, with the same files');
  main(git('rev-parse', 'HEAD'));
  const merge = checks('--status');
  assert.equal(merge.status, 1, merge.stdout);
  assert.match(merge.stdout, /the same files as[^]*NOT UP TO DATE: this commit was already/);
  assert.equal(checks('--all').status, 0);
  assert.equal(checks('--status').status, 0);
});

test('a lane that failed on a commit counts until it passes', options, async (t) => {
  const { checks, start, record, place, write } = repository(t, (path_) => ({
    quick,
    aside: job(
      step(`[ ! -e '${path_('hold')}' ] || sleep 60; [ -e '${path_('repaired')}' ]`),
      "    if: github.event_name == 'push'\n",
    ),
  }));
  assert.equal(checks('--all').status, 1);
  write(place('hold'), '');
  const before = record().updatedAt;
  const again = start('--all');
  const ended = new Promise((resolve) => again.once('exit', resolve));
  for (let tries = 0; tries < 300 && record().updatedAt === before; tries += 1) await sleep(100);
  again.kill('SIGINT');
  assert.equal(await ended, 130);
  fs.rmSync(place('hold'));
  const narrower = checks();
  assert.equal(narrower.status, 1, narrower.stdout);
  assert.match(narrower.stdout, /ci\/aside +failed/);
  assert.match(narrower.stdout, /\nNOT GREEN: 3 of 4/);
  assert.equal(checks('--status').status, 1);
  write(place('repaired'), '');
  assert.equal(checks('--all').status, 0);
  assert.equal(checks('--status').status, 0);
});

test('a lane that never gets its turn does not keep an older pass', options, async (t) => {
  const { checks, start, record, place, write } = repository(t, (path_) => ({
    first: job(step(`[ ! -e '${path_('hold')}' ] || sleep 60`), '    timeout-minutes: 1\n'),
    second: job(step('echo second'), '    timeout-minutes: 2\n'),
  }));
  assert.equal(checks('--lane', 'ci/').status, 0);
  assert.equal(record().lanes['ci/second'].result, 'passed');
  write(place('hold'), '');
  const before = record().updatedAt;
  const again = start('--fresh', '--jobs', '1', '--lane', 'ci/');
  const ended = new Promise((resolve) => again.once('exit', resolve));
  for (let tries = 0; tries < 300 && record().updatedAt === before; tries += 1) await sleep(100);
  await sleep(1000);
  again.kill('SIGINT');
  assert.equal(await ended, 130);
  assert.deepEqual(record().lanes, {});
  assert.equal(checks('--status').status, 1);
});

test('with --lane the exit code speaks for those lanes alone', options, (t) => {
  const { checks } = repository(t, () => ({ quick, broken: job(step('exit 3')) }));
  const asked = checks('--lane', 'ci/quick');
  assert.equal(asked.status, 0);
  assert.match(asked.stdout, /\nNOT GREEN: 1 of 4/);
  assert.equal(checks('--status').status, 1);
  assert.match(checks('--help').stdout, /0 can stand under a table that says NOT GREEN/);
});

test('a lane asked for that cannot run here is not a success', options, (t) => {
  const { checks } = repository(t, () => ({
    quick,
    elsewhere: quick.replace('ubuntu-24.04', 'windows-2025'),
  }));
  const asked = checks('--lane', 'ci/quick', '--lane', 'ci/elsewhere');
  assert.equal(asked.status, 1, asked.stdout);
  assert.match(asked.stdout, /ci\/elsewhere: no lane of that name ran/);
  assert.equal(checks('--lane', 'ci/quick').status, 0);
});

test('a lane finds none of the sign-ins of the home it was started from', options, (t) => {
  const looks = [
    'echo "cargo at $CARGO_HOME"',
    'ls -A "$CARGO_HOME" "$HOME" "$HOME/Library/pnpm" "$HOME/.local/share/pnpm" 2>/dev/null || true',
    'echo "helpers:[$(git config --get-all credential.helper)]"',
    'echo "name:[$(git config user.name)]"',
    `printf 'protocol=https\\nhost=github.com\\n\\n' | GIT_ASKPASS=false git credential fill || echo 'no password'`,
    // Turbo hands a package's task few variables, so the file alone has to hold as well.
    'echo "last helper:[$(env -u GIT_CONFIG_NOSYSTEM git config --get credential.helper)]"',
    'echo "ssh:[$(git config core.sshCommand)]"',
    'echo "token:[${CARGO_REGISTRY_TOKEN:-}]"',
    'for p in $REFUSED; do $p install x && exit 1; done; true',
  ].join('\n');
  const { checks, environment, place, write, log } = repository(t, () => ({
    looks: job(step(looks, '        env: { REFUSED: sudo brew apt-get }\n')),
  }));
  const secret = 'NOT_A_REAL_SIGN_IN';
  for (const file of [
    '.cargo/credentials.toml',
    '.cargo/config.toml',
    '.npmrc',
    'Library/pnpm/auth.ini',
    '.local/share/pnpm/auth.ini',
  ])
    write(place('home', file), secret);
  write(place('home/.cargo/registry/index'), 'downloads');
  write(
    place('home/.gitconfig'),
    `[user]\n\tname = ${secret}\n[credential]\n\thelper = "!echo password=${secret}"\n`,
  );
  environment.CARGO_REGISTRY_TOKEN = secret;
  const result = checks('--lane', 'ci/looks');
  const text = log('ci-looks');
  assert.equal(result.status, 0, text);
  assert.doesNotMatch(text, new RegExp(secret));
  assert.doesNotMatch(text, /credentials\.toml|auth\.ini|npmrc/);
  assert.match(text, /^registry$/m);
  assert.match(text, /^helpers:\[\]$/m);
  assert.match(text, /^name:\[\]$/m);
  assert.match(text, /^no password$/m);
  assert.match(text, /^last helper:\[\]$/m);
  assert.match(text, /^ssh:\[false\]$/m);
  assert.equal(text.match(/pnpm checks never runs/g).length, 3);
  assert.doesNotMatch(text, new RegExp(`cargo at ${place('home')}`));
});
