import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const RUNNERS_PATH = 'scripts/config/ci-runners.json';
const WORKFLOW_DIR = '.github/workflows';

export function loadRunners(repoRoot = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(repoRoot, RUNNERS_PATH), 'utf8'));
}

// The visibility comes from the event payload, never from the variable alone: a repository that is
// public again, or an event that does not state its visibility, gets the GitHub-hosted image even
// if the variable is still set. `null == true` is false in a workflow expression.
export function runnerExpression(image, runners) {
  const entry = runners.images[image];
  if (!entry) throw new Error(`${RUNNERS_PATH} lists no image ${image}`);
  return (
    `\${{ github.event.repository.private == true && vars.${runners.variable} == '${runners.ownValue}' ` +
    `&& '${entry.own}' || '${image}' }}`
  );
}

function matrixValues(job, key) {
  const matrix = job.strategy?.matrix;
  if (!matrix || typeof matrix !== 'object') return null;
  if (Array.isArray(matrix[key])) return matrix[key].map(String);
  if (Array.isArray(matrix.include)) return matrix.include.map((entry) => String(entry?.[key]));
  return null;
}

export function requestedRunners(job) {
  const runsOn = job['runs-on'];
  if (typeof runsOn !== 'string') return null;
  const fromMatrix = /^\$\{\{ matrix\.([\w-]+) \}\}$/.exec(runsOn);
  return fromMatrix ? matrixValues(job, fromMatrix[1]) : [runsOn];
}

export function runnerErrors(workflows, runners) {
  const errors = [];
  const expressions = new Set(
    Object.keys(runners.images).map((image) => runnerExpression(image, runners)),
  );
  const hosted = new Map(runners.hostedOnly.map((entry) => [entry.id, entry]));
  const used = new Set();
  for (const entry of runners.hostedOnly) {
    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
      errors.push(`${RUNNERS_PATH}: ${entry.id} is hosted only and gives no reason`);
    }
  }
  for (const { file, text } of workflows) {
    for (const [name, job] of Object.entries(parse(text)?.jobs ?? {})) {
      if (typeof job?.uses === 'string') continue;
      const requested = requestedRunners(job ?? {});
      if (!requested?.length) {
        errors.push(`${file}:${name} must name its runner as one string or one matrix column`);
        continue;
      }
      for (const runner of new Set(requested)) {
        if (expressions.has(runner)) continue;
        const id = `${file}:${name}:${runner}`;
        if (hosted.has(id)) {
          used.add(id);
          continue;
        }
        errors.push(
          `${file}:${name} runs on ${JSON.stringify(runner)}. A job takes the shared expression of ` +
            `scripts/lib/ci-runners.mjs, or is listed as hosted only in ${RUNNERS_PATH} with a ` +
            'reason. A label of our own machines outside that expression would let a stranger run ' +
            'code on them while the repository is public',
        );
      }
    }
    for (const expression of expressions) {
      if (text.split(expression).length > 2) {
        errors.push(`${file} repeats the runner expression; define it once as a YAML anchor`);
      }
    }
    for (const label of new Set(Object.values(runners.images).map((entry) => entry.own))) {
      let rest = text;
      for (const expression of expressions) rest = rest.replaceAll(expression, '');
      if (new RegExp(`(?<![\\w-])${label}(?![\\w-])`).test(rest) || /\bself-hosted\b/.test(rest)) {
        errors.push(`${file} names one of our own runners outside the shared expression`);
      }
    }
  }
  for (const id of hosted.keys()) {
    if (!used.has(id)) errors.push(`${RUNNERS_PATH}: ${id} matches no job; delete the entry`);
  }
  return [...new Set(errors)];
}

export function readWorkflows(repoRoot = REPO_ROOT) {
  const directory = path.join(repoRoot, WORKFLOW_DIR);
  return readdirSync(directory)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort()
    .map((file) => ({ file, text: readFileSync(path.join(directory, file), 'utf8') }));
}

export function checkRunners(repoRoot = REPO_ROOT) {
  return runnerErrors(readWorkflows(repoRoot), loadRunners(repoRoot));
}
