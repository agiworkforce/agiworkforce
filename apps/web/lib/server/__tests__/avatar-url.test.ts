import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/object-storage-runtime', () => ({
  getObjectStore: vi.fn(),
  objectStorageConfig: () => ({ publicBaseUrl: 'https://media.example.test/public' }),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: () => ({
    middleware: {
      contentSecurityPolicyOrigins: () => ({
        script: ['https://accounts.identity.example.test', 'https://*.identity.example.test'],
        connect: [],
      }),
    },
  }),
}));

import { isAcceptableAvatarUrl, ownAvatarObjectKey, visibleAvatarUrl } from '../avatar-url';
import { publicUrlForKey } from '../object-storage';
import { uploadObjectKey } from '../upload-keys';
type IdentityModule = typeof import('@/lib/server/identity');

describe('the avatar rule', () => {
  it('accepts the public url of an avatar the upload minted for this account', () => {
    const key = uploadObjectKey('avatar', { userId: 'user-1', fileName: 'me.png' });
    const url = publicUrlForKey(key);

    expect(ownAvatarObjectKey('user-1', url)).toBe(key);
    expect(isAcceptableAvatarUrl('user-1', url)).toBe(true);
  });

  it("refuses another account's avatar and every other key in the bucket", () => {
    const colleague = publicUrlForKey(
      uploadObjectKey('avatar', { userId: 'user-2', fileName: 'me.png' }),
    );
    for (const url of [
      colleague,
      'https://media.example.test/public/avatars/user-1',
      'https://media.example.test/public/avatars/user-10/a.png',
      'https://media.example.test/public/chat-attachments/user-1/a.png',
      'https://media.example.test/public/avatars/user-1/../user-2/a.png',
    ]) {
      expect(ownAvatarObjectKey('user-1', url)).toBeNull();
    }
    expect(ownAvatarObjectKey('', 'https://media.example.test/public/avatars//a.png')).toBeNull();
  });

  it("accepts an image served by the identity provider's own hosts", () => {
    expect(isAcceptableAvatarUrl('user-1', 'https://img.identity.example.test/abc?w=64')).toBe(
      true,
    );
    expect(isAcceptableAvatarUrl('user-1', 'https://accounts.identity.example.test/a')).toBe(true);
  });

  it('refuses any other host, scheme or a look-alike of a provider host', () => {
    for (const url of [
      'https://tracker.example.net/pixel.png',
      'http://img.identity.example.test/abc',
      'https://identity.example.test.evil.example/abc',
      'https://evilidentity.example.test/abc',
      'https://img.identity.example.test:8443/abc',
      'https://user@img.identity.example.test/abc',
      'javascript:alert(1)',
      'not a url',
    ]) {
      expect(isAcceptableAvatarUrl('user-1', url)).toBe(false);
    }
    expect(visibleAvatarUrl('user-1', 'https://tracker.example.net/pixel.png')).toBeNull();
    expect(visibleAvatarUrl('user-1', null)).toBeNull();
  });
});
