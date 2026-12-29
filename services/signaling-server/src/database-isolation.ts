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
    name === 'localhost' ||
    name === '::1' ||
    /^127(\.\d{1,3}){3}$/.test(name) ||
    name.endsWith('.localhost')
  );
}

/** Read as `pg` reads it: an address may leave the host out in front of the path. */
function readDatabaseUrl(connectionString: string): URL {
  try {
    return new URL(connectionString, 'postgres://localhost');
  } catch {
    return new URL(connectionString.replace('@/', '@localhost/'), 'postgres://localhost');
  }
}

/**
 * The first server this address could reach that is not this computer, or null when there is none.
 * `pg` lets a `host` in the query replace the one in front of it, falls back to PGHOST when neither
 * is there, and reads a path as a local socket. Another driver may take the other host, so each one
 * named has to be local. An address nothing can read counts as remote.
 */
export function remoteDatabaseHost(
  connectionString: string,
  env: ServiceEnvironment = process.env,
): string | null {
  if (connectionString.startsWith('/')) return null;
  let named: string[];
  try {
    const url = readDatabaseUrl(connectionString);
    if (url.protocol === 'socket:') return null;
    named = [decodeURIComponent(url.hostname), ...url.searchParams.getAll('host')].filter(Boolean);
  } catch {
    return 'an address that cannot be read';
  }
  if (named.length === 0) named = [env['PGHOST']?.trim() ?? ''].filter(Boolean);
  return named.find((host) => !host.startsWith('/') && !isLoopback(host)) ?? null;
}

/**
 * Refuses a database on another computer, unless a deployment or the written override allows it.
 * That is all it decides: it reads no setting of the database and not the role the relay signs in with.
 */
export function assertDatabaseIsolation(
  connectionString: string,
  env: ServiceEnvironment = process.env,
): void {
  if (deploymentIsProven(env)) return;
  if (env[REMOTE_DATABASE_OVERRIDE_VAR]?.trim() === REMOTE_DATABASE_OVERRIDE_VALUE) return;

  const remoteHost = remoteDatabaseHost(connectionString, env);
  if (remoteHost === null) return;

  throw new Error(
    `The signaling server was pointed at a database at "${remoteHost}" by a runtime that no ` +
      'platform vouches for. On a developer machine use a local database: set NEON_DATABASE_URL ' +
      '(or DATABASE_URL) to 127.0.0.1. A deployment is recognised by its Fly machine, its Railway ' +
      'deployment, or AGI_DEPLOY_ENV on our own machine, never by NODE_ENV. If reaching this host ' +
      `is intended, set ${REMOTE_DATABASE_OVERRIDE_VAR}="${REMOTE_DATABASE_OVERRIDE_VALUE}".`,
  );
}
