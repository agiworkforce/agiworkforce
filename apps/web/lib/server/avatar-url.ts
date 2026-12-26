import 'server-only';

import { isIdentityProviderImageUrl } from '@/lib/identity/provider-image-origin';
import { objectKeyFromPublicUrl } from '@/lib/server/object-storage';

const AVATAR_KEY_ROOT = 'avatars';

/** Where every photo this account uploads is stored; null for an id that could name another's. */
export function avatarKeyPrefix(userId: string): string | null {
  return userId && !userId.includes('/') ? `${AVATAR_KEY_ROOT}/${userId}/` : null;
}

/**
 * The storage key behind an avatar URL, only when that key is one the avatar
 * upload minted for this account. A URL anyone can set is otherwise a pointer
 * at another account's object.
 */
export function ownAvatarObjectKey(userId: string, url: string): string | null {
  const prefix = avatarKeyPrefix(userId);
  if (!prefix) return null;
  const key = objectKeyFromPublicUrl(url);
  return key?.startsWith(prefix) ? key : null;
}

/**
 * An avatar loads in other members' browsers, so it may come only from this
 * account's own upload or from the identity provider, never a host the account
 * chose.
 */
export function isAcceptableAvatarUrl(userId: string, url: string): boolean {
  return ownAvatarObjectKey(userId, url) !== null || isIdentityProviderImageUrl(url);
}

export function visibleAvatarUrl(userId: string, url: string | null | undefined): string | null {
  return url && isAcceptableAvatarUrl(userId, url) ? url : null;
}
