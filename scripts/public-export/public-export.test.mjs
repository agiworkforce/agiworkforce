import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { initSandboxRepository, sandboxGitEnv } from '../lib/sandbox-git.mjs';
import { assembleTarget, loadTargets } from './assemble.mjs';
import {
  APP_PICKER,
  issueFormProblems,
  publicWorkflowProblems,
  readmeStatusProblems,
  siteSurfaceStatus,
} from './check-public-export.mjs';
import { denyCheck, neverExportCategories } from './deny-check.mjs';
import { BOT_NAME, TOKEN_ENV, prepare, push } from './publish.mjs';

// Credentials are assembled from pieces so this file never holds one the repository scanner reads.
const shape = (...parts) => parts.join('');
const ANTHROPIC = shape('sk', '-ant-', 'api03-R2vQx7LmNp4TzWkYbHgJdF6sCa9eXuP3');
const GITHUB = shape('gh', 'p_', 'QzLmNpTzWkYbHgJdF6sCa9eXuP3vRtBnMkLq');
const PEM = shape('-----BEGIN RSA ', 'PRIVATE KEY-----');
const DATABASE_URL = shape(
  'postgres',
  '://',
  'admin',
  ':',
  'Tq7vLm2pXz9w',
  '@',
  'db.internal.corp/app',
);

const STAGING = 'public-repos/front';

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFiles(root, files) {
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  }
}

/** Runs the deny check on a tree whose every file is allowlisted and copied from staging, so only
 * the rule under test can fire. */
function check(files, { allow, sources } = {}) {
  const dir = tempDir('deny-tree-');
  try {
    writeFiles(dir, files);
    const names = Object.keys(files).sort();
    return denyCheck(dir, {
      allow: allow ?? names,
      staging: STAGING,
      sources:
        sources ??
        Object.fromEntries(names.map((rel) => [rel, { kind: 'copy', from: `${STAGING}/${rel}` }])),
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const has = (errors, fragment) =>
  assert.ok(
    errors.some((error) => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}, got:\n${errors.join('\n')}`,
  );

test('a clean tree passes', () => {
  assert.deepEqual(
    check({ 'README.md': '# Hello\n', '.github/ISSUE_TEMPLATE/bug.yml': 'name: Bug\n' }),
    [],
  );
});

test('every never-export category is refused by its published path', () => {
  const cases = {
    'apps/web/app/page.tsx': 'application source',
    'packages/ui/index.ts': 'application source',
    'crates/core/src/lib.rs': 'application source',
    'services/signaling/index.ts': 'application source',
    'infrastructure/main.tf': 'application source',
    'audit/registers/known-flaws.md': 'internal records',
    'knowledge-base/README.md': 'internal records',
    'docs/research/leaders.md': 'internal records',
    'docs/work/state.md': 'internal records',
    'PLAN.md': 'internal plans',
    'DPDP_PROGRESS.md': 'internal plans',
    'AGENTS.md': 'agent rules',
    'docs/CLAUDE.md': 'agent rules',
    '.claude/settings.json': 'agent configuration',
    '.agents/skills/a/SKILL.md': 'agent configuration',
    'scripts/founder/setup.sh': 'founder scripts',
    'tools/deploy-prod.sh': 'deploy or provisioning script',
    'ops/provision-db.mjs': 'deploy or provisioning script',
    '.env': 'environment files',
    '.env.example': 'environment files',
    'config/.env.production': 'environment files',
    'docs/pricing.md': 'prices and costs',
    'notes/unit-economics.md': 'prices and costs',
    'catalog/models.curation.json': 'model catalog curation',
    'model-families.json': 'model catalog curation',
    'certs/server.pem': 'key material',
    id_ed25519: 'key material',
    'node_modules/x/index.js': 'repository internals',
  };
  for (const [rel, category] of Object.entries(cases)) {
    has(check({ [rel]: 'harmless text\n' }), `${rel}: is on the never-export list (${category})`);
  }
});

test('case variants do not slip past the never-export list', () => {
  has(check({ 'Apps/Web/page.tsx': 'x\n' }), 'application source');
  has(check({ 'Plan.md': 'x\n' }), 'internal plans');
  has(check({ 'docs/Agents.MD': 'x\n' }), 'agent rules');
  has(check({ '.ENV.local': 'x\n' }), 'environment files');
});

test('a file copied from outside the staging folder is refused, whatever its published name', () => {
  const leak = (from) =>
    check({ 'notes.md': 'x\n' }, { sources: { 'notes.md': { kind: 'copy', from } } });
  for (const [from, category] of [
    ['apps/web/lib/billing.ts', 'application source'],
    ['.github/workflows/deploy-production.yml', 'code repository workflows'],
    ['scripts/check-secrets.mjs', 'internal scripts'],
    ['audit/plan/waves.md', 'internal records'],
    ['tools/skill-vetting/README.md', 'application source'],
  ]) {
    const errors = leak(from);
    has(errors, 'outside the staging folder');
    has(errors, `which is on the never-export list (${category})`);
  }
  assert.deepEqual(
    neverExportCategories('apps/web/public/install.sh', { source: true }),
    [],
    'a file the site already serves publicly may be copied',
  );
  has(
    check(
      { 'x.md': 'x\n' },
      { sources: { 'x.md': { kind: 'copy', from: `${STAGING}/../../PLAN.md` } } },
    ),
    'outside the staging folder',
  );
});

test('a file with no recorded origin or an unknown origin is refused', () => {
  has(check({ 'README.md': 'x\n' }, { sources: {} }), 'has no recorded origin');
  has(
    check({ 'README.md': 'x\n' }, { sources: { 'README.md': { kind: 'fetched' } } }),
    'unknown origin kind',
  );
});

test('secrets are refused in any exported file', () => {
  has(check({ 'README.md': `key ${ANTHROPIC}\n` }), 'Anthropic API key');
  has(check({ 'docs/setup.md': `token ${GITHUB}\n` }), 'GitHub token');
  has(check({ 'notes.txt': `${PEM}\nMIIE\n` }), 'PEM private key');
  has(
    check({ 'example.md': `DATABASE_URL=${DATABASE_URL}\n` }),
    'Postgres/Redis URL with password',
  );
});

test('a .gitignore in the export cannot hide a secret from the scan', () => {
  has(
    check({
      '.gitignore': 'hidden.txt\nbuild/\n',
      'hidden.txt': `${ANTHROPIC}\n`,
      'build/out.txt': 'x\n',
    }),
    'Anthropic API key',
  );
});

test('a file the scanner would skip cannot be published', () => {
  has(check({ 'pnpm.lock': `${ANTHROPIC}\n` }), 'secret scan read 0 of 1 files');
  has(
    check({ 'logo.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]) }),
    'is not UTF-8 text',
  );
  has(check({ 'big.txt': 'a'.repeat(2 * 1024 * 1024 + 1) }), 'over the');
  has(
    check({ 'scripts/secret-scan-allowlist.json': '{"entries":[]}\n' }),
    'would blind the secret scanner',
  );
  has(check({ 'scripts/check-secrets.mjs': 'x\n' }), 'would blind the secret scanner');
});

test('the allowlist is exact in both directions', () => {
  has(
    check({ 'README.md': 'x\n', 'extra.md': 'x\n' }, { allow: ['README.md'] }),
    'extra.md: is not on the allowlist',
  );
  has(
    check({ 'README.md': 'x\n' }, { allow: ['LICENSE.md', 'README.md'] }),
    'LICENSE.md: is on the allowlist but was not produced',
  );
});

test('symbolic links and developer paths are refused', () => {
  const dir = tempDir('deny-link-');
  try {
    writeFiles(dir, { 'README.md': 'x\n' });
    fs.symlinkSync('/etc/hosts', path.join(dir, 'hosts'));
    const errors = denyCheck(dir, {
      allow: ['README.md', 'hosts'],
      staging: STAGING,
      sources: { 'README.md': { kind: 'copy', from: `${STAGING}/README.md` } },
    });
    has(errors, 'hosts: is a symbolic link');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  has(
    check({ 'README.md': 'see /Users/someone/work/notes\n' }),
    "names a developer's home directory",
  );
});

// A miniature repository with the layout the export reads.
function fixtureRepo({ targetOverrides = {}, staged = {} } = {}) {
  const root = tempDir('public-export-repo-');
  initSandboxRepository(root, { stdio: 'ignore' });
  const target = {
    id: 'front',
    repo: 'acme/front',
    branch: 'main',
    enabled: true,
    staging: STAGING,
    generated: { 'CHANGELOG.md': 'changelog', 'install.sh': 'install-sh' },
    allow: ['CHANGELOG.md', 'README.md', 'install.sh'],
    pendingOwnerApproval: [],
    ...targetOverrides,
  };
  writeFiles(root, {
    'scripts/public-export/targets.json': JSON.stringify({
      siteUrl: 'https://example.com',
      targets: [target],
    }),
    'apps/web/lib/changelog-entries.ts': [
      'export interface Release { date: string; headline: string; body: string[] }',
      "export const RELEASES: readonly Release[] = [{ date: '2026-01-02', headline: 'First', body: ['One thing.'] }];",
      "export function releasePath(release: Pick<Release, 'date'>): string { return `/release-notes/${release.date}`; }",
      '',
    ].join('\n'),
    'apps/web/public/install.sh': '#!/bin/bash\necho install\n',
    [`${STAGING}/README.md`]: '# Front\n',
    ...staged,
  });
  return root;
}

test('assembly produces the staging files and the generated files, with origins', async () => {
  const root = fixtureRepo();
  const out = tempDir('assembled-');
  try {
    const config = loadTargets(root);
    const manifest = await assembleTarget(root, config, config.targets[0], out);
    assert.deepEqual(Object.keys(manifest.sources).sort(), [
      'CHANGELOG.md',
      'README.md',
      'install.sh',
    ]);
    assert.equal(manifest.sources['README.md'].from, `${STAGING}/README.md`);
    const changelog = fs.readFileSync(path.join(out, 'CHANGELOG.md'), 'utf8');
    assert.match(
      changelog,
      /## 2026-01-02: First\n\n- One thing\.\n\n\[Read on the site\]\(https:\/\/example\.com\/release-notes\/2026-01-02\)/,
    );
    assert.equal(fs.statSync(path.join(out, 'install.sh')).mode & 0o111, 0o111);
    assert.deepEqual(denyCheck(out, manifest), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('a new staging file that is not allowlisted stops prepare', async () => {
  const root = fixtureRepo({ staged: { [`${STAGING}/notes.md`]: 'x\n' } });
  const out = tempDir('prepared-');
  try {
    await assert.rejects(
      prepare({ repoRoot: root, outDir: out, log: () => {} }),
      /notes\.md: is not on the allowlist/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('the config refuses unknown generators, unsorted allowlists and staging outside public-repos', () => {
  const bad = [
    [
      { generated: { 'x.md': 'fetch-anything' }, allow: ['README.md', 'x.md'] },
      /unknown generator/,
    ],
    [{ allow: ['install.sh', 'README.md', 'CHANGELOG.md'] }, /sorted/],
    [{ staging: 'apps/web' }, /staging must be a folder directly under public-repos/],
    [{ allow: ['CHANGELOG.md', 'README.md', 'docs/*', 'install.sh'] }, /no patterns|sorted|clean/],
  ];
  for (const [overrides, pattern] of bad) {
    const root = fixtureRepo({ targetOverrides: overrides });
    try {
      assert.throws(() => loadTargets(root), pattern);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

function bareRemote(remoteRoot, repo) {
  const dir = path.join(remoteRoot, `${repo}.git`);
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main'], {
    cwd: dir,
    env: sandboxGitEnv(),
  });
  return dir;
}

function remoteGit(dir, args) {
  return execFileSync('git', ['--git-dir', dir, ...args], {
    encoding: 'utf8',
    env: sandboxGitEnv(),
  }).trim();
}

test('publish mirrors the export into an empty repository, as the bot, then does nothing when unchanged', async () => {
  const root = fixtureRepo();
  const out = tempDir('prepared-');
  const remotes = tempDir('remotes-');
  try {
    const remote = bareRemote(remotes, 'acme/front');
    await prepare({ repoRoot: root, outDir: out, log: () => {} });
    assert.deepEqual(
      push({ fromDir: out, release: 'v-cli-1.2.3', remoteRoot: remotes, log: () => {} }),
      [{ pushed: true }],
    );
    assert.equal(
      remoteGit(remote, ['log', '-1', '--format=%an|%s', 'main']),
      `${BOT_NAME}|Publish v-cli-1.2.3`,
    );
    assert.deepEqual(remoteGit(remote, ['ls-tree', '-r', '--name-only', 'main']).split('\n'), [
      'CHANGELOG.md',
      'README.md',
      'install.sh',
    ]);
    assert.match(remoteGit(remote, ['ls-tree', 'main', 'install.sh']), /^100755 /);

    assert.deepEqual(
      push({ fromDir: out, release: 'v-cli-1.2.4', remoteRoot: remotes, log: () => {} }),
      [{ pushed: false }],
    );
    assert.equal(remoteGit(remote, ['rev-list', '--count', 'main']), '1');
  } finally {
    for (const dir of [root, out, remotes]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('publish deletes a file that left the export', async () => {
  const root = fixtureRepo({
    targetOverrides: { allow: ['CHANGELOG.md', 'README.md', 'SUPPORT.md', 'install.sh'] },
    staged: { [`${STAGING}/SUPPORT.md`]: 'help\n' },
  });
  const out = tempDir('prepared-');
  const remotes = tempDir('remotes-');
  try {
    const remote = bareRemote(remotes, 'acme/front');
    await prepare({ repoRoot: root, outDir: out, log: () => {} });
    push({ fromDir: out, release: 'v-ext-1.0.0', remoteRoot: remotes, log: () => {} });

    fs.rmSync(path.join(root, STAGING, 'SUPPORT.md'));
    const config = JSON.parse(
      fs.readFileSync(path.join(root, 'scripts/public-export/targets.json'), 'utf8'),
    );
    config.targets[0].allow = ['CHANGELOG.md', 'README.md', 'install.sh'];
    fs.writeFileSync(path.join(root, 'scripts/public-export/targets.json'), JSON.stringify(config));
    await prepare({ repoRoot: root, outDir: out, log: () => {} });
    push({ fromDir: out, release: 'v-ext-1.0.1', remoteRoot: remotes, log: () => {} });
    assert.deepEqual(remoteGit(remote, ['ls-tree', '-r', '--name-only', 'main']).split('\n'), [
      'CHANGELOG.md',
      'README.md',
      'install.sh',
    ]);
  } finally {
    for (const dir of [root, out, remotes]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('publish checks the tree it commits again, so a file slipped in after prepare never reaches the remote', async () => {
  const root = fixtureRepo();
  const out = tempDir('prepared-');
  const remotes = tempDir('remotes-');
  try {
    const remote = bareRemote(remotes, 'acme/front');
    await prepare({ repoRoot: root, outDir: out, log: () => {} });
    fs.writeFileSync(path.join(out, 'front', 'tree', 'README.md'), `# Front\n${ANTHROPIC}\n`);
    fs.writeFileSync(path.join(out, 'front', 'tree', 'AGENTS.md'), 'rules\n');
    assert.throws(
      () => push({ fromDir: out, release: 'v-cli-2.0.0', remoteRoot: remotes, log: () => {} }),
      (error) =>
        /Anthropic API key/.test(error.message) &&
        /AGENTS\.md: is not on the allowlist/.test(error.message),
    );
    assert.equal(remoteGit(remote, ['for-each-ref']), '', 'nothing was pushed');
  } finally {
    for (const dir of [root, out, remotes]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('publish refuses while the owner has not approved, without a token, and with a bad release name', async () => {
  const root = fixtureRepo({ targetOverrides: { pendingOwnerApproval: ['README.md'] } });
  const out = tempDir('prepared-');
  try {
    await prepare({ repoRoot: root, outDir: out, log: () => {} });
    assert.throws(
      () => push({ fromDir: out, release: 'v-cli-1.0.0', token: 'x', log: () => {} }),
      /waiting for the owner to approve README\.md/,
    );

    const manifestPath = path.join(out, 'front', 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.pendingOwnerApproval = [];
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    assert.throws(
      () => push({ fromDir: out, release: 'v-cli-1.0.0', token: '', log: () => {} }),
      new RegExp(`${TOKEN_ENV} is not set`),
    );
    for (const release of ['', '$(id)', 'v 1', '-rf', 'a'.repeat(101)]) {
      assert.throws(
        () => push({ fromDir: out, release, token: 'x', log: () => {} }),
        /Release name/,
      );
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

const GOOD_WORKFLOW = `name: Triage
on:
  issues:
    types: [opened]
permissions:
  contents: read
jobs:
  label:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      issues: write
    steps:
      - uses: actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3 # v9.0.0
        with:
          script: |
            core.info(context.payload.issue.title);
`;

test('public repository workflows are labelling and housekeeping only', () => {
  assert.deepEqual(publicWorkflowProblems('w.yml', GOOD_WORKFLOW), []);
  const bad = [
    [
      GOOD_WORKFLOW.replace('@3a2844b7e9c422d3c10d287c895573f7108da1b3', '@v9'),
      'not to a 40 character commit sha',
    ],
    [GOOD_WORKFLOW.replace('issues: write', 'contents: write'), 'may write contents'],
    [
      GOOD_WORKFLOW.replace('  contents: read\njobs', '  contents: write\njobs'),
      'read-only permissions at the top',
    ],
    [
      GOOD_WORKFLOW.replace('issues:\n    types', 'pull_request_target:\n    types'),
      'triggered by pull_request_target',
    ],
    [GOOD_WORKFLOW.replace('issues:\n    types', 'push:\n    types'), 'triggered by push'],
    [
      GOOD_WORKFLOW.replace(
        'core.info(context.payload.issue.title)',
        'core.info("${{ github.event.issue.title }}")',
      ),
      'interpolates an expression',
    ],
    [GOOD_WORKFLOW.replace('    timeout-minutes: 5\n', ''), 'no timeout-minutes'],
    [
      GOOD_WORKFLOW.replace('core.info(context.payload.issue.title)', 'core.info(process.env.T)') +
        '        env:\n          T: ${{ secrets.TOKEN }}\n',
      'reads a secret',
    ],
  ];
  for (const [text, fragment] of bad) has(publicWorkflowProblems('w.yml', text), fragment);
});

test('issue forms keep blank issues off and the six-app picker', () => {
  const picker = (options) =>
    `name: Bug\nbody:\n  - type: dropdown\n    id: app\n    attributes:\n      label: App\n      options:\n${options.map((o) => `        - ${o}`).join('\n')}\n`;
  const config =
    'blank_issues_enabled: false\ncontact_links:\n  - name: Help\n    url: https://example.com\n    about: Help\n';
  assert.deepEqual(
    issueFormProblems({
      '.github/ISSUE_TEMPLATE/bug.yml': picker(APP_PICKER),
      '.github/ISSUE_TEMPLATE/config.yml': config,
    }),
    [],
  );
  has(
    issueFormProblems({
      '.github/ISSUE_TEMPLATE/bug.yml': picker(APP_PICKER.slice(0, 5)),
      '.github/ISSUE_TEMPLATE/config.yml': config,
    }),
    'app picker must be a dropdown',
  );
  has(
    issueFormProblems({
      '.github/ISSUE_TEMPLATE/bug.yml': picker(APP_PICKER),
      '.github/ISSUE_TEMPLATE/config.yml': config.replace('false', 'true'),
    }),
    'blank_issues_enabled: false',
  );
});

test('the README must agree with the site on which apps are available', () => {
  const source = `export const SURFACE_STATUS = {\n  web: AVAILABLE_NOW_LABEL,\n  desktop: COMING_SOON_LABEL,\n  cli: COMING_SOON_LABEL,\n  mobile: COMING_SOON_LABEL,\n  vscode: AVAILABLE_NOW_LABEL,\n  chrome: AVAILABLE_NOW_LABEL,\n} as const;`;
  const status = siteSurfaceStatus(source);
  const readme = (desktop) =>
    `| App | Status | How |\n| --- | --- | --- |\n| Web | Available | x |\n| Chrome | Available | x |\n| VS Code | Available | x |\n| Desktop | ${desktop} | x |\n| CLI | Coming soon | x |\n| Mobile | Coming soon | x |\n`;
  assert.deepEqual(readmeStatusProblems(readme('Coming soon'), status), []);
  has(
    readmeStatusProblems(readme('Available'), status),
    'README.md says Desktop is "Available", the site says "Coming soon"',
  );
});

test('the staged front repository and the real targets.json pass', async () => {
  const out = tempDir('real-export-');
  try {
    const prepared = await prepare({ outDir: out, log: () => {} });
    assert.ok(prepared.some((manifest) => manifest.target === 'front'));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
