import net from 'node:net';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const DEFAULT_POSTGRES_PORT = 5432;

export class OutsideConnectionRefusedError extends Error {
  constructor(readonly target: string) {
    super(`A live ledger test tried to connect to ${target}. Give it a stand-in instead.`);
    this.name = 'OutsideConnectionRefusedError';
  }
}

interface Target {
  path?: string | undefined;
  host?: string | undefined;
  port?: number | undefined;
}

/** `connect` takes an options object, a port and a host, a path, or those as one list. */
function targetOf(args: readonly unknown[]): Target {
  const [first, second] = Array.isArray(args[0]) ? (args[0] as unknown[]) : args;
  if (typeof first === 'object' && first !== null) {
    const { path, host, port } = first as { path?: string; host?: string; port?: number | string };
    return { path, host: host ?? 'localhost', port: Number(port) };
  }
  if (typeof first === 'string' && !/^\d+$/.test(first)) return { path: first };
  return { host: typeof second === 'string' ? second : 'localhost', port: Number(first) };
}

/**
 * Lets a live ledger test reach its own local database and nothing else: a
 * stand-in someone forgot then fails the case, instead of asking the real
 * service. A local proxy is outside too, so only the database's port is open.
 */
export function allowOnlyTestDatabase(connectionString: string | undefined): string | undefined {
  if (!connectionString) return undefined;
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error('This fixture runs only against a local database whose name ends in _test.');
  }
  const socketFolder = address.searchParams.get('host');
  const port = Number(address.port || DEFAULT_POSTGRES_PORT);
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    const target = targetOf(args);
    const isDatabase = target.path
      ? socketFolder !== null && target.path.startsWith(`${socketFolder}/`)
      : LOCAL_HOSTS.has(target.host ?? '') && target.port === port;
    if (!isDatabase) {
      throw new OutsideConnectionRefusedError(target.path ?? `${target.host}:${target.port}`);
    }
    return Reflect.apply(connect, this, args) as net.Socket;
  } as typeof connect;
  return connectionString;
}
