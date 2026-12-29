import { randomInt } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';

export const LOOPBACK = '127.0.0.1';
/** The AGI Code app listens here, so this shell never does. */
const STANDALONE_PORT = 4773;
/** Below the ports a system lends to any program for a moment, so one of these is free again at the next start. */
const OWN_PORTS = { from: 20_000, to: 32_000 };
const RANDOM_TRIES = 20;
const REMEMBERED_PORTS = 5;

export interface PortMemory {
  read: () => readonly number[];
  write: (ports: readonly number[]) => void;
}

const mayUse = (port: unknown): port is number =>
  typeof port === 'number' &&
  Number.isInteger(port) &&
  port >= 1024 &&
  port <= 65_535 &&
  port !== STANDALONE_PORT;

/** Resolves to the port it could listen on, or null. Port 0 lets the system choose. */
function tryPort(port: number): Promise<number | null> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(null));
    probe.listen(port, LOOPBACK, () => {
      const address = probe.address();
      probe.close(() => resolve(address && typeof address === 'object' ? address.port : null));
    });
  });
}

async function newPort(): Promise<number> {
  for (let tries = 0; tries < RANDOM_TRIES; tries += 1) {
    const port = await tryPort(randomInt(OWN_PORTS.from, OWN_PORTS.to));
    if (port !== null) return port;
  }
  for (;;) {
    const port = await tryPort(0);
    if (port === null) throw new Error('This computer gave no free port.');
    if (mayUse(port)) return port;
  }
}

/**
 * AGI Code keeps unsent messages, themes and its layout in the browser storage
 * of its page, which belongs to one address. A new port would leave them
 * behind, so the ports of earlier starts come first, the oldest one ahead.
 */
export async function pickPort(memory: PortMemory): Promise<number> {
  const known = memory.read().filter(mayUse);
  for (const port of known) {
    if ((await tryPort(port)) !== null) return port;
  }
  const port = await newPort();
  memory.write([...known.slice(0, REMEMBERED_PORTS - 1), port]);
  return port;
}

export function portMemory(file: () => string): PortMemory {
  return {
    read: () => {
      try {
        const { ports } = JSON.parse(readFileSync(file(), 'utf8')) as { ports?: unknown };
        return Array.isArray(ports) ? ports.filter(mayUse) : [];
      } catch {
        return [];
      }
    },
    write: (ports) => {
      try {
        writeFileSync(file(), `${JSON.stringify({ ports })}\n`, { encoding: 'utf8', mode: 0o600 });
      } catch (error) {
        console.warn('[agi-code] could not keep the port for the next start:', error);
      }
    },
  };
}
