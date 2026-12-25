import type { ChildProcessWithoutNullStreams, SpawnOptions } from 'node:child_process';
import os from 'node:os';
import type { DeveloperAccountCall } from './developerAccountSync';

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_FRAME_LENGTH = 1024 * 1024;

export interface AccountConnection {
  call: DeveloperAccountCall;
  close: () => void;
}

/**
 * A CLI process that answers for the account and opens no folder. The coding
 * sessions keep one process per folder; this one is for signing in when no
 * folder is open, and ends with `close`.
 */
export function openAccountConnection(
  clientInfo: { name: string; title: string },
  protocolVersion: number,
  start: (args: readonly string[], options: SpawnOptions) => ChildProcessWithoutNullStreams,
): AccountConnection {
  const child = start(['app-server', '--account-only'], {
    cwd: os.homedir(),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  let buffer = '';
  let nextId = 1;
  let ended: Error | null = null;

  const end = (error: Error): void => {
    if (ended) return;
    ended = error;
    for (const waiting of pending.values()) waiting.reject(error);
    pending.clear();
    child.kill('SIGKILL');
  };

  const accept = (line: string): void => {
    let message: { id?: unknown; result?: unknown; error?: { message?: unknown } };
    try {
      message = JSON.parse(line);
    } catch {
      end(new Error('The AGI CLI wrote something that is not its protocol.'));
      return;
    }
    const waiting = typeof message.id === 'number' ? pending.get(message.id) : undefined;
    if (!waiting) return;
    pending.delete(message.id as number);
    if (message.error) {
      const text = message.error.message;
      waiting.reject(new Error(typeof text === 'string' ? text : 'The AGI CLI refused.'));
    } else waiting.resolve(message.result);
  };

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (line !== '') accept(line);
    }
    if (buffer.length > MAX_FRAME_LENGTH) end(new Error('The AGI CLI wrote an oversized frame.'));
  });
  child.stderr.resume();
  child.stdin.on('error', () => undefined);
  child.once('error', () => end(new Error('The AGI CLI could not be started.')));
  child.once('exit', () => end(new Error('The AGI CLI stopped before it answered.')));

  const call: DeveloperAccountCall = (method, params, timeoutMs = REQUEST_TIMEOUT_MS) => {
    if (ended) return Promise.reject(ended);
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`The AGI CLI did not answer ${method} in time.`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  };

  const opened = call('initialize', {
    clientInfo: { ...clientInfo, version: protocolVersion.toString() },
    protocolVersion,
  });
  opened.catch(() => undefined);

  return {
    call: async (method, params, timeoutMs) => {
      await opened;
      return call(method, params, timeoutMs);
    },
    close: () => end(new Error('The account connection was closed.')),
  };
}
