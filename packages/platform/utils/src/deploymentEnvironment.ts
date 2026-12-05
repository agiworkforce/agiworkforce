/**
 * Which deployment this process is. The one owner of the answer: the data
 * layer's database isolation, object storage's isolation, the web app's
 * production-only rules and the deployment facts it reports all read it here,
 * so no two of them can disagree about whether a process is production.
 *
 * Only a platform declaration makes a runtime production or preview:
 *
 * - On Vercel, `VERCEL_ENV`. A production claim counts only beside
 *   `VERCEL_REGION`, which the platform documents as set at runtime only.
 *   `vercel pull` writes `VERCEL_ENV=production` into a file on a developer's
 *   disk next to the deployed credentials, and a file cannot carry the region,
 *   so a server started from such a file, or a copy of it, is development.
 *   `next build` runs before any runtime exists, so a build on Vercel resolves
 *   as development too and reports `buildPhase` with `unverifiedProductionClaim`;
 *   a consumer that must treat the production build as production decides that
 *   itself from those two fields, so the exception never widens beyond it.
 * - Off Vercel, `AGI_DEPLOY_ENV`, which a self-hosted container sets for itself.
 *   It is ignored wherever a Vercel marker is present, so it can never lift a
 *   pulled platform file into production.
 *
 * `NODE_ENV=production` never makes a runtime production: a compiled build
 * started on a laptop sets it too, which is the incident shape the isolation
 * guards exist for. `NODE_ENV=test` still names a test runner. The checks that
 * only tighten in production ask `enforcesProductionSafeguards` instead.
 */

export type DeploymentEnvironment = 'production' | 'preview' | 'development' | 'test';

export type DeploymentEnvironmentSource = Readonly<Record<string, string | undefined>>;

export type DeploymentDeclarer = 'vercel' | 'self-hosted';

export interface DeploymentResolution {
  readonly environment: DeploymentEnvironment;
  /** The platform whose declaration decided the environment; null when none did. */
  readonly declaredBy: DeploymentDeclarer | null;
  /** True while `next build` prerenders, before any runtime exists. */
  readonly buildPhase: boolean;
  /** A Vercel production claim refused because the runtime-only region was absent. */
  readonly unverifiedProductionClaim: boolean;
}

export const DEPLOYMENT_ENVIRONMENTS: readonly DeploymentEnvironment[] = [
  'production',
  'preview',
  'development',
  'test',
];

export const DEPLOYMENT_ENV_VARS = {
  selfHosted: 'AGI_DEPLOY_ENV',
  vercelEnvironment: 'VERCEL_ENV',
  vercelRuntimeOnly: 'VERCEL_REGION',
  nextPhase: 'NEXT_PHASE',
  node: 'NODE_ENV',
} as const;

/** Any of these, set and not blank, means the process runs on, or was pulled from, Vercel. */
export const VERCEL_PLATFORM_MARKERS = ['VERCEL_DEPLOYMENT_ID', 'VERCEL_ENV', 'VERCEL'] as const;

export const NEXT_PRODUCTION_BUILD_PHASE = 'phase-production-build';

function processEnvironment(): DeploymentEnvironmentSource {
  if (typeof process === 'undefined' || !process.env) return {};
  return process.env;
}

function readTrimmed(env: DeploymentEnvironmentSource, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

export function asDeploymentEnvironment(
  raw: string | undefined,
): DeploymentEnvironment | undefined {
  const value = raw?.trim().toLowerCase();
  if (!value) return undefined;
  return DEPLOYMENT_ENVIRONMENTS.find((candidate) => candidate === value);
}

export function isNextProductionBuild(
  env: DeploymentEnvironmentSource = processEnvironment(),
): boolean {
  return readTrimmed(env, DEPLOYMENT_ENV_VARS.nextPhase) === NEXT_PRODUCTION_BUILD_PHASE;
}

export function resolveDeployment(
  env: DeploymentEnvironmentSource = processEnvironment(),
): DeploymentResolution {
  const buildPhase = isNextProductionBuild(env);
  const onVercel = VERCEL_PLATFORM_MARKERS.some((name) => readTrimmed(env, name) !== undefined);
  let unverifiedProductionClaim = false;

  if (onVercel) {
    const claim = asDeploymentEnvironment(env[DEPLOYMENT_ENV_VARS.vercelEnvironment]);
    const verified =
      claim !== 'production' ||
      readTrimmed(env, DEPLOYMENT_ENV_VARS.vercelRuntimeOnly) !== undefined;
    if (claim && verified) {
      return { environment: claim, declaredBy: 'vercel', buildPhase, unverifiedProductionClaim };
    }
    unverifiedProductionClaim = claim === 'production';
  } else {
    const selfHosted = asDeploymentEnvironment(env[DEPLOYMENT_ENV_VARS.selfHosted]);
    if (selfHosted) {
      return {
        environment: selfHosted,
        declaredBy: 'self-hosted',
        buildPhase,
        unverifiedProductionClaim,
      };
    }
  }

  const environment =
    readTrimmed(env, DEPLOYMENT_ENV_VARS.node)?.toLowerCase() === 'test' ? 'test' : 'development';
  return { environment, declaredBy: null, buildPhase, unverifiedProductionClaim };
}

export function resolveDeploymentEnvironment(
  env: DeploymentEnvironmentSource = processEnvironment(),
): DeploymentEnvironment {
  return resolveDeployment(env).environment;
}

/**
 * Whether production's restrictions apply: the checks that make a process
 * stricter in production (a shared CSRF secret, no store sandbox revenue, no
 * public map servers, no test keys). This answers a different question from
 * `resolveDeployment`, and fails the other way on purpose. Production as a
 * permission (reaching a deployed database or bucket) needs a platform
 * declaration; production as a restriction applies wherever production cannot
 * be ruled out, so a missing declaration can never switch a safeguard off.
 *
 * It applies on a declared production, on a Vercel production claim the region
 * could not verify, and on `NODE_ENV=production` when no platform declared
 * anything else. It does not apply during `next build`, which is not a runtime,
 * or where a platform declared preview, development or test.
 */
export function enforcesProductionSafeguards(
  env: DeploymentEnvironmentSource = processEnvironment(),
): boolean {
  const resolution = resolveDeployment(env);
  if (resolution.buildPhase) return false;
  if (resolution.environment === 'production' || resolution.unverifiedProductionClaim) return true;
  if (resolution.declaredBy) return false;
  return readTrimmed(env, DEPLOYMENT_ENV_VARS.node)?.toLowerCase() === 'production';
}

/**
 * The environment a platform declared and this resolver accepted, or undefined
 * when nothing did. For reporting a deployment's identity, where a laptop
 * should report nothing rather than a guess.
 */
export function declaredDeploymentEnvironment(
  env: DeploymentEnvironmentSource = processEnvironment(),
): DeploymentEnvironment | undefined {
  const resolution = resolveDeployment(env);
  return resolution.declaredBy ? resolution.environment : undefined;
}
