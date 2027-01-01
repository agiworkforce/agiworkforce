// Translates GitHub workflow files into remote CI lanes. A lane is one job, or
// one matrix combination of a job, on an ubuntu runner. Everything here is pure
// so scripts/remote-ci/lanes.test.mjs can hold it: parsing, matrix expansion,
// the supported/unsupported verdict, and rendering each step into the shell
// command, working directory and environment the sandbox runs.
import path from 'node:path';
import YAML from 'yaml';
import {
  UnsupportedExpression,
  contextsRead,
  evaluate,
  evaluateCondition,
  expressionsIn,
  interpolate,
  stringify,
} from './expressions.mjs';
import {
  REPO_DIR,
  SANDBOX_HOME,
  TEMPLATE_APT_PACKAGES,
  TEMPLATE_BROWSERS,
  TEMPLATE_POSTGRES_MAJOR,
  TEMPLATE_PYTHON,
} from './config.mjs';

export const WORKFLOWS = ['ci.yml', 'test-l1.yml', 'repo-operability.yml'];
export const RUNNER_TEMP = '/tmp/agi-ci/runner-temp';
export const FILE_COMMANDS_DIR = '/tmp/agi-ci/file-commands';
export const EVENT_PATH = '/tmp/agi-ci/event.json';

// Lanes measured to exceed the sandbox (8 GiB RAM, 10 GiB disk). Keyed by lane
// id, with the evidence. Static rules cannot see these, so they are recorded
// here only after a run shows them.
export const MEASURED_LIMITS = {
  // The unsharded coverage job of test-l1.yml before it was cut into slices:
  // GitHub run 46855794009 on e281fd1dbe spent 95 minutes in it.
  'test-l1/test-l1': 'runs longer than the 55-minute lane (95 minutes on GitHub)',
};

/**
 * Where a lane runs. The sandbox is the default; scripts/checks/host.mjs describes this machine for
 * `pnpm checks`. Everything that differs between the two is a field here, so a workflow is
 * translated once: folders, the runner's name, the tools the setup actions stand for, and the three
 * questions that decide whether a job can run at all.
 */
export const SANDBOX_HOST = {
  place: 'the sandbox',
  tools: 'template',
  repoDir: REPO_DIR,
  workDir: '/tmp/agi-ci',
  runnerTemp: RUNNER_TEMP,
  os: 'Linux',
  arch: 'X64',
  runnerName: 'agi-remote',
  python: TEMPLATE_PYTHON,
  pythonCommand: 'python3',
  environment: {
    HOME: SANDBOX_HOME,
    CARGO_HOME: `${SANDBOX_HOME}/.cargo`,
    RUSTUP_HOME: `${SANDBOX_HOME}/.rustup`,
    PATH: `${SANDBOX_HOME}/.cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`,
  },
  /** Why a job asking for these runner labels cannot run here, or ''. */
  runnerReason(labels) {
    return labels.some((label) => /^ubuntu-/.test(label))
      ? ''
      : `non-Linux runner (${labels.join(', ')})`;
  },
  /** Why one step's command cannot run here. */
  commandReasons: templateReasons,
  services: serviceSetup,
};

/** Environment names that never reach a sandbox, whatever their source. */
const FORBIDDEN_ENV = /^(E2B_|AGI_REMOTE_)/;

export function workflowStem(file) {
  return file.replace(/\.ya?ml$/, '');
}

export function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function parseWorkflow(text) {
  const document = YAML.parse(text);
  if (!document || typeof document !== 'object' || !document.jobs) {
    throw new Error('Workflow has no jobs');
  }
  return document;
}

/** GitHub matrix semantics: axes, then exclude, then include. */
export function expandMatrix(matrix) {
  if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) return [{}];
  const axes = Object.entries(matrix).filter(([key]) => key !== 'include' && key !== 'exclude');
  let combinations = [{}];
  for (const [key, values] of axes) {
    if (!Array.isArray(values)) throw new UnsupportedExpression(`matrix.${key} is not a list`);
    const next = [];
    for (const combination of combinations) {
      for (const value of values) next.push({ ...combination, [key]: value });
    }
    combinations = next;
  }
  if (!axes.length) combinations = [];
  const excludes = Array.isArray(matrix.exclude) ? matrix.exclude : [];
  combinations = combinations.filter(
    (combination) =>
      !excludes.some((exclude) =>
        Object.entries(exclude).every(
          ([key, value]) => JSON.stringify(combination[key]) === JSON.stringify(value),
        ),
      ),
  );
  const axisKeys = new Set(axes.map(([key]) => key));
  const original = combinations.map((combination) => ({ ...combination }));
  const includes = Array.isArray(matrix.include) ? matrix.include : [];
  for (const include of includes) {
    if (!include || typeof include !== 'object')
      throw new UnsupportedExpression('matrix.include entry is not an object');
    let matched = false;
    original.forEach((base, index) => {
      const fits = Object.entries(include).every(
        ([key, value]) => !axisKeys.has(key) || JSON.stringify(base[key]) === JSON.stringify(value),
      );
      if (!fits) return;
      matched = true;
      combinations[index] = { ...combinations[index], ...include, ...base };
    });
    if (!matched) combinations.push({ ...include });
  }
  return combinations.length ? combinations : [{}];
}

function laneKey(matrix, index) {
  if (!matrix || !Object.keys(matrix).length) return '';
  if (matrix.id !== undefined) return slug(matrix.id);
  if (matrix.label !== undefined) return slug(matrix.label);
  const scalars = Object.values(matrix).filter(
    (value) => value === null || typeof value !== 'object',
  );
  return scalars.length ? slug(scalars.join('-')) : String(index + 1);
}

/** The `github` context for one run. */
export function githubContext({
  event,
  sha,
  ref,
  baseRef,
  repository,
  workflowName,
  jobId,
  host = SANDBOX_HOST,
}) {
  const refName = ref.replace(/^refs\/(heads|tags)\//, '');
  return {
    event_name: event,
    sha,
    ref,
    ref_name: refName,
    base_ref: event === 'pull_request' ? baseRef : '',
    head_ref: event === 'pull_request' ? refName : '',
    repository,
    repository_owner: repository.split('/')[0] ?? '',
    workspace: host.repoDir,
    server_url: 'https://github.com',
    api_url: 'https://api.github.com',
    workflow: workflowName ?? '',
    job: jobId ?? '',
    run_id: '',
    run_number: '',
    run_attempt: '1',
    actor: '',
    token: '',
    action_path: '',
    event: {
      repository: { private: false, full_name: repository },
      ...(event === 'pull_request'
        ? { pull_request: { head: { sha, ref: refName }, base: { ref: baseRef } } }
        : {}),
    },
  };
}

function runnerContext(host) {
  return {
    os: host.os,
    arch: host.arch,
    name: host.runnerName,
    temp: host.runnerTemp,
    tool_cache: '/opt/hostedtoolcache',
  };
}

/** Values that come from secrets are empty, as on a pull request from a fork. */
const secretsContext = new Proxy(
  {},
  {
    get: (_target, key) => (typeof key === 'string' ? '' : undefined),
    has: () => true,
    ownKeys: () => [],
  },
);

export function baseContext(run, job, extra = {}) {
  return {
    status: 'success',
    values: {
      github: githubContext({ ...run, jobId: job.id, workflowName: job.workflowName }),
      runner: runnerContext(run.host ?? SANDBOX_HOST),
      env: {},
      matrix: {},
      strategy: {},
      needs: {},
      steps: {},
      secrets: secretsContext,
      vars: {},
      inputs: {},
      job: { status: 'success' },
      ...extra,
    },
  };
}

function evaluateEnvMap(map, context) {
  const output = {};
  for (const [name, value] of Object.entries(map ?? {})) {
    output[name] = stringify(
      interpolate(typeof value === 'string' ? value : stringify(value), context),
    );
    context.values.env = { ...context.values.env, [name]: output[name] };
  }
  return output;
}

function textsOf(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (value && typeof value === 'object') return Object.values(value).flatMap(textsOf);
  return [];
}

function readsContext(value, name) {
  return textsOf(value).some((text) =>
    expressionsIn(text).some((expression) => {
      try {
        return contextsRead(expression).has(name);
      } catch {
        return false;
      }
    }),
  );
}

function readsGithubToken(value) {
  return textsOf(value).some((text) => /\bgithub\.token\b|secrets\.GITHUB_TOKEN/.test(text));
}

function secretNames(value) {
  const names = new Set();
  for (const text of textsOf(value)) {
    for (const match of text.matchAll(/(?<![\w-])secrets\.([A-Za-z0-9_]+)/g)) names.add(match[1]);
  }
  return [...names];
}

const STEP_STATIC_SKIP = Symbol('static-skip');

/**
 * Whether a step's `if:` is false on every run, from what is known before the
 * lane starts. A condition that reads step outputs or job status is assumed to
 * run, which is the conservative answer for support checks.
 */
function staticallySkipped(step, context) {
  if (step.if === undefined) return false;
  try {
    return !evaluateCondition(step.if, { ...context, status: 'success' });
  } catch {
    return false;
  }
}

/** The template's stand-in for each `uses:` action. */
export function mapAction(step, { pins, context, host = SANDBOX_HOST }) {
  const uses = String(step.uses);
  const [name] = uses.split('@');
  const withValues = {};
  for (const [key, value] of Object.entries(step.with ?? {})) {
    withValues[key] = interpolate(typeof value === 'string' ? value : stringify(value), context);
  }
  switch (name) {
    case 'actions/checkout':
      if (withValues.repository || withValues.path) {
        return { supported: false, reason: `${name} with repository or path is not mapped` };
      }
      return { supported: true, run: 'git log -1 --format="Checked out %H (%s)"' };
    case 'pnpm/action-setup':
      if (withValues.version && withValues.version !== pins.pnpm) {
        return {
          supported: false,
          reason: `pnpm ${withValues.version} requested, ${host.tools} has ${pins.pnpm}`,
        };
      }
      return { supported: true, run: 'pnpm --version' };
    case 'actions/setup-node': {
      const wanted = withValues['node-version'];
      if (wanted && String(wanted).replace(/^v/, '').split('.')[0] !== pins.nodeMajor) {
        return {
          supported: false,
          reason: `Node ${wanted} requested, ${host.tools} has Node ${pins.nodeMajor}`,
        };
      }
      return { supported: true, run: 'node --version' };
    }
    case 'actions/setup-python': {
      const wanted = String(withValues['python-version'] ?? '');
      if (wanted && !wanted.startsWith(host.python)) {
        return {
          supported: false,
          reason: `Python ${wanted} requested, ${host.tools} has ${host.python || 'none'}`,
        };
      }
      // setup-python puts a pip-capable `python` first on PATH; Ubuntu's own
      // python3 refuses pip installs, so a venv stands in for it.
      return {
        supported: true,
        run: [
          `${host.pythonCommand} -m venv "$RUNNER_TEMP/setup-python"`,
          `echo "$RUNNER_TEMP/setup-python/bin" >> "$GITHUB_PATH"`,
          `"$RUNNER_TEMP/setup-python/bin/python" --version`,
        ].join('\n'),
      };
    }
    case 'actions-rust-lang/setup-rust-toolchain': {
      const toolchain = withValues.toolchain || pins.rust;
      if (toolchain !== pins.rust) {
        return {
          supported: false,
          reason: `Rust ${toolchain} requested, ${host.tools} has ${pins.rust}`,
        };
      }
      const components = String(withValues.components ?? '')
        .split(/[\s,]+/)
        .filter(Boolean)
        .filter((component) => !['clippy', 'rustfmt'].includes(component));
      // The pinned action's defaults: rustflags "", build-warnings "deny"; each
      // variable is written only when the job has not set it.
      const exported = {
        CARGO_INCREMENTAL: '0',
        CARGO_PROFILE_DEV_DEBUG: '0',
        CARGO_TERM_COLOR: 'always',
        RUST_BACKTRACE: 'short',
        RUSTFLAGS: withValues.rustflags ?? '',
        CARGO_BUILD_WARNINGS: withValues['build-warnings'] ?? 'deny',
        CARGO_UNSTABLE_SPARSE_REGISTRY: 'true',
        CARGO_REGISTRIES_CRATES_IO_PROTOCOL: 'sparse',
      };
      const lines = host.rustSetup ? [host.rustSetup(toolchain)] : [];
      if (components.length)
        lines.push(`rustup component add ${components.join(' ')} --toolchain ${toolchain}`);
      for (const [variable, value] of Object.entries(exported)) {
        if (value === '') continue;
        lines.push(
          `[ -n "\${${variable}+set}" ] || echo ${shellQuote(`${variable}=${value}`)} >> "$GITHUB_ENV"`,
        );
      }
      lines.push(`cargo +${toolchain} --version`);
      return { supported: true, run: lines.join('\n') };
    }
    case 'actions/cache':
    case 'actions/cache/restore':
    case 'actions/cache/save':
    case 'Swatinem/rust-cache':
      return { supported: true, run: `echo "${name}: no cache in ${host.place}"` };
    case 'actions/upload-artifact': {
      const kept = host.keepArtifact?.(withValues);
      return {
        supported: true,
        run: kept ?? `echo "${name}: artifact stays in ${host.place} and is not uploaded"`,
      };
    }
    case 'actions/download-artifact': {
      const fetched = host.fetchArtifacts?.(withValues);
      return fetched
        ? { supported: true, run: fetched }
        : {
            supported: false,
            reason: `action ${name} is not mapped`,
          };
    }
    default:
      if (uses.startsWith('./'))
        return { supported: false, reason: `local action ${uses} is not mapped` };
      return { supported: false, reason: `action ${name} is not mapped` };
  }
}

export function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function playwrightBrowsers(script) {
  const requests = [];
  for (const match of script.matchAll(/playwright\s+install\b([^\n;&|]*)/g)) {
    const words = match[1].trim().split(/\s+/).filter(Boolean);
    const browsers = words.filter((word) => !word.startsWith('-'));
    requests.push(browsers.length ? browsers : ['chromium', 'firefox', 'webkit']);
  }
  return requests.flat();
}

function aptPackages(script) {
  const packages = [];
  for (const match of script.matchAll(/apt(?:-get)?\s+install\b([^\n;&|]*)/g)) {
    packages.push(
      ...match[1]
        .trim()
        .split(/\s+/)
        .filter((word) => word && !word.startsWith('-')),
    );
  }
  return packages;
}

const SERVICE_IMAGE = new RegExp(
  `^(?:pgvector/pgvector:pg${TEMPLATE_POSTGRES_MAJOR}|postgres:${TEMPLATE_POSTGRES_MAJOR}(?:[.-].*)?)$`,
);

/** Why the template cannot run one step's command. */
function templateReasons(script) {
  const reasons = [];
  if (/\bxvfb-run\b/.test(script)) reasons.push('needs xvfb, which the template lacks');
  const missingBrowsers = [...new Set(playwrightBrowsers(script))].filter(
    (browser) => !TEMPLATE_BROWSERS.includes(browser),
  );
  if (missingBrowsers.length)
    reasons.push(`needs ${missingBrowsers.join(', ')}, the template has only Chromium`);
  const missingPackages = aptPackages(script).filter((pkg) => !TEMPLATE_APT_PACKAGES.includes(pkg));
  if (missingPackages.length) {
    reasons.push(
      `installs ${missingPackages.length} system packages the template lacks (${missingPackages.slice(0, 4).join(', ')}${missingPackages.length > 4 ? ', ...' : ''})`,
    );
  }
  return reasons;
}

/** A job's Postgres service containers, read for whoever starts the server. */
export function postgresServices(services, context) {
  return Object.entries(services ?? {}).map(([name, service]) => {
    const env = evaluateEnvMap(service?.env, context);
    const user = env.POSTGRES_USER || 'postgres';
    return {
      name,
      image: interpolate(String(service?.image ?? ''), context),
      ports: (service?.ports ?? []).map(String),
      user,
      password: env.POSTGRES_PASSWORD || '',
      database: env.POSTGRES_DB || user,
    };
  });
}

/** The template's Postgres, configured like the job's service container. */
export function serviceSetup(services, context) {
  const scripts = [];
  for (const service of postgresServices(services, context)) {
    const { name, image, ports, user, password, database } = service;
    if (!SERVICE_IMAGE.test(image)) {
      return {
        supported: false,
        reason: `service ${name} (${image}) has no stand-in in the template`,
      };
    }
    if (ports.some((port) => !/^5432(:5432)?$/.test(port))) {
      return {
        supported: false,
        reason: `service ${name} maps ports ${ports.join(', ')}, the template serves 5432 only`,
      };
    }
    const sql = [
      user === 'postgres'
        ? `ALTER ROLE postgres PASSWORD ${sqlQuote(password)};`
        : `CREATE ROLE ${sqlIdent(user)} SUPERUSER LOGIN PASSWORD ${sqlQuote(password)};`,
    ].join(' ');
    scripts.push(
      [
        `sudo pg_ctlcluster ${TEMPLATE_POSTGRES_MAJOR} main start`,
        `sudo -u postgres psql -v ON_ERROR_STOP=1 -qc ${shellQuote(sql)}`,
        database === 'postgres'
          ? 'true'
          : `sudo -u postgres createdb -O ${shellQuote(user)} ${shellQuote(database)}`,
        `for i in $(seq 1 30); do pg_isready -h localhost -p 5432 -U ${shellQuote(user)} -d ${shellQuote(database)} && break; sleep 1; done`,
      ].join('\n'),
    );
  }
  return {
    supported: true,
    script: scripts.join('\n'),
    note: `run on the template's Postgres ${TEMPLATE_POSTGRES_MAJOR}`,
  };
}

function sqlQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}
function sqlIdent(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

/**
 * Jobs other jobs read outputs from and that need nothing themselves. They run
 * first, in their own sandbox, so lane selection and dynamic matrices come from
 * the workflow's own code rather than a copy of it.
 */
export function planningJobs(document) {
  const needed = new Set();
  for (const job of Object.values(document.jobs)) {
    for (const name of [job.needs ?? []].flat()) needed.add(name);
  }
  return Object.entries(document.jobs)
    .filter(([id, job]) => needed.has(id) && job.outputs && !job.needs)
    .map(([id]) => id);
}

/**
 * Every lane of one workflow. `plan` holds the planning jobs' results
 * ({ [jobId]: { result, outputs } }) once they ran; without it, conditions and
 * matrices that read `needs` are reported as decided at run time.
 */
export function workflowLanes(file, text, { run, pins, plan = null }) {
  const document = parseWorkflow(text);
  const host = run.host ?? SANDBOX_HOST;
  const stem = workflowStem(file);
  const planners = new Set(planningJobs(document));
  const lanes = [];
  for (const [jobId, job] of Object.entries(document.jobs)) {
    const base = {
      workflow: file,
      jobId,
      planning: planners.has(jobId),
    };
    const needs = [job.needs ?? []].flat();
    const context = baseContext(run, { id: jobId, workflowName: document.name });
    context.values.env = {};
    const workflowEnv = evaluateEnvMap(document.env, context);
    const needsKnown = plan !== null;
    if (needsKnown) {
      context.values.needs = Object.fromEntries(
        needs.map((name) => [name, plan[name] ?? { result: 'skipped', outputs: {} }]),
      );
    }

    let combinations;
    let matrixNote = '';
    try {
      const strategyMatrix = job.strategy?.matrix;
      let matrix = strategyMatrix;
      if (typeof matrix === 'string')
        matrix = evaluate(matrix.replace(/^\$\{\{|\}\}$/g, '').trim(), context);
      else if (matrix && typeof matrix.include === 'string') {
        matrix = {
          ...matrix,
          include: evaluate(matrix.include.replace(/^\$\{\{|\}\}$/g, '').trim(), context),
        };
      }
      combinations = expandMatrix(matrix);
    } catch (error) {
      if (!needsKnown && readsContext(job.strategy?.matrix, 'needs')) {
        combinations = [null];
        matrixNote = 'matrix comes from planning job outputs and expands at run time';
      } else {
        combinations = [{}];
        matrixNote = `matrix: ${error.message}`;
      }
    }

    combinations.forEach((matrix, index) => {
      const laneContext = baseContext(run, { id: jobId, workflowName: document.name });
      laneContext.values.needs = context.values.needs;
      laneContext.values.matrix = matrix ?? {};
      laneContext.values.strategy = {
        'job-total': combinations.length,
        'job-index': index,
        'fail-fast': job.strategy?.['fail-fast'] ?? true,
        'max-parallel': job.strategy?.['max-parallel'] ?? combinations.length,
      };
      laneContext.values.env = { ...workflowEnv };
      const key = matrix ? laneKey(matrix, index) : '*';
      const id = [stem, jobId, key].filter(Boolean).join('/');
      const reasons = [];
      const notes = [];
      if (matrixNote) notes.push(matrixNote);
      let name = jobId;
      try {
        name = job.name ? interpolate(String(job.name), laneContext) : jobId;
      } catch {
        name = String(job.name ?? jobId);
      }

      // Runner.
      let runsOn;
      try {
        runsOn = [interpolate(job['runs-on'], laneContext)].flat().map(String);
      } catch (error) {
        runsOn = matrix === null ? ['ubuntu-?'] : [String(job['runs-on'])];
        if (matrix !== null) reasons.push(`runs-on: ${error.message}`);
      }
      const runnerReason = host.runnerReason(runsOn);
      if (runnerReason) reasons.push(runnerReason);

      // Dependencies on other lanes.
      const laneDependencies = needs.filter((dependency) => !planners.has(dependency));
      if (laneDependencies.length && !host.runsAfter?.(id)) {
        reasons.push(
          `needs the results or artifacts of other lanes (${laneDependencies.join(', ')})`,
        );
      }
      if (job.container) reasons.push('runs in a job container');
      const jobReason = host.jobReason?.(job);
      if (jobReason) reasons.push(jobReason);

      // Job selection.
      let selected = true;
      let selection = '';
      if (job.if !== undefined && !needsKnown && readsContext(`\${{ ${job.if} }}`, 'needs')) {
        selection = 'selected at run time by the planning job';
      } else if (job.if !== undefined) {
        try {
          selected = evaluateCondition(job.if, laneContext);
          if (!selected) selection = `job if: ${String(job.if).trim()} is false`;
        } catch (error) {
          reasons.push(`job if: ${error.message}`);
        }
      }

      // Environment.
      let jobEnv = {};
      try {
        jobEnv = evaluateEnvMap(job.env, laneContext);
      } catch (error) {
        reasons.push(`job env: ${error.message}`);
      }

      const secrets = new Set(secretNames(job.env));
      if (readsGithubToken(job.env)) secrets.add('github.token');

      // Services.
      let services = { supported: true, script: '' };
      if (job.services) {
        services = host.services(job.services, laneContext);
        if (!services.supported) reasons.push(services.reason);
        else notes.push(`services: ${Object.keys(job.services).join(', ')} ${services.note}`);
      }

      // Steps.
      const steps = [];
      (job.steps ?? []).forEach((step, stepIndex) => {
        const label =
          step.name ??
          (step.uses
            ? `uses ${String(step.uses).split('@')[0]}`
            : `run ${String(step.run ?? '')
                .split('\n')[0]
                .slice(0, 60)}`);
        const stepContext = {
          ...laneContext,
          values: { ...laneContext.values, env: { ...laneContext.values.env, ...jobEnv } },
        };
        const skipped = staticallySkipped(step, stepContext);
        const entry = { index: stepIndex, label, step, skipped };
        steps.push(entry);
        if (skipped) return;
        for (const secret of secretNames(step.env)) secrets.add(secret);
        if (readsGithubToken(step.env)) secrets.add('github.token');
        const secretInCommand = secretNames(step.run).concat(secretNames(step.with));
        if (secretInCommand.length)
          reasons.push(`step "${label}" uses secrets.${secretInCommand.join(', secrets.')}`);
        if (step.uses) {
          let mapped;
          try {
            mapped = mapAction(step, { pins, context: stepContext, host });
          } catch (error) {
            mapped = { supported: false, reason: error.message };
          }
          if (!mapped.supported) reasons.push(`step "${label}": ${mapped.reason}`);
          if (!mapped.supported && String(step.uses).startsWith('actions/download-artifact')) {
            reasons.push(`step "${label}" downloads artifacts of other jobs`);
          }
        }
        const script = String(step.run ?? '');
        for (const reason of host.commandReasons(script)) reasons.push(`step "${label}" ${reason}`);
      });
      if (secrets.size) {
        notes.push(
          `env from ${[...secrets].map((name) => (name.includes('.') ? name : `secrets.${name}`)).join(', ')} is empty, as on a fork pull request`,
        );
      }
      const measured = (host.measuredLimits ?? MEASURED_LIMITS)[id];
      if (measured) reasons.push(measured);

      lanes.push({
        ...base,
        id,
        name,
        matrix,
        selected,
        selection,
        supported: reasons.length === 0,
        reasons: [...new Set(reasons)],
        notes,
        timeoutMinutes: Number(job['timeout-minutes'] ?? 360),
        workflowEnv,
        jobEnv,
        jobDefaults: { ...(document.defaults?.run ?? {}), ...(job.defaults?.run ?? {}) },
        servicesScript: services.supported ? services.script : '',
        postgres: services.supported ? (services.postgres ?? null) : null,
        after: laneDependencies,
        outputs: job.outputs ?? {},
        context: laneContext,
        steps,
      });
    });
  }
  return lanes;
}

export function allLanes(workflowTexts, options) {
  return Object.entries(workflowTexts).flatMap(([file, text]) =>
    workflowLanes(file, text, {
      ...options,
      plan: options.plans ? (options.plans[file] ?? {}) : null,
    }),
  );
}

/** The environment every step starts from, before workflow and job env. */
export function runnerEnv(run, lane, stepIndex) {
  const refName = run.ref.replace(/^refs\/(heads|tags)\//, '');
  const host = run.host ?? SANDBOX_HOST;
  const commands = `${host.workDir}/file-commands`;
  return {
    CI: 'true',
    GITHUB_ACTIONS: 'true',
    GITHUB_WORKSPACE: host.repoDir,
    GITHUB_SHA: run.sha,
    GITHUB_REF: run.ref,
    GITHUB_REF_NAME: refName,
    GITHUB_EVENT_NAME: run.event,
    GITHUB_EVENT_PATH: `${host.workDir}/event.json`,
    GITHUB_BASE_REF: run.event === 'pull_request' ? run.baseRef : '',
    GITHUB_HEAD_REF: run.event === 'pull_request' ? refName : '',
    GITHUB_REPOSITORY: run.repository,
    GITHUB_REPOSITORY_OWNER: run.repository.split('/')[0] ?? '',
    GITHUB_SERVER_URL: 'https://github.com',
    GITHUB_API_URL: 'https://api.github.com',
    GITHUB_JOB: lane.jobId,
    GITHUB_WORKFLOW: lane.workflow,
    GITHUB_OUTPUT: `${commands}/output_${stepIndex}`,
    GITHUB_ENV: `${commands}/env_${stepIndex}`,
    GITHUB_PATH: `${commands}/path_${stepIndex}`,
    GITHUB_STEP_SUMMARY: `${commands}/summary_${stepIndex}`,
    GITHUB_STATE: `${commands}/state_${stepIndex}`,
    RUNNER_OS: host.os,
    RUNNER_ARCH: host.arch,
    RUNNER_TEMP: host.runnerTemp,
    RUNNER_TOOL_CACHE: '/opt/hostedtoolcache',
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
    ...host.environment,
  };
}

/** Parse a $GITHUB_ENV or $GITHUB_OUTPUT file: NAME=value and NAME<<DELIM blocks. */
export function parseFileCommands(text) {
  const values = {};
  const lines = String(text ?? '').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].replace(/\r$/, '');
    if (!line) continue;
    const heredoc = line.match(/^([^=<]+)<<(.+)$/);
    if (heredoc) {
      const body = [];
      index += 1;
      while (index < lines.length && lines[index].replace(/\r$/, '') !== heredoc[2]) {
        body.push(lines[index]);
        index += 1;
      }
      values[heredoc[1]] = body.join('\n');
      continue;
    }
    const equals = line.indexOf('=');
    if (equals > 0) values[line.slice(0, equals)] = line.slice(equals + 1);
  }
  return values;
}

function shellCommand(shell, file) {
  switch (shell) {
    case undefined:
    case null:
    case '':
      return `bash -e ${file}`;
    case 'bash':
      return `bash --noprofile --norc -eo pipefail ${file}`;
    case 'sh':
      return `sh -e ${file}`;
    case 'python':
      return `python3 ${file}`;
    default:
      if (String(shell).includes('{0}')) return String(shell).replace('{0}', file);
      throw new UnsupportedExpression(`shell ${shell} is not supported`);
  }
}

/**
 * One step as the sandbox runs it. `state` carries what earlier steps left:
 * job status, `steps` outputs, $GITHUB_ENV additions and $GITHUB_PATH entries.
 * Returns { skip: true } or { script, command, cwd, envs }.
 */
export function renderStep(run, lane, entry, state, { pins }) {
  const { step } = entry;
  const host = run.host ?? SANDBOX_HOST;
  const context = {
    status: state.status,
    values: {
      ...lane.context.values,
      env: { ...lane.workflowEnv, ...lane.jobEnv, ...state.env },
      steps: state.steps,
      job: { status: state.status },
    },
    hashFiles: () => {
      throw new UnsupportedExpression(`hashFiles() is not evaluated in ${host.place}`);
    },
  };
  let runs;
  try {
    runs = evaluateCondition(step.if, context);
  } catch (error) {
    if (/hashFiles/.test(error.message) && step.uses && /upload-artifact/.test(step.uses))
      runs = false;
    else throw error;
  }
  if (!runs) return { skip: true };
  const stepEnv = evaluateEnvMap(step.env, context);
  let script;
  let shell = step.shell ?? lane.jobDefaults.shell;
  if (step.uses) {
    const mapped = mapAction(step, { pins, context, host });
    if (!mapped.supported) throw new UnsupportedExpression(mapped.reason);
    script = mapped.run;
    shell = 'bash';
  } else {
    script = interpolate(String(step.run ?? ''), context);
  }
  const directory = interpolate(
    step['working-directory'] ?? lane.jobDefaults['working-directory'] ?? '',
    context,
  );
  const cwd = directory ? path.posix.resolve(host.repoDir, directory) : host.repoDir;
  const file = `${host.workDir}/steps/${entry.index}.sh`;
  const base = runnerEnv(run, lane, entry.index);
  const envs = { ...base, ...lane.workflowEnv, ...lane.jobEnv, ...state.env, ...stepEnv };
  if (state.path.length)
    envs.PATH = [...state.path].reverse().join(':') + ':' + (state.env.PATH ?? base.PATH);
  for (const name of Object.keys(envs)) {
    if (FORBIDDEN_ENV.test(name)) delete envs[name];
    else if (host.adapt) envs[name] = host.adapt(envs[name]);
  }
  if (host.adapt) script = host.adapt(script);
  return {
    skip: false,
    script,
    command: shellCommand(shell, file),
    file,
    cwd,
    envs,
    timeoutMinutes: step['timeout-minutes'],
  };
}

/** Fold one finished step into the lane state. */
export function applyStepResult(state, entry, { exitCode, envFile, outputFile, pathFile }) {
  const { step } = entry;
  const failed = exitCode !== 0;
  const continueOnError =
    step['continue-on-error'] === true || step['continue-on-error'] === 'true';
  const outcome = failed ? 'failure' : 'success';
  const conclusion = failed && !continueOnError ? 'failure' : 'success';
  const env = { ...state.env };
  for (const [name, value] of Object.entries(parseFileCommands(envFile))) {
    if (/^(GITHUB_|RUNNER_)/.test(name) || FORBIDDEN_ENV.test(name)) continue;
    env[name] = value;
  }
  const paths = String(pathFile ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const steps = { ...state.steps };
  if (step.id) steps[step.id] = { outputs: parseFileCommands(outputFile), outcome, conclusion };
  return {
    status: conclusion === 'failure' ? 'failure' : state.status,
    env,
    path: [...state.path, ...paths],
    steps,
  };
}

export function initialState() {
  return { status: 'success', env: {}, path: [], steps: {} };
}

/** A job's `outputs:` after its steps ran. */
export function jobOutputs(lane, state) {
  const context = {
    status: state.status,
    values: {
      ...lane.context.values,
      steps: state.steps,
      env: { ...lane.workflowEnv, ...lane.jobEnv, ...state.env },
    },
  };
  return Object.fromEntries(
    Object.entries(lane.outputs).map(([name, expression]) => [
      name,
      stringify(interpolate(String(expression), context)),
    ]),
  );
}

/**
 * Throws if the key, or any E2B_ variable, appears anywhere in what is about
 * to be sent to a sandbox. Every command and environment passes through here.
 */
export function assertNoKey(payload, apiKey) {
  const text = JSON.stringify(payload);
  if (apiKey && apiKey.length >= 8 && text.includes(apiKey)) {
    throw new Error('Refusing to send the E2B key to a sandbox');
  }
  if (payload && typeof payload === 'object' && payload.envs) {
    const leaked = Object.keys(payload.envs).filter((name) => FORBIDDEN_ENV.test(name));
    if (leaked.length) throw new Error(`Refusing to send ${leaked.join(', ')} to a sandbox`);
  }
}
