import {
  KEY_VALUE_REDIS_URL_ENV,
  readUpstashCredentials,
  selectKeyValueProvider,
} from '@agiworkforce/key-value';
import { logger } from './logger';
import { isProductionRuntime } from './config/runtime-environment';

export const REDIS_OUTAGE_POLICY_ENV = 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY';

export type RedisOutagePolicy = 'fail-closed' | 'fail-open';

/** A shared store is the Redis REST service, or a Redis server a self-hosted deployment runs. */
export function hasSharedStoreCredentials(): boolean {
  if (selectKeyValueProvider() === 'redis') {
    return Boolean(process.env[KEY_VALUE_REDIS_URL_ENV]?.trim());
  }
  return readUpstashCredentials() !== null;
}

export function isRateLimitProductionRuntime(): boolean {
  return isProductionRuntime();
}

export function resolveRedisOutagePolicy(): RedisOutagePolicy {
  const configured = process.env[REDIS_OUTAGE_POLICY_ENV]?.trim().toLowerCase();
  if (configured === 'fail-closed' || configured === 'fail-open') return configured;
  if (configured) {
    logger.error(
      { [REDIS_OUTAGE_POLICY_ENV]: configured },
      'Unrecognised Redis outage policy; enforcing fail-closed',
    );
    return 'fail-closed';
  }
  return hasSharedStoreCredentials() || isRateLimitProductionRuntime()
    ? 'fail-closed'
    : 'fail-open';
}
