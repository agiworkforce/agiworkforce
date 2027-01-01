import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

import { evaluateCondition } from '../remote-ci/expressions.mjs';
import { readWorkflows } from './ci-runners.mjs';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const PRIVATE_WORKFLOWS_PATH = 'scripts/config/private-workflows.json';

/**
 * The condition of a checking job. GitHub starts nothing by itself in a private repository, because
 * the checks run with `pnpm checks`; the owner can still start the workflow by hand. An event that
 * does not state the visibility counts as public, as in scripts/lib/ci-runners.mjs.
 */
export const PUBLIC_OR_BY_HAND =
  "github.event.repository.private != true || github.event_name == 'workflow_dispatch'";

const AUTOMATIC_EVENTS = ['push', 'pull_request', 'merge_group', 'schedule'];

export function loadPrivateWorkflows(repoRoot = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(repoRoot, PRIVATE_WORKFLOWS_PATH), 'utf8'));
}

/** The jobs GitHub would start for one event, following `if:` and `needs` as it does. */
export function jobsThatStart(document, { event, isPrivate }) {
  const started = new Map();
  const decide = (name) => {
    if (started.has(name)) return started.get(name);
    const job = document.jobs[name];
    const needs = [job.needs ?? []].flat();
    const results = needs.map((need) => [need, decide(need)]);
    const context = {
      // success() is false when a needed job was skipped.
      status: results.every(([, runs]) => runs) ? 'success' : 'skipped',
      values: {
        github: {
          event_name: event,
          ref: 'refs/heads/main',
          event: {
            repository: { private: isPrivate },
            pull_request: event === 'pull_request' ? { draft: false } : null,
          },
        },
        needs: Object.fromEntries(
          results.map(([need, runs]) => [
            need,
            { result: runs ? 'success' : 'skipped', outputs: {} },
          ]),
        ),
        vars: {},
        inputs: {},
      },
    };
    const runs = evaluateCondition(job.if, context);
    started.set(name, runs);
    return runs;
  };
  return Object.keys(document.jobs).filter(decide);
}

export function privateWorkflowErrors(workflows, config) {
  const errors = [];
  const lists = [config.byHand, Object.keys(config.switchedOff), Object.keys(config.unchanged)];
  const files = new Set(workflows.map(({ file }) => file));
  for (const file of files) {
    const count = lists.filter((list) => list.includes(file)).length;
    if (count !== 1)
      errors.push(
        `${PRIVATE_WORKFLOWS_PATH} must name ${file} in exactly one list; it is in ${count}`,
      );
  }
  for (const file of lists.flat())
    if (!files.has(file)) errors.push(`${PRIVATE_WORKFLOWS_PATH} names ${file}, which is gone`);
  for (const { file, text } of workflows) {
    if (!config.byHand.includes(file)) continue;
    const document = parse(text);
    if (!Object.hasOwn(document.on ?? {}, 'workflow_dispatch'))
      errors.push(`${file} has no workflow_dispatch, so a private repository cannot run it at all`);
    for (const event of AUTOMATIC_EVENTS.filter((name) => Object.hasOwn(document.on ?? {}, name))) {
      const started = jobsThatStart(document, { event, isPrivate: true });
      if (started.length)
        errors.push(
          `${file}: ${started.join(', ')} would run on ${event} in a private repository. Give it ` +
            `the condition ${PUBLIC_OR_BY_HAND}`,
        );
    }
  }
  return errors;
}

export function checkPrivateWorkflows(repoRoot = REPO_ROOT) {
  return privateWorkflowErrors(readWorkflows(repoRoot), loadPrivateWorkflows(repoRoot));
}
