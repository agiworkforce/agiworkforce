import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { INTERNAL_SECRET_MIN_LENGTH } from '../src/constants.js';
import { INTERNAL_SECRET_PLACEHOLDER, weakInternalSecretProblem } from '../src/internal-secret.js';
import { serviceRoot, startServer } from './websocket/harness.js';

const STRONG = 'a'.repeat(INTERNAL_SECRET_MIN_LENGTH);
const WEAK = 'a'.repeat(INTERNAL_SECRET_MIN_LENGTH - 1);

describe('the internal secret strength', () => {
  it('names a problem only for a missing or short secret in production', () => {
    expect(weakInternalSecretProblem({ NODE_ENV: 'production' })).toMatch(
      /SIGNALING_INTERNAL_SECRET/,
    );
    expect(
      weakInternalSecretProblem({ NODE_ENV: 'production', SIGNALING_INTERNAL_SECRET: WEAK }),
    ).toMatch(/SIGNALING_INTERNAL_SECRET/);
    expect(
      weakInternalSecretProblem({ NODE_ENV: 'production', SIGNALING_INTERNAL_SECRET: STRONG }),
    ).toBeNull();
    expect(weakInternalSecretProblem({ NODE_ENV: 'development' })).toBeNull();
  });

  it('production with a weak internal secret does not start', async () => {
    await expect(startServer({ SIGNALING_INTERNAL_SECRET: WEAK })).rejects.toThrow(
      /exited early \(1\)[\s\S]*SIGNALING_INTERNAL_SECRET must be at least/,
    );
  }, 40000);

  it('is not taken for another server that already answers on its port', async () => {
    const other = createServer((_request, response) => response.end('ok'));
    await new Promise<void>((ready) => other.listen(0, '127.0.0.1', ready));
    const { port } = other.address() as AddressInfo;
    try {
      await expect(startServer({ SIGNALING_INTERNAL_SECRET: WEAK }, port)).rejects.toThrow(
        /exited early \(1\)[\s\S]*SIGNALING_INTERNAL_SECRET must be at least/,
      );
      const server = await startServer({}, port);
      expect(server.port).not.toBe(port);
      server.stop();
    } finally {
      other.close();
    }
  }, 40000);

  it('production without an internal secret does not start', async () => {
    await expect(startServer({ SIGNALING_INTERNAL_SECRET: undefined })).rejects.toThrow(
      /exited early \(1\)[\s\S]*SIGNALING_INTERNAL_SECRET must be at least/,
    );
  }, 40000);

  it('refuses the .env.example placeholder by value, at start and in env-doctor', () => {
    const example = readFileSync(resolve(serviceRoot, '.env.example'), 'utf8');
    expect(example).toContain(`SIGNALING_INTERNAL_SECRET=${INTERNAL_SECRET_PLACEHOLDER}\n`);
    expect(INTERNAL_SECRET_PLACEHOLDER.length).toBeGreaterThanOrEqual(INTERNAL_SECRET_MIN_LENGTH);
    expect(
      weakInternalSecretProblem({
        NODE_ENV: 'production',
        SIGNALING_INTERNAL_SECRET: INTERNAL_SECRET_PLACEHOLDER,
      }),
    ).toMatch(/placeholder/);

    const doctor = spawnSync(
      process.execPath,
      [
        resolve(serviceRoot, '../../scripts/env-doctor.mjs'),
        '--scope',
        'signaling',
        '--mode',
        'production',
      ],
      {
        encoding: 'utf8',
        env: {
          PATH: process.env['PATH'] ?? '',
          NODE_ENV: 'production',
          TRUST_PROXY: 'true',
          SIGNALING_INTERNAL_SECRET: INTERNAL_SECRET_PLACEHOLDER,
          SIGNALING_HTTP_URL: 'https://relay.example',
          SIGNALING_WS_URL: 'wss://relay.example/ws',
          SIGNALING_STANDING_URL: 'https://app.example/api/pair/standing',
          ALLOWED_ORIGINS: 'https://app.example',
          NEON_DATABASE_URL: 'postgresql://user:pass@db.example/relay',
        },
      },
    );
    expect(doctor.status).toBe(1);
    expect(`${doctor.stdout}${doctor.stderr}`).toMatch(/placeholder/);
  });

  it('production with the placeholder internal secret does not start', async () => {
    await expect(
      startServer({ SIGNALING_INTERNAL_SECRET: INTERNAL_SECRET_PLACEHOLDER }),
    ).rejects.toThrow(/exited early \(1\)[\s\S]*placeholder/);
  }, 40000);
});
