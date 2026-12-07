import { afterEach, describe, expect, it, vi } from 'vitest';
import { createS3Client } from '../adapters/s3';
import { resolveObjectStorageConfig } from '../config';
import {
  assertObjectStorageEnvironmentIsolation,
  isLoopbackObjectStorageEndpoint,
  isObjectStorageEnvironmentPermitted,
  ObjectStorageEnvironmentMismatchError,
  resolveStorageDeployment,
  type StorageDeployment,
} from '../environment-isolation';
import { resolveObjectStorageRuntime } from '../factory';
import { createFakeS3Endpoint } from './fake-s3-endpoint';

const TIMEOUTS = { connectionTimeoutMs: 1_000, requestTimeoutMs: 5_000 };

// A remote store shaped like the one a developer's environment file carried:
// the provider-specific names, an account-derived endpoint and no marker.
const REMOTE_STORE = {
  CLOUDFLARE_R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  CLOUDFLARE_R2_ACCESS_KEY_ID: 'remote-access',
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'remote-secret',
  CLOUDFLARE_R2_BUCKET_NAME: 'media',
  CLOUDFLARE_R2_PRIVATE_BUCKET_NAME: 'media-private',
};

const LOOPBACK_STORE = {
  AGI_STORAGE_ENDPOINT: 'http://127.0.0.1:9000',
  AGI_STORAGE_ACCESS_KEY_ID: 'local-access',
  AGI_STORAGE_SECRET_ACCESS_KEY: 'local-secret',
  AGI_STORAGE_PRIVATE_BUCKET: 'media-private',
  AGI_STORAGE_FORCE_PATH_STYLE: '1',
};

function marked(environment: StorageDeployment, env: Record<string, string> = REMOTE_STORE) {
  return { ...env, AGI_STORAGE_ENVIRONMENT: environment };
}

function check(storage: Record<string, string>, deployment: StorageDeployment): void {
  assertObjectStorageEnvironmentIsolation(resolveObjectStorageConfig(storage), deployment);
}

function refusal(action: () => unknown): ObjectStorageEnvironmentMismatchError {
  try {
    action();
  } catch (error) {
    if (error instanceof ObjectStorageEnvironmentMismatchError) return error;
    throw error;
  }
  throw new Error('Expected the store to be refused.');
}

// A Vercel function: the platform sets VERCEL_ENV and, at runtime only, a region.
const VERCEL_PRODUCTION_RUNTIME = {
  VERCEL_ENV: 'production',
  VERCEL_REGION: 'platform-region',
  NODE_ENV: 'production',
};

describe('resolveStorageDeployment', () => {
  it('takes production only from a platform declaration', () => {
    expect(resolveStorageDeployment(VERCEL_PRODUCTION_RUNTIME)).toBe('production');
    expect(resolveStorageDeployment({ AGI_DEPLOY_ENV: 'production' })).toBe('production');
  });

  it('reads a pulled production file without the runtime-only region as development', () => {
    // The key set `vercel pull` writes for production: VERCEL_ENV, no VERCEL_REGION.
    expect(
      resolveStorageDeployment({ VERCEL: '1', VERCEL_ENV: 'production', NODE_ENV: 'production' }),
    ).toBe('development');
    expect(
      resolveStorageDeployment({ VERCEL_ENV: 'production', VERCEL_REGION: '  ', NODE_ENV: 'test' }),
    ).toBe('test');
  });

  it('takes a non-production Vercel claim without corroboration, since it grants nothing', () => {
    expect(resolveStorageDeployment({ VERCEL_ENV: 'development', NODE_ENV: 'production' })).toBe(
      'development',
    );
  });

  it('reads a production build as development, since the build has no region to verify', () => {
    expect(
      resolveStorageDeployment({
        VERCEL: '1',
        VERCEL_ENV: 'production',
        NODE_ENV: 'production',
        NEXT_PHASE: 'phase-production-build',
      }),
    ).toBe('development');
  });

  it('reads a locally started compiled build as development, not production', () => {
    expect(resolveStorageDeployment({ NODE_ENV: 'production' })).toBe('development');
  });

  it('honours AGI_DEPLOY_ENV only off Vercel, so it cannot lift a pulled file', () => {
    expect(resolveStorageDeployment({ AGI_DEPLOY_ENV: 'preview', NODE_ENV: 'production' })).toBe(
      'preview',
    );
    expect(
      resolveStorageDeployment({
        AGI_DEPLOY_ENV: 'production',
        VERCEL_ENV: 'production',
        NODE_ENV: 'production',
      }),
    ).toBe('development');
    expect(resolveStorageDeployment({ VERCEL_ENV: 'preview', NODE_ENV: 'production' })).toBe(
      'preview',
    );
  });

  it('falls back to test or development by NODE_ENV', () => {
    expect(resolveStorageDeployment({ NODE_ENV: 'test' })).toBe('test');
    expect(resolveStorageDeployment({ NODE_ENV: 'development' })).toBe('development');
    expect(resolveStorageDeployment({})).toBe('development');
    expect(resolveStorageDeployment({ AGI_DEPLOY_ENV: 'staging' })).toBe('development');
  });
});

describe('assertObjectStorageEnvironmentIsolation', () => {
  it('leaves production exactly as provisioned: an unmarked store is allowed', () => {
    expect(() => check(REMOTE_STORE, 'production')).not.toThrow();
    expect(() => check(marked('production'), 'production')).not.toThrow();
  });

  it('refuses production writing into a store kept for another environment', () => {
    expect(() => check(marked('development'), 'production')).toThrow(
      ObjectStorageEnvironmentMismatchError,
    );
    expect(() => check(marked('preview'), 'production')).toThrow(/marked AGI_STORAGE_ENVIRONMENT/);
  });

  it.each<StorageDeployment>(['preview', 'development', 'test'])(
    'refuses a %s runtime a store marked production',
    (deployment) => {
      expect(() => check(marked('production'), deployment)).toThrow(
        ObjectStorageEnvironmentMismatchError,
      );
      expect(() => check(marked('production', LOOPBACK_STORE), deployment)).toThrow(
        ObjectStorageEnvironmentMismatchError,
      );
    },
  );

  it.each<StorageDeployment>(['preview', 'development', 'test'])(
    'refuses a %s runtime an unmarked remote store',
    (deployment) => {
      expect(() => check(REMOTE_STORE, deployment)).toThrow(/carries no AGI_STORAGE_ENVIRONMENT/);
    },
  );

  it('refuses a store marked for a different non-production environment', () => {
    expect(() => check(marked('development'), 'preview')).toThrow(/is marked development/);
    expect(() => check(marked('preview'), 'development')).toThrow(/is marked preview/);
  });

  it('allows a store declared for the same environment', () => {
    expect(() => check(marked('preview'), 'preview')).not.toThrow();
    expect(() => check(marked('development'), 'development')).not.toThrow();
    expect(() => check(marked('test'), 'test')).not.toThrow();
  });

  it('allows a local runtime its own dev store: loopback endpoint or memory provider', () => {
    expect(() => check(LOOPBACK_STORE, 'development')).not.toThrow();
    expect(() => check(LOOPBACK_STORE, 'test')).not.toThrow();
    expect(() => check({ AGI_STORAGE_PROVIDER: 'memory' }, 'development')).not.toThrow();
    expect(() => check({ AGI_STORAGE_PROVIDER: 'memory' }, 'preview')).not.toThrow();
    expect(() => check({}, 'development')).not.toThrow();
  });

  it('names environments and variables but never the endpoint, account or bucket', () => {
    let message = '';
    try {
      check(REMOTE_STORE, 'development');
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/AGI_STORAGE_ENVIRONMENT=development/);
    expect(message).not.toContain(REMOTE_STORE.CLOUDFLARE_R2_ACCOUNT_ID);
    expect(message).not.toContain(REMOTE_STORE.CLOUDFLARE_R2_PRIVATE_BUCKET_NAME);
  });
});

describe('the storage environment marker', () => {
  it('is read from AGI_STORAGE_ENVIRONMENT, case-insensitively', () => {
    expect(resolveObjectStorageConfig(marked('preview')).environment).toBe('preview');
    const shouted = { ...REMOTE_STORE, AGI_STORAGE_ENVIRONMENT: ' Production ' };
    expect(() => check(shouted, 'production')).not.toThrow();
    expect(() => check(shouted, 'development')).toThrow(/is marked production/);
    expect(resolveObjectStorageConfig(REMOTE_STORE).environment).toBeUndefined();
  });

  it('leaves a mistyped marker to the guard, so reading configuration never throws on it', () => {
    expect(() =>
      resolveObjectStorageConfig({ ...REMOTE_STORE, AGI_STORAGE_ENVIRONMENT: 'prod' }),
    ).not.toThrow();
  });

  it.each<StorageDeployment>(['production', 'preview', 'development', 'test'])(
    'refuses a %s runtime a store whose marker names no environment, never reading it as unmarked',
    (deployment) => {
      const mistyped = { ...REMOTE_STORE, AGI_STORAGE_ENVIRONMENT: 'staging' };
      const error = refusal(() => check(mistyped, deployment));
      expect(error.deployment).toBe(deployment);
      expect(error.storageEnvironment).toBe('invalid');
      expect(error.message).not.toContain('staging');
    },
  );
});

describe('isObjectStorageEnvironmentPermitted', () => {
  it('answers instead of throwing, for a "storage configured" check', () => {
    expect(
      isObjectStorageEnvironmentPermitted(resolveObjectStorageConfig(REMOTE_STORE), 'production'),
    ).toBe(true);
    expect(
      isObjectStorageEnvironmentPermitted(resolveObjectStorageConfig(REMOTE_STORE), 'development'),
    ).toBe(false);
    expect(
      isObjectStorageEnvironmentPermitted(
        resolveObjectStorageConfig({ ...REMOTE_STORE, AGI_STORAGE_ENVIRONMENT: 'prod' }),
        'production',
      ),
    ).toBe(false);
    expect(
      isObjectStorageEnvironmentPermitted(
        resolveObjectStorageConfig(LOOPBACK_STORE),
        'development',
      ),
    ).toBe(true);
  });
});

describe('createS3Client', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses to build a client for a store the runtime was not declared for', () => {
    const error = refusal(() =>
      createS3Client(resolveObjectStorageConfig(REMOTE_STORE), TIMEOUTS, 'development'),
    );
    expect(error.deployment).toBe('development');
    expect(error.storageEnvironment).toBeUndefined();
  });

  it('refuses even when the configuration names another provider', () => {
    const config = { ...resolveObjectStorageConfig(REMOTE_STORE), provider: 'none' as const };
    expect(() => createS3Client(config, TIMEOUTS, 'preview')).toThrow(
      ObjectStorageEnvironmentMismatchError,
    );
  });

  it('reads the deployment from the process when none is given', () => {
    vi.stubEnv('AGI_DEPLOY_ENV', '');
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL_REGION', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => createS3Client(resolveObjectStorageConfig(REMOTE_STORE), TIMEOUTS)).toThrow(
      ObjectStorageEnvironmentMismatchError,
    );

    vi.stubEnv('VERCEL_REGION', 'platform-region');
    expect(createS3Client(resolveObjectStorageConfig(REMOTE_STORE), TIMEOUTS)).toBeDefined();
  });

  it('builds a client for a declared store or a loopback one', () => {
    expect(
      createS3Client(resolveObjectStorageConfig(marked('preview')), TIMEOUTS, 'preview'),
    ).toBeDefined();
    expect(
      createS3Client(resolveObjectStorageConfig(LOOPBACK_STORE), TIMEOUTS, 'development'),
    ).toBeDefined();
  });
});

describe('isLoopbackObjectStorageEndpoint', () => {
  it('accepts only addresses nothing else can share', () => {
    expect(isLoopbackObjectStorageEndpoint('http://localhost:9000')).toBe(true);
    expect(isLoopbackObjectStorageEndpoint('http://127.0.0.1:9000')).toBe(true);
    expect(isLoopbackObjectStorageEndpoint('http://[::1]:9000')).toBe(true);
    expect(isLoopbackObjectStorageEndpoint('http://minio.localhost:9000')).toBe(true);
    expect(isLoopbackObjectStorageEndpoint('http://127.12.0.3:9000')).toBe(true);
    expect(isLoopbackObjectStorageEndpoint('http://127.1:9000')).toBe(true);
    expect(isLoopbackObjectStorageEndpoint('http://127.example.com:9000')).toBe(false);
    expect(isLoopbackObjectStorageEndpoint('http://127.0.0.1.example.com')).toBe(false);
    expect(isLoopbackObjectStorageEndpoint('https://storage.example.test')).toBe(false);
    expect(isLoopbackObjectStorageEndpoint('http://localhost.example.test')).toBe(false);
    expect(isLoopbackObjectStorageEndpoint('not a url')).toBe(false);
    expect(isLoopbackObjectStorageEndpoint(undefined)).toBe(false);
  });
});

describe('resolveObjectStorageRuntime', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses to build a remote store a local runtime is not entitled to', () => {
    expect(() =>
      resolveObjectStorageRuntime({
        env: REMOTE_STORE,
        timeouts: TIMEOUTS,
        deployment: 'development',
      }),
    ).toThrow(ObjectStorageEnvironmentMismatchError);
  });

  it('refuses the incident shape: a compiled build started locally with production keys', () => {
    vi.stubEnv('AGI_DEPLOY_ENV', '');
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => resolveObjectStorageRuntime({ env: REMOTE_STORE, timeouts: TIMEOUTS })).toThrow(
      ObjectStorageEnvironmentMismatchError,
    );
  });

  it('reads the deployment from the process, not from the storage environment it was given', () => {
    vi.stubEnv('AGI_DEPLOY_ENV', '');
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('NODE_ENV', 'test');
    expect(() =>
      resolveObjectStorageRuntime({
        env: { ...REMOTE_STORE, VERCEL_ENV: 'production' },
        timeouts: TIMEOUTS,
      }),
    ).toThrow(ObjectStorageEnvironmentMismatchError);

    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL_REGION', 'platform-region');
    const endpoint = createFakeS3Endpoint(resolveObjectStorageConfig(REMOTE_STORE), TIMEOUTS);
    const runtime = resolveObjectStorageRuntime({
      env: REMOTE_STORE,
      timeouts: TIMEOUTS,
      client: endpoint.client,
    });
    expect(runtime.provider).toBe('s3');
    expect(runtime.store).not.toBeNull();
  });

  it('builds a production store from an unmarked environment, as production has today', async () => {
    const endpoint = createFakeS3Endpoint(resolveObjectStorageConfig(REMOTE_STORE), TIMEOUTS);
    const runtime = resolveObjectStorageRuntime({
      env: REMOTE_STORE,
      timeouts: TIMEOUTS,
      client: endpoint.client,
      deployment: 'production',
    });
    await runtime.store?.put({
      bucket: 'media-private',
      key: 'k',
      body: new Uint8Array([1]),
      contentType: 'text/plain',
    });
    expect(endpoint.sent).toEqual(['put media-private/k text/plain']);
  });
});
