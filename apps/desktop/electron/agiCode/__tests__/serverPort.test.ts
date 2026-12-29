import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOOPBACK, pickPort, portMemory, type PortMemory } from '../serverPort';

const STANDALONE_PORT = 4773;

let folder: string;
let file: string;
let memory: PortMemory;
let taken: Server[];

const take = (port: number): Promise<void> =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(port, LOOPBACK, () => {
      taken.push(server);
      resolve();
    });
  });

const release = async (): Promise<void> => {
  await Promise.all(
    taken.splice(0).map((server) => new Promise((resolve) => server.close(resolve))),
  );
};

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'agi-code-ports-'));
  file = path.join(folder, 'ports.json');
  memory = portMemory(() => file);
  taken = [];
});

afterEach(async () => {
  await release();
  rmSync(folder, { recursive: true, force: true });
});

describe('the port of the AGI Code server', () => {
  it('stays the same from one start to the next, below the ports a system lends out', async () => {
    const port = await pickPort(memory);

    expect(port).toBeGreaterThanOrEqual(20_000);
    expect(port).toBeLessThan(32_000);
    expect(await pickPort(portMemory(() => file))).toBe(port);
  });

  it('moves aside while another program has it, and returns once it is free', async () => {
    const usual = await pickPort(memory);
    await take(usual);
    const other = await pickPort(memory);
    expect(other).not.toBe(usual);
    expect(await pickPort(memory)).toBe(other);

    await release();
    expect(await pickPort(memory)).toBe(usual);
  });

  it('keeps the first ports when the list is full', async () => {
    const ports: number[] = [];
    for (let start = 0; start < 7; start += 1) {
      const port = await pickPort(memory);
      ports.push(port);
      await take(port);
    }

    expect(memory.read()).toEqual([...ports.slice(0, 4), ports[6]]);
  });

  it('never takes the port of the AGI Code app, nor what is no port, from its file', async () => {
    writeFileSync(
      file,
      JSON.stringify({ ports: [STANDALONE_PORT, 80, '25000', 70_000, 25_000.5] }),
    );

    const port = await pickPort(memory);
    expect(port).toBeGreaterThanOrEqual(20_000);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ports: [port] });
  });

  it('starts over from a file it cannot read', async () => {
    writeFileSync(file, 'not json');

    expect(memory.read()).toEqual([]);
    expect(await pickPort(memory)).toBeGreaterThan(0);
  });
});
