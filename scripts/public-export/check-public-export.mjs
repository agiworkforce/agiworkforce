#!/usr/bin/env node
// Pull-request gate for the public export: catches at review what the release-time export would
// refuse, plus the rules for content that is only ever read in the public repositories.
//
// 1. targets.json is valid, and every enabled target assembles and passes the deny check.
// 2. Workflows a public repository will run are labelling and housekeeping only: pinned actions,
//    read-only by default, at most `issues: write` on a job, no secrets, no pull-request or push
//    triggers, a timeout on every job, and no expression inside a script or shell.
//    The root workflow guards never read these, because they live outside .github/workflows.
// 3. Issue forms: blank issues off, and every app picker lists the six apps.
// 4. The front README states each app's availability as apps/web/lib/surface-status.ts does.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

import { resolvedPermissions, unpinnedAction, writeScopes } from '../check-workflow-hardening.mjs';
import { REPO_ROOT, loadTargets, stagingFiles } from './assemble.mjs';
import { prepare } from './publish.mjs';

export const APP_PICKER = ['Web', 'Desktop', 'Mobile', 'CLI', 'Chrome', 'VS Code'];

const PUBLIC_TRIGGERS = new Set(['issues', 'issue_comment', 'schedule', 'workflow_dispatch']);
const PUBLIC_WRITE_SCOPES = new Set(['issues']);

const SURFACE_STATUS_SOURCE = 'apps/web/lib/surface-status.ts';
const SURFACE_README_NAMES = {
  web: 'Web',
  desktop: 'Desktop',
  cli: 'CLI',
  mobile: 'Mobile',
  vscode: 'VS Code',
  chrome: 'Chrome',
};
const README_STATUS = { AVAILABLE_NOW_LABEL: 'Available', COMING_SOON_LABEL: 'Coming soon' };

function triggers(document) {
  const on = document?.on ?? document?.[true];
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return on.map(String);
  if (on && typeof on === 'object') return Object.keys(on);
  return [];
}

/** Problems with one workflow a public repository will run. */
export function publicWorkflowProblems(rel, text) {
  const problems = [];
  let document;
  try {
    document = parse(text);
  } catch (error) {
    return [`${rel}: is not parseable YAML (${String(error)})`];
  }
  if (/\bsecrets\./.test(text))
    problems.push(`${rel}: reads a secret; public repository workflows hold none`);
  const on = triggers(document);
  if (on.length === 0) problems.push(`${rel}: declares no trigger`);
  for (const trigger of on) {
    if (!PUBLIC_TRIGGERS.has(trigger)) {
      problems.push(
        `${rel}: is triggered by ${trigger}; only ${[...PUBLIC_TRIGGERS].join(', ')} are allowed`,
      );
    }
  }
  const top = document?.permissions;
  const topReadOnly =
    top && typeof top === 'object' && writeScopes(top).length === 0 && Object.keys(top).length > 0;
  if (!topReadOnly) problems.push(`${rel}: must declare read-only permissions at the top`);

  const jobs =
    document?.jobs && typeof document.jobs === 'object' ? Object.entries(document.jobs) : [];
  if (jobs.length === 0) problems.push(`${rel}: declares no jobs`);
  for (const [name, job] of jobs) {
    const id = `${rel}:${name}`;
    if (typeof job.uses === 'string') problems.push(`${id}: calls a reusable workflow`);
    const permissions = resolvedPermissions(document, job);
    if (permissions === null || typeof permissions !== 'object') {
      problems.push(`${id}: has no explicit permissions`);
    } else {
      for (const scope of writeScopes(permissions)) {
        if (!PUBLIC_WRITE_SCOPES.has(scope))
          problems.push(`${id}: may write ${scope}; only issues is allowed`);
      }
    }
    if (!(typeof job['timeout-minutes'] === 'number' && job['timeout-minutes'] > 0)) {
      problems.push(`${id}: has no timeout-minutes`);
    }
    for (const step of Array.isArray(job.steps) ? job.steps : []) {
      if (typeof step?.uses === 'string') {
        const unpinned = unpinnedAction(step.uses);
        if (unpinned) problems.push(`${id}: ${unpinned}`);
      }
      for (const code of [step?.run, step?.with?.script]) {
        if (typeof code === 'string' && code.includes('${{')) {
          problems.push(
            `${id}: interpolates an expression into code; read it from the event payload instead`,
          );
        }
      }
    }
  }
  return problems;
}

/** Problems with the issue forms of one staging folder. */
export function issueFormProblems(files) {
  const problems = [];
  const forms = Object.entries(files).filter(([rel]) => rel.startsWith('.github/ISSUE_TEMPLATE/'));
  if (forms.length === 0) return problems;
  const config = files['.github/ISSUE_TEMPLATE/config.yml'];
  if (config === undefined) {
    problems.push('.github/ISSUE_TEMPLATE/config.yml is missing');
  } else {
    const parsed = parse(config);
    if (parsed?.blank_issues_enabled !== false)
      problems.push('config.yml must set blank_issues_enabled: false');
    if (!Array.isArray(parsed?.contact_links) || parsed.contact_links.length === 0) {
      problems.push('config.yml must list contact links');
    }
  }
  let pickers = 0;
  for (const [rel, text] of forms) {
    if (rel.endsWith('config.yml')) continue;
    const form = parse(text);
    if (typeof form?.name !== 'string' || !Array.isArray(form?.body)) {
      problems.push(`${rel}: is not an issue form (name and body are required)`);
      continue;
    }
    for (const field of form.body) {
      if (field?.id !== 'app') continue;
      pickers += 1;
      const options = field?.attributes?.options;
      if (field.type !== 'dropdown' || JSON.stringify(options) !== JSON.stringify(APP_PICKER)) {
        problems.push(`${rel}: the app picker must be a dropdown of ${APP_PICKER.join(', ')}`);
      }
    }
  }
  if (!files['.github/ISSUE_TEMPLATE/bug.yml']) problems.push('the bug form bug.yml is missing');
  if (pickers === 0) problems.push('no issue form has an app picker');
  return problems;
}

/** The availability each app has in the site's surface status, as the README words it. */
export function siteSurfaceStatus(source) {
  const block = /export const SURFACE_STATUS = \{([^}]*)\}/.exec(source);
  if (!block) throw new Error(`${SURFACE_STATUS_SOURCE} no longer declares SURFACE_STATUS`);
  const status = {};
  for (const [, id, label] of block[1].matchAll(/(\w+):\s*(\w+)/g)) {
    if (!(label in README_STATUS))
      throw new Error(`${SURFACE_STATUS_SOURCE}: unknown status ${label}`);
    status[id] = README_STATUS[label];
  }
  return status;
}

export function readmeStatusProblems(readme, status) {
  const problems = [];
  for (const [id, name] of Object.entries(SURFACE_README_NAMES)) {
    const expected = status[id];
    if (!expected) {
      problems.push(`${SURFACE_STATUS_SOURCE} has no status for ${id}`);
      continue;
    }
    const row = new RegExp(
      `^\\|\\s*${name.replace(' ', '\\s')}\\s*\\|\\s*([^|]+?)\\s*\\|`,
      'm',
    ).exec(readme);
    if (!row) problems.push(`README.md has no row for ${name}`);
    else if (row[1] !== expected) {
      problems.push(`README.md says ${name} is "${row[1]}", the site says "${expected}"`);
    }
  }
  return problems;
}

async function main() {
  const errors = [];
  const config = loadTargets(REPO_ROOT);

  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'public-export-check-'));
  try {
    await prepare({ repoRoot: REPO_ROOT, outDir: out });
  } catch (error) {
    errors.push(error.message);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }

  for (const target of config.targets) {
    const files = {};
    for (const rel of stagingFiles(REPO_ROOT, target.staging)) {
      files[rel.slice(target.staging.length + 1)] = fs.readFileSync(
        path.join(REPO_ROOT, rel),
        'utf8',
      );
    }
    if (!target.enabled && Object.keys(files).length > 0 && target.allow.length === 0) {
      errors.push(`${target.staging} holds files but target ${target.id} allows none`);
    }
    for (const [rel, text] of Object.entries(files)) {
      if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel)) {
        errors.push(...publicWorkflowProblems(`${target.staging}/${rel}`, text));
      }
    }
    errors.push(...issueFormProblems(files).map((problem) => `${target.staging}: ${problem}`));
    const workflowsDir = path.join(REPO_ROOT, target.staging, '.github', 'workflows');
    if (fs.existsSync(workflowsDir)) {
      const pins = spawnSync('bash', ['scripts/check-action-pins.sh', workflowsDir], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: { ...process.env, VERIFY_ACTION_PIN_OBJECTS: '0' },
      });
      if (pins.status !== 0)
        errors.push(`${target.staging}: check-action-pins.sh failed\n${pins.stderr}`);
    }
    if (target.id === 'front') {
      const status = siteSurfaceStatus(
        fs.readFileSync(path.join(REPO_ROOT, SURFACE_STATUS_SOURCE), 'utf8'),
      );
      errors.push(
        ...readmeStatusProblems(files['README.md'] ?? '', status).map(
          (p) => `${target.staging}: ${p}`,
        ),
      );
    }
  }

  if (errors.length > 0) {
    console.error('Public export check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  const enabled = config.targets.filter((target) => target.enabled).map((target) => target.id);
  console.log(`Public export check passed (enabled targets: ${enabled.join(', ')}).`);
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message ?? error);
    process.exit(1);
  });
}
