import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockConfig } = vi.hoisted(() => ({ mockConfig: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('./object-storage-runtime', () => ({ objectStorageConfig: mockConfig }));

import { readSignedUploadClaims, signUploadClaims } from './upload-signing';

function setNodeEnv(value: string) {
  vi.stubEnv('NODE_ENV', value);
}

beforeEach(() => {
  mockConfig.mockReturnValue({ secretAccessKey: undefined });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('upload signing without an object-storage secret', () => {
  it.each(['production', 'test'])('refuses to sign in %s', async (env) => {
    setNodeEnv(env);
    await expect(signUploadClaims('purpose', { a: 1 })).rejects.toThrow(/object-storage secret/);
    await expect(readSignedUploadClaims('purpose', 'a.b')).rejects.toThrow(/object-storage secret/);
  });
});

describe('upload signing with an object-storage secret', () => {
  it('round-trips claims and binds the purpose', async () => {
    setNodeEnv('production');
    mockConfig.mockReturnValue({ secretAccessKey: 'storage-secret-for-test' });
    const token = await signUploadClaims('purpose', { a: 1 });
    await expect(readSignedUploadClaims('purpose', token)).resolves.toEqual({ a: 1 });
    await expect(readSignedUploadClaims('other', token)).resolves.toBeNull();
  });
});

describe('upload signing in development without a secret', () => {
  it('keeps a local secret so claims still verify', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'upload-signing-'));
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    try {
      setNodeEnv('development');
      const token = await signUploadClaims('purpose', { a: 1 });
      await expect(readSignedUploadClaims('purpose', token)).resolves.toEqual({ a: 1 });
    } finally {
      vi.restoreAllMocks();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
