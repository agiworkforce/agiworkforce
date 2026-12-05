import { createMemoryObjectStore, type MemoryObjectStoreOptions } from './adapters/memory';
import {
  createS3Client,
  createS3ObjectStore,
  type S3ClientTimeouts,
  type S3ObjectStoreOptions,
} from './adapters/s3';
import {
  resolveObjectStorageConfig,
  type ObjectStorageConfig,
  type ObjectStorageEnvironment,
} from './config';
import {
  assertObjectStorageEnvironmentIsolation,
  type StorageDeployment,
} from './environment-isolation';
import {
  createRetryingObjectStore,
  resolveObjectStorageRetryPolicy,
  type RetryingObjectStoreOptions,
} from './retry';
import { ObjectStorageConfigError, type ObjectStore, type ObjectStorageProvider } from './types';

export interface ObjectStorageRuntime {
  provider: ObjectStorageProvider;
  config: ObjectStorageConfig;
  store: ObjectStore | null;
}

export interface ResolveObjectStorageRuntimeOptions {
  env?: ObjectStorageEnvironment;
  timeouts?: S3ClientTimeouts;
  client?: S3ObjectStoreOptions['client'];
  memory?: MemoryObjectStoreOptions;
  retry?: RetryingObjectStoreOptions;
  /**
   * The deployment this process is. Left out, it is read from the process
   * environment rather than from `env`, which may describe a different store.
   */
  deployment?: StorageDeployment;
}

/**
 * The one place a storage provider is chosen. Everything above this reads the
 * port, so moving the bytes to another host is an endpoint and a bucket in the
 * environment rather than an edit at each call site. A remote store is
 * refused here when it was not declared for this deployment.
 */
export function resolveObjectStorageRuntime(
  options: ResolveObjectStorageRuntimeOptions = {},
): ObjectStorageRuntime {
  const config = resolveObjectStorageConfig(options.env);

  switch (config.provider) {
    case 's3': {
      assertObjectStorageEnvironmentIsolation(config, options.deployment);
      if (!options.timeouts) {
        throw new ObjectStorageConfigError(
          'The s3 provider needs connection and request deadlines; pass them to the runtime.',
        );
      }
      const client = options.client ?? createS3Client(config, options.timeouts, options.deployment);
      const store = createS3ObjectStore({
        client,
        requestTimeoutMs: options.timeouts.requestTimeoutMs,
        encryption: config.encryption,
        region: config.region,
      });
      return {
        provider: config.provider,
        config,
        store: createRetryingObjectStore(store, {
          policy: resolveObjectStorageRetryPolicy(options.env),
          ...options.retry,
        }),
      };
    }
    case 'memory':
      return {
        provider: config.provider,
        config,
        store: createMemoryObjectStore({ encryption: config.encryption, ...options.memory }),
      };
    case 'none':
      return { provider: config.provider, config, store: null };
  }
}
