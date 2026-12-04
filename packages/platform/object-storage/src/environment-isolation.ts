/**
 * A runtime may only write to object storage that was declared for it.
 *
 * Nothing in the provider selection asks whose bucket it just reached, so a
 * laptop whose environment file still carries the deployed storage keys
 * uploads into the production bucket (DEV-LOCAL-ENV-PRODUCTION-STORAGE-01).
 * The rule is a declaration, not a bucket list: a remote store is marked with
 * the environment it belongs to, and a runtime outside production must carry a
 * marker equal to its own environment. Naming production buckets or accounts
 * here instead would be a list that is wrong the day a second one is created.
 *
 * Production keeps whatever it was given: an unmarked store there is the store
 * production was provisioned with. Outside production, an unmarked remote store
 * and a store marked production are both refused. A loopback endpoint and the
 * memory provider are always allowed, because nothing else can share them.
 */

import type { ObjectStorageConfig, ObjectStorageEnvironment } from './config';
import { ObjectStorageConfigError } from './types';

export type StorageDeployment = 'production' | 'preview' | 'development' | 'test';

export const OBJECT_STORAGE_DEPLOYMENTS: readonly StorageDeployment[] = [
  'production',
  'preview',
  'development',
  'test',
];

/**
 * Only a platform declaration makes a runtime production. `NODE_ENV=production`
 * is also what a locally started compiled build sets, which is the shape of the
 * incident this guard exists for, so it never grants production here.
 */
const SELF_HOSTED_DEPLOYMENT_ENV = 'AGI_DEPLOY_ENV';
const VERCEL_DEPLOYMENT_ENV = 'VERCEL_ENV';
/**
 * `vercel pull` writes `VERCEL_ENV=production` into a file on the developer's
 * disk next to the deployed storage keys. The platform documents its region
 * variable as set at runtime only, so a pulled file cannot carry it; a
 * production claim from `VERCEL_ENV` without it is a copied file, not Vercel.
 */
const VERCEL_RUNTIME_ONLY_ENV = 'VERCEL_REGION';
const NODE_ENVIRONMENT_ENV = 'NODE_ENV';
const INVALID_MARKER = 'invalid';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const LOOPBACK_IPV4_PATTERN = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/u;
const LOOPBACK_SUFFIX = '.localhost';

function processEnvironment(): ObjectStorageEnvironment {
  if (typeof process === 'undefined' || !process.env) return {};
  return process.env;
}

export function asStorageDeployment(raw: string | undefined): StorageDeployment | undefined {
  const value = raw?.trim().toLowerCase();
  if (!value) return undefined;
  return OBJECT_STORAGE_DEPLOYMENTS.find((candidate) => candidate === value);
}

/**
 * Which deployment this process is, for the purpose of storage only. It reads
 * the process environment, never a storage environment handed to the factory,
 * because a backup target is described by a constructed environment that says
 * nothing about where the process runs.
 */
export function resolveStorageDeployment(
  env: ObjectStorageEnvironment = processEnvironment(),
): StorageDeployment {
  const selfHosted = asStorageDeployment(env[SELF_HOSTED_DEPLOYMENT_ENV]);
  if (selfHosted) return selfHosted;
  const vercel = asStorageDeployment(env[VERCEL_DEPLOYMENT_ENV]);
  if (vercel && (vercel !== 'production' || env[VERCEL_RUNTIME_ONLY_ENV]?.trim())) return vercel;
  return env[NODE_ENVIRONMENT_ENV]?.trim().toLowerCase() === 'test' ? 'test' : 'development';
}

export function isLoopbackObjectStorageEndpoint(endpoint: string | undefined): boolean {
  if (!endpoint) return false;
  let hostname: string;
  try {
    hostname = new URL(endpoint).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (hostname.startsWith('[') && hostname.endsWith(']')) hostname = hostname.slice(1, -1);
  return (
    LOOPBACK_HOSTS.has(hostname) ||
    LOOPBACK_IPV4_PATTERN.test(hostname) ||
    hostname.endsWith(LOOPBACK_SUFFIX)
  );
}

export class ObjectStorageEnvironmentMismatchError extends ObjectStorageConfigError {
  constructor(
    message: string,
    readonly deployment: StorageDeployment,
    /** The store's marker, `invalid` when it names no environment, never the raw value. */
    readonly storageEnvironment: StorageDeployment | typeof INVALID_MARKER | undefined,
  ) {
    super(message);
    this.name = 'ObjectStorageEnvironmentMismatchError';
  }
}

/**
 * Refuse a remote store this runtime is not entitled to. The message names
 * environments and variable names only, never an endpoint, bucket or account.
 *
 * @throws ObjectStorageEnvironmentMismatchError when the store's declared
 * environment does not allow this deployment to reach it.
 */
export function assertObjectStorageEnvironmentIsolation(
  config: Pick<ObjectStorageConfig, 'provider' | 'endpoint' | 'environment'>,
  deployment: StorageDeployment = resolveStorageDeployment(),
): void {
  if (config.provider !== 's3') return;
  const declared = config.environment?.trim();
  const marker = declared ? asStorageDeployment(declared) : undefined;

  // Checked here rather than when the configuration is read, so a mistyped
  // marker refuses storage alone instead of every request that reads the
  // configuration, and is never mistaken for an unmarked production store.
  if (declared && !marker) {
    throw new ObjectStorageEnvironmentMismatchError(
      `AGI_STORAGE_ENVIRONMENT names no environment; use one of: ${OBJECT_STORAGE_DEPLOYMENTS.join(', ')}. ` +
        'Object storage stays refused until it does.',
      deployment,
      INVALID_MARKER,
    );
  }

  if (deployment === 'production') {
    if (marker === undefined || marker === 'production') return;
    throw new ObjectStorageEnvironmentMismatchError(
      `A production runtime resolved object storage marked AGI_STORAGE_ENVIRONMENT=${marker}. ` +
        'Production must not write user files into a store kept for another environment. ' +
        'Point production at its own store and unset the marker or set it to production.',
      deployment,
      marker,
    );
  }

  if (marker === deployment) return;
  if (marker === undefined && isLoopbackObjectStorageEndpoint(config.endpoint)) return;

  const described =
    marker === undefined ? 'carries no AGI_STORAGE_ENVIRONMENT marker' : `is marked ${marker}`;
  throw new ObjectStorageEnvironmentMismatchError(
    `A ${deployment} runtime resolved remote object storage that ${described}, so it may be ` +
      `production's, where every upload would sit among real users' files. Give ${deployment} a ` +
      `store of its own and set AGI_STORAGE_ENVIRONMENT=${deployment}, point AGI_STORAGE_ENDPOINT ` +
      'at a loopback S3-compatible server, or remove the storage credentials. Production is ' +
      'decided by AGI_DEPLOY_ENV, or by VERCEL_ENV on a Vercel runtime, never by NODE_ENV.',
    deployment,
    marker,
  );
}

/**
 * Whether this runtime may use the configured store. A "storage configured"
 * check answers no for a refused store, so a feature reads as unavailable
 * rather than passing its preflight and failing at the write.
 */
export function isObjectStorageEnvironmentPermitted(
  config: Pick<ObjectStorageConfig, 'provider' | 'endpoint' | 'environment'>,
  deployment?: StorageDeployment,
): boolean {
  try {
    assertObjectStorageEnvironmentIsolation(config, deployment);
    return true;
  } catch (error) {
    if (error instanceof ObjectStorageEnvironmentMismatchError) return false;
    throw error;
  }
}
