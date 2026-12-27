import {
  resolveKeyValueRuntime,
  type KeyValueProvider,
  type KeyValueRuntime,
  type KeyValueStore,
  type RateLimiter,
} from '@agiworkforce/key-value';

const RUNTIME_KEY = Symbol.for('agiworkforce.key-value.runtime');

type RuntimeHost = typeof globalThis & { [RUNTIME_KEY]?: KeyValueRuntime };

/**
 * The one place this app resolves a key-value backend. Every consumer takes the
 * port from here, so swapping the backend is an environment change rather than
 * an edit at each call site. The runtime hangs on the process: pages and API
 * routes are built apart, each with a copy of this module, and with the memory
 * provider a copy of its own would hide from a page what a route just wrote.
 */
function keyValueRuntime(): KeyValueRuntime {
  const host = globalThis as RuntimeHost;
  return (host[RUNTIME_KEY] ??= resolveKeyValueRuntime());
}

export function getKeyValueStore(): KeyValueStore | null {
  return keyValueRuntime().store;
}

export function getKeyValueRateLimiter(): RateLimiter | null {
  return keyValueRuntime().rateLimiter;
}

export function getKeyValueProvider(): KeyValueProvider {
  return keyValueRuntime().provider;
}
