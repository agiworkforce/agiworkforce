import { useEffect } from 'react';
import { Platform } from 'react-native';
import {
  AppleAuthenticationCredentialState,
  addRevokeListener,
  getCredentialStateAsync,
} from 'expo-apple-authentication';
import { logOutOrReport } from '@/src/features/accounts/confirmSignOut';
import {
  activeDeviceSessionId,
  getDeviceAccountsClerk,
  type DeviceAccountsClerk,
} from '@/src/features/accounts/deviceAccounts';
import { useAuthStore } from '@/src/features/auth/store';

interface AppleLinkedSession {
  sessionId: string;
  appleUserId: string | null;
}

function appleLinkedSessions(clerk: DeviceAccountsClerk): AppleLinkedSession[] {
  return (clerk.client?.signedInSessions ?? []).flatMap((session) => {
    // The service lists a connection from the moment it is started, also one that was never finished.
    const apple = session.user?.externalAccounts?.find(
      ({ provider, verification }) => provider === 'apple' && verification?.status === 'verified',
    );
    // The SDK keeps the id Apple knows the person by, but leaves it out of its public type.
    const appleUserId = (apple as { providerUserId?: string } | undefined)?.providerUserId ?? null;
    return apple ? [{ sessionId: session.id, appleUserId }] : [];
  });
}

async function isRevoked(appleUserId: string | null): Promise<boolean> {
  if (!appleUserId) return false;
  try {
    const state = await getCredentialStateAsync(appleUserId);
    return state !== AppleAuthenticationCredentialState.AUTHORIZED;
  } catch (error) {
    console.warn('[auth] Apple could not say whether a sign-in was revoked:', error);
    return false;
  }
}

/**
 * Apple says that a sign-in was revoked, not whose. An account that never used Sign in with Apple
 * stays, and of several that did, only the ones Apple no longer vouches for go.
 */
async function sessionsAppleRevoked(clerk: DeviceAccountsClerk): Promise<string[]> {
  const linked = appleLinkedSessions(clerk);
  if (linked.length === 1) return [linked[0]!.sessionId];
  const revoked: string[] = [];
  for (const { sessionId, appleUserId } of linked) {
    if (await isRevoked(appleUserId)) revoked.push(sessionId);
  }
  if (revoked.length > 0) return revoked;
  const shown = activeDeviceSessionId(clerk);
  return linked.some(({ sessionId }) => sessionId === shown) ? [shown!] : [];
}

async function leaveRevokedAccounts(): Promise<void> {
  const clerk = getDeviceAccountsClerk();
  const { signOut } = useAuthStore.getState();
  if (!clerk) {
    await logOutOrReport(signOut());
    return;
  }
  for (const sessionId of await sessionsAppleRevoked(clerk)) {
    await logOutOrReport(signOut({ sessionId }));
  }
}

export function AppleRevokeListener() {
  const signedIn = useAuthStore((state) => state.isClerkSignedIn);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !signedIn) return undefined;
    let subscription: ReturnType<typeof addRevokeListener> | undefined;
    try {
      subscription = addRevokeListener(() => {
        void leaveRevokedAccounts();
      });
    } catch (err) {
      console.warn('[auth] Sign in with Apple revoke listener unavailable:', err);
    }
    return () => subscription?.remove?.();
  }, [signedIn]);

  return null;
}
