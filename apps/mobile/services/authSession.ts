import { getClerkInstance } from '@clerk/expo';
import { SURFACE_TOKEN_HEADER } from '@agiworkforce/types';
import {
  getClerkSurfaceToken,
  getClerkToken,
  getClerkTokenFresh,
  getClerkUserId,
  CLERK_PUBLISHABLE_KEY,
} from '@/src/integrations/clerk';
import { forgetStoredSignIn } from '@/src/features/auth/services/storedSignIn';
import { endClerkSession, isClerkLoaded } from './endClerkSession';

export async function getAuthToken(): Promise<string | null> {
  return getClerkToken();
}

// The gateway admits a phone's session token only beside its surface proof.
// `secureFetch` adds the proof to its own requests, but the image loader, file
// transfers and web views send these headers themselves, and a request that
// carries the bearer alone is refused with 401.
export async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getAuthToken();
  if (!token) return {};
  const proof = await getClerkSurfaceToken();
  return proof
    ? { Authorization: `Bearer ${token}`, [SURFACE_TOKEN_HEADER]: proof }
    : { Authorization: `Bearer ${token}` };
}

export async function refreshAuthSession(): Promise<boolean> {
  try {
    const token = await getClerkTokenFresh();
    return token !== null;
  } catch {
    return false;
  }
}

/**
 * Signs this device out, and rejects when a session on it is still alive afterwards. Behind the App
 * Lock of a cold start the SDK has not loaded and cannot end anything, so the stored sign-in itself
 * is removed. `restartNeeded` is true then: an SDK that is still loading must not write it back.
 */
export async function clearAuthSession(): Promise<{ restartNeeded: boolean }> {
  const clerk = getClerkInstance({ publishableKey: CLERK_PUBLISHABLE_KEY });
  if (isClerkLoaded(clerk)) {
    await endClerkSession(clerk);
    return { restartNeeded: false };
  }
  await forgetStoredSignIn();
  return { restartNeeded: true };
}

export async function getCurrentUserId(): Promise<string | null> {
  return getClerkUserId();
}
