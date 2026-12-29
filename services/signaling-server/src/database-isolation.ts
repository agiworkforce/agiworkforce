import type { ServiceEnvironment } from './release.js';

/**
 * The relay's copy of the rule in packages/platform/data-layer/src/environment-isolation.ts:
 * this image is built from its own folder, so it cannot import that package.
 */
export const REMOTE_DATABASE_OVERRIDE_VAR = 'AGI_ALLOW_REMOTE_DATABASE';
export const REMOTE_DATABASE_OVERRIDE_VALUE =
  'yes-i-am-pointing-a-development-runtime-at-a-shared-database';

const DEPLOYED_ENVIRONMENTS: ReadonlySet<string> = new Set(['production', 'preview']);

/**
 * What only a running deployment carries. An app, service or project name is no
 * proof: the platforms' own tools hand those to a program on a laptop too.
 */
const RUNNING_DEPLOYMENT_VARS = [
  'FLY_MACHINE_ID',
  'FLY_ALLOC_ID',
  'RAILWAY_DEPLOYMENT_ID',
  'RAILWAY_REPLICA_ID',
] as const;

function deploymentIsProven(env: ServiceEnvironment): boolean {
  if (DEPLOYED_ENVIRONMENTS.has(env['AGI_DEPLOY_ENV']?.trim().toLowerCase() ?? '')) return true;
  return RUNNING_DEPLOYMENT_VARS.some((name) => Boolean(env[name]?.trim()));
}

function isLoopback(hostname: string): boolean {
  const name = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return (
    name === 'localhost' || name === '::1' || name.startsWith('127.') || name.endsWith('.localhost')
  );
}

/** Refuses a database other people share, unless a deployment or the written override allows it. */
export function assertDatabaseIsolation(
  connectionString: string,
  env: ServiceEnvironment = process.env,
): void {
  if (deploymentIsProven(env)) return;
  if (env[REMOTE_DATABASE_OVERRIDE_VAR]?.trim() === REMOTE_DATABASE_OVERRIDE_VALUE) return;

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return;
  }
  if (isLoopback(url.hostname)) return;

  throw new Error(
    `The signaling server was pointed at a database at "${url.host}" by a runtime that no ` +
      'platform vouches for. On a developer machine use a local database: set NEON_DATABASE_URL ' +
      '(or DATABASE_URL) to 127.0.0.1. A deployment is recognised by its Fly machine, its Railway ' +
      'deployment, or AGI_DEPLOY_ENV on our own machine, never by NODE_ENV. If reaching this host ' +
      `is intended, set ${REMOTE_DATABASE_OVERRIDE_VAR}="${REMOTE_DATABASE_OVERRIDE_VALUE}".`,
  );
}
