/**
 * @file environment-isolation.ts
 * @module @agiworkforce/data-layer/environment-isolation
 *
 * # A development runtime may not attach to a shared database
 *
 * The composition root resolves one connection string from the environment and
 * hands it to whichever adapter the provider selection picked. Nothing in that
 * path asks *which* database it just reached, so a developer whose `.env.local`
 * still carries the deployed credentials runs every local request, every test
 * fixture and every automated browser sweep against real user rows. That has
 * happened twice: once as 5.56 GB of transfer quota spent on QA traffic, and
 * again on 2026-09-08 with a dev server on :3100 reading and writing the shared
 * endpoint.
 *
 * The rule is a host shape, not a host list. A deployed runtime keeps whatever
 * credentials the platform gave it. A development or test runtime must reach a
 * loopback address, which is the only address that cannot be shared with
 * anybody else. Naming production hosts instead would mean maintaining a list
 * that is wrong the day a second environment is created.
 *
 * The escape hatch is deliberate and unmistakable: `AGI_ALLOW_REMOTE_DATABASE`
 * must be set to a sentence that states what it permits. A value of `1` or
 * `true` is refused, so the override cannot be reached by reflex.
 */

import {
  DEPLOYMENT_ENV_VARS,
  resolveDeployment,
  resolveDeploymentEnvironment,
  type DeploymentEnvironment,
} from '@agiworkforce/utils/deployment-environment';

import { DataLayerConfigError } from './types';

export type RuntimeEnvironment = DeploymentEnvironment;

export type IsolationEnvironment = Record<string, string | undefined>;

export const REMOTE_DATABASE_OVERRIDE_VAR = 'AGI_ALLOW_REMOTE_DATABASE';
export const REMOTE_DATABASE_OVERRIDE_VALUE =
  'yes-i-am-pointing-a-development-runtime-at-a-shared-database';

export const RUNTIME_ENVIRONMENTS: readonly RuntimeEnvironment[] = [
  'development',
  'test',
  'preview',
  'production',
];

/** Environments that own their own data and may hold remote credentials. */
const DEPLOYED_ENVIRONMENTS: ReadonlySet<RuntimeEnvironment> = new Set<RuntimeEnvironment>([
  'preview',
  'production',
]);

/** Documented by Vercel as available at build time, and set by every CI runner. */
const BUILD_MACHINE_VAR = 'CI';

const LOOPBACK_HOSTS = new Set(['localhost', '::1']);
const LOOPBACK_IPV4 = /^127(?:\.\d{1,3}){3}$/u;
const LOOPBACK_SUFFIX = '.localhost';

function readTrimmed(env: IsolationEnvironment, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

/**
 * Which deployment this is, from the one shared resolver: a platform
 * declaration decides, a Vercel production claim needs the runtime-only region,
 * and `NODE_ENV=production` never grants a deployed environment, so a compiled
 * build started on a laptop with the web env file is development here.
 */
export function resolveRuntimeEnvironment(
  env: IsolationEnvironment = process.env,
): RuntimeEnvironment {
  return resolveDeploymentEnvironment(env);
}

function normalizeHostname(hostname: string): string {
  const unbracketed =
    hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  return unbracketed.toLowerCase();
}

function isLoopbackHost(host: string): boolean {
  const hostname = normalizeHostname(host);
  return (
    LOOPBACK_HOSTS.has(hostname) ||
    LOOPBACK_IPV4.test(hostname) ||
    hostname.endsWith(LOOPBACK_SUFFIX)
  );
}

/** Whether a web address stays on this computer. For a database use `remoteDatabaseHost`. */
export function isLoopbackConnectionString(connectionString: string): boolean {
  try {
    return isLoopbackHost(new URL(connectionString).hostname);
  } catch {
    return false;
  }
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
  env: IsolationEnvironment = process.env,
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
  return named.find((host) => !host.startsWith('/') && !isLoopbackHost(host)) ?? null;
}

/**
 * Whether the declared deployment could only have come from the platform.
 *
 * `vercel pull` writes `VERCEL_ENV` for preview and for production into a file
 * beside the deployed credentials, so on Vercel the name alone proves nothing.
 * A running function proves it with the region, which Vercel documents as set
 * at runtime only. `next build` runs before any region exists and may prerender
 * from the database, so a build proves it with `CI`, which the platform and the
 * deploy workflow set while they build and a pulled file does not carry. This
 * asks more of a preview than the shared resolver does, and only here: a local
 * server that calls itself preview keeps its preview behaviour, against a
 * loopback database.
 */
function deploymentIsProven(env: IsolationEnvironment): boolean {
  const { environment, declaredBy, buildPhase, unverifiedProductionClaim } = resolveDeployment(env);
  if (declaredBy === 'self-hosted') return DEPLOYED_ENVIRONMENTS.has(environment);

  const claimsDeployment = unverifiedProductionClaim || DEPLOYED_ENVIRONMENTS.has(environment);
  if (!claimsDeployment) return false;
  if (readTrimmed(env, DEPLOYMENT_ENV_VARS.vercelRuntimeOnly) !== undefined) return true;
  return buildPhase && readTrimmed(env, BUILD_MACHINE_VAR) !== undefined;
}

function overrideIsSet(env: IsolationEnvironment): boolean {
  return readTrimmed(env, REMOTE_DATABASE_OVERRIDE_VAR) === REMOTE_DATABASE_OVERRIDE_VALUE;
}

export interface DatabaseEnvironmentIsolationOptions {
  connectionString: string;
  env?: IsolationEnvironment;
}

/**
 * Refuse a remote database when the runtime is not entitled to one.
 *
 * Allowed: anything against loopback, and a proven deployment against whatever
 * it was given. Refused: development, test, or a deployment named only by a file
 * on disk, against a host that anything else can also reach.
 *
 * @throws DataLayerConfigError when a runtime that is not a proven deployment
 * resolves a non-loopback connection string without the explicit override.
 */
export function assertDatabaseEnvironmentIsolation({
  connectionString,
  env = process.env,
}: DatabaseEnvironmentIsolationOptions): void {
  if (deploymentIsProven(env)) return;
  const host = remoteDatabaseHost(connectionString, env);
  if (host === null) return;
  if (overrideIsSet(env)) return;

  throw new DataLayerConfigError(
    `A ${resolveRuntimeEnvironment(env)} runtime that no platform vouches for resolved a database ` +
      `at "${host}", which is not a loopback ` +
      'address. A program on a developer machine must use a local database, because anything ' +
      'else is shared with real users: its rows are theirs, and its transfer quota is spent ' +
      'on them. Point AGI_DATABASE_URL (or DATABASE_URL) at 127.0.0.1, or, if reaching this ' +
      `host is genuinely intended, set ${REMOTE_DATABASE_OVERRIDE_VAR}=` +
      `"${REMOTE_DATABASE_OVERRIDE_VALUE}". A deployed runtime is declared by VERCEL_ENV ` +
      'beside the runtime-only VERCEL_REGION (CI during a build), or by AGI_DEPLOY_ENV off ' +
      'Vercel, never by NODE_ENV.',
  );
}

export type ConfigKeySecrecy = 'secret' | 'public';

export type ConfigKeyType = 'string' | 'url' | 'integer' | 'boolean' | 'enum';

export type ConfigKeyLifecycle = 'in-use' | 'deprecated';

/**
 * What one configuration key is, and where it may be read. A key without an
 * entry is unreadable in production: an unclassified key is one nobody has
 * decided is safe to read there.
 */
export interface ConfigKeyDescriptor {
  /** the name, which is what the process reads */
  key: string;
  type: ConfigKeyType;
  /** the workspace package or web directory that answers for the value */
  owner: string;
  /** what the runtime uses when nothing is set, or null when there is no safe one */
  defaultValue: string | null;
  /** the environments that must have it set, which is what the boot check enforces */
  requiredIn: readonly RuntimeEnvironment[];
  secrecy: ConfigKeySecrecy;
  allowedEnvironments: readonly RuntimeEnvironment[];
  /** what a set value must look like; the message says what is wrong with it */
  validate?: (value: string) => string | null;
  description: string;
  lifecycle: ConfigKeyLifecycle;
  /** what to set instead; required whenever lifecycle is deprecated */
  supersededBy?: string;
}

export type ConfigKeyRegistry = Readonly<Record<string, ConfigKeyDescriptor>>;

export function defineConfigKeys(descriptors: readonly ConfigKeyDescriptor[]): ConfigKeyRegistry {
  return Object.freeze(
    Object.fromEntries(descriptors.map((descriptor) => [descriptor.key, descriptor])),
  );
}

export type ConfigKeyViolationReason =
  | 'environment_not_allowed'
  | 'secret_exposed_to_client'
  | 'required_and_unset'
  | 'invalid_value'
  | 'deprecated_and_set'
  | 'descriptor_incomplete';

export interface ConfigKeyViolation {
  key: string;
  environment: RuntimeEnvironment;
  reason: ConfigKeyViolationReason;
  message: string;
}

const CLIENT_READABLE_PREFIX = 'NEXT_PUBLIC_';

function describeDescriptor(
  descriptor: ConfigKeyDescriptor,
  environment: RuntimeEnvironment,
): ConfigKeyViolation[] {
  const violations: ConfigKeyViolation[] = [];
  const fail = (reason: ConfigKeyViolationReason, message: string) =>
    violations.push({ key: descriptor.key, environment, reason, message });

  if (descriptor.secrecy === 'secret' && descriptor.key.startsWith(CLIENT_READABLE_PREFIX)) {
    fail(
      'secret_exposed_to_client',
      `${descriptor.key} is registered as a secret but its ${CLIENT_READABLE_PREFIX} name ships its value to every browser.`,
    );
  }
  if (descriptor.description.trim().length === 0) {
    fail('descriptor_incomplete', `${descriptor.key} carries no description.`);
  }
  if (descriptor.owner.trim().length === 0) {
    fail('descriptor_incomplete', `${descriptor.key} names no owner.`);
  }
  if (descriptor.lifecycle === 'deprecated' && !descriptor.supersededBy?.trim()) {
    fail(
      'descriptor_incomplete',
      `${descriptor.key} is deprecated but names nothing to set instead.`,
    );
  }
  for (const required of descriptor.requiredIn) {
    if (descriptor.allowedEnvironments.includes(required)) continue;
    fail(
      'descriptor_incomplete',
      `${descriptor.key} is required in ${required} but is not allowed there.`,
    );
  }
  if (descriptor.defaultValue !== null && descriptor.secrecy === 'secret') {
    fail('descriptor_incomplete', `${descriptor.key} is a secret with a default value.`);
  }
  return violations;
}

/**
 * A secret named so the bundler inlines it into client JavaScript is not a
 * secret. That is a static property of the key, so it is checked in every
 * environment, not only the deployed ones.
 */
export function checkConfigKeys(
  registry: ConfigKeyRegistry,
  env: IsolationEnvironment = process.env,
  environment: RuntimeEnvironment = resolveRuntimeEnvironment(env),
): ConfigKeyViolation[] {
  const violations: ConfigKeyViolation[] = [];

  for (const descriptor of Object.values(registry)) {
    violations.push(...describeDescriptor(descriptor, environment));

    const value = readTrimmed(env, descriptor.key);
    if (value === undefined) {
      if (descriptor.requiredIn.includes(environment) && descriptor.defaultValue === null) {
        violations.push({
          key: descriptor.key,
          environment,
          reason: 'required_and_unset',
          message: `${descriptor.key} is required in ${environment} and has no safe default: ${descriptor.description}`,
        });
      }
      continue;
    }

    if (descriptor.lifecycle === 'deprecated') {
      violations.push({
        key: descriptor.key,
        environment,
        reason: 'deprecated_and_set',
        message: `${descriptor.key} is deprecated and still set. Use ${descriptor.supersededBy} instead.`,
      });
    }

    const problem = descriptor.validate?.(value) ?? null;
    if (problem !== null) {
      violations.push({
        key: descriptor.key,
        environment,
        reason: 'invalid_value',
        message: `${descriptor.key} is set to a value this runtime refuses: ${problem}`,
      });
    }
  }

  for (const key of Object.keys(env)) {
    if (readTrimmed(env, key) === undefined) continue;
    const descriptor = registry[key];
    if (!descriptor) continue;
    if (descriptor.allowedEnvironments.includes(environment)) continue;
    violations.push({
      key,
      environment,
      reason: 'environment_not_allowed',
      message: `${key} is set in a ${environment} runtime but is only allowed in ${descriptor.allowedEnvironments.join(', ')}.`,
    });
  }

  return violations;
}

export interface DeployedValueRule {
  /** what the value looks like when it belongs to another environment */
  readonly match: (value: string) => boolean;
  /** the environments that must refuse a value of this shape */
  readonly refusedIn: readonly RuntimeEnvironment[];
  readonly consequence: string;
}

const PLACEHOLDER_VALUES = new Set([
  'changeme',
  'change-me',
  'example',
  'placeholder',
  'replace-me',
  'secret',
  'test',
  'todo',
  'xxx',
  'yourvaluehere',
]);

function isPlaceholder(value: string): boolean {
  const normalised = value.trim().toLowerCase();
  if (PLACEHOLDER_VALUES.has(normalised)) return true;
  if (normalised.startsWith('your-') || normalised.startsWith('your_')) return true;
  return /^(.)\1{5,}$/u.test(normalised);
}

/**
 * The shapes a deployed runtime must refuse. A test key in production takes no
 * money and signs nobody in; a live key in preview spends and signs in against
 * the real accounts, which is the same database and the same customers.
 */
export const DEPLOYED_VALUE_RULES: Readonly<Record<string, DeployedValueRule>> = Object.freeze({
  test_credential: {
    match: (value) => /^(?:sk|pk|rk|whsec)_test_/u.test(value),
    refusedIn: ['production'],
    consequence:
      'a test-mode credential in production takes no payment and authenticates nobody, so the ' +
      'deployment looks healthy while every paid action silently does nothing',
  },
  live_credential: {
    match: (value) => /^(?:sk|pk|rk|whsec)_live_/u.test(value),
    refusedIn: ['preview'],
    consequence:
      'a live credential in preview spends real money and mutates the real account, so preview ' +
      'and production stop being separate environments',
  },
  loopback_url: {
    match: (value) => /^https?:\/\//u.test(value) && isLoopbackConnectionString(value),
    refusedIn: ['preview', 'production'],
    consequence: 'a deployed runtime cannot reach the operator laptop, so the link goes nowhere',
  },
  placeholder: {
    match: isPlaceholder,
    refusedIn: ['preview', 'production'],
    consequence: 'a placeholder is a value nobody chose, so what it configures is undefined',
  },
});

export interface DeployedValueViolation {
  key: string;
  environment: RuntimeEnvironment;
  rule: string;
  message: string;
}

/**
 * Enumerates the registry rather than a list of keys to check, so a key added
 * without a thought about which environment its value belongs to is still
 * measured.
 */
export function deployedValueViolations(
  registry: ConfigKeyRegistry,
  env: IsolationEnvironment = process.env,
  environment: RuntimeEnvironment = resolveRuntimeEnvironment(env),
): DeployedValueViolation[] {
  const violations: DeployedValueViolation[] = [];

  for (const descriptor of Object.values(registry)) {
    const value = readTrimmed(env, descriptor.key);
    if (value === undefined) continue;
    for (const [rule, { match, refusedIn, consequence }] of Object.entries(DEPLOYED_VALUE_RULES)) {
      if (!refusedIn.includes(environment) || !match(value)) continue;
      violations.push({
        key: descriptor.key,
        environment,
        rule,
        message: `${descriptor.key} carries a ${rule.replace(/_/gu, ' ')} value in ${environment}: ${consequence}.`,
      });
    }
  }

  return violations;
}
