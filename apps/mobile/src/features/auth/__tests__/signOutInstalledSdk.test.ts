/**
 * What `signOut` of the installed Clerk SDK does when an answer is missing. These are its facts, not
 * ours: they are why a log out here never calls it, and a new SDK version that changes them shows
 * up here first.
 */
import { act } from '@testing-library/react-native';
import { fakeSignInService, loadInstalledClerk } from '@/test-utils/installedClerk';
import { openAppWithInstalledClerk } from '@/test-utils/installedExpoClerk';

const A = { id: 'sess_a', userId: 'user_a' };
const B = { id: 'sess_b', userId: 'user_b' };

type WithSignOut = { signOut: (options?: { sessionId: string }) => Promise<void> };

async function signedIn(...accounts: (typeof A)[]) {
  const service = fakeSignInService();
  service.signIn(...accounts);
  const clerk = await loadInstalledClerk(service);
  service.requests.length = 0;
  return { service, clerk: clerk as typeof clerk & WithSignOut };
}

describe('signOut of the installed Clerk SDK', () => {
  it('asks only the sign-in service, never our own server', async () => {
    const { service, clerk } = await signedIn(A);

    await clerk.signOut({ sessionId: A.id });

    expect(service.requests).toEqual(['DELETE /v1/client/sessions']);
  });

  it('says it is done with no connection, and shows nobody while the session lives on', async () => {
    const { service, clerk } = await signedIn(A);
    service.be('offline');

    await expect(clerk.signOut()).resolves.toBeUndefined();

    expect(clerk.session).toBeNull();
    expect(service.alive()).toEqual([A.id]);
    expect(clerk.client.signedInSessions.map(({ id }) => id)).toEqual([A.id]);
  });

  it('leaves the app with no known session when it fails', async () => {
    const { service, clerk } = await signedIn(A);
    service.be('fails');
    await expect(clerk.signOut()).rejects.toBeTruthy();
    expect(clerk.session).toBeUndefined();

    const two = await signedIn(A, B);
    two.service.be('offline');
    await expect(two.clerk.signOut({ sessionId: A.id })).rejects.toMatchObject({
      code: 'network_error',
    });
    expect(two.clerk.session).toBeUndefined();
  });

  it('throws the token of the phone away without a connection, so the session can never be ended from here', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const service = fakeSignInService();
    service.signIn(A);
    const { clerk, phoneToken } = await openAppWithInstalledClerk(service);
    expect(phoneToken()).toEqual(expect.any(String));
    service.be('offline');

    await act(() => clerk.signOut());

    expect(clerk.session).toBeNull();
    expect(phoneToken()).toBeNull();
    expect(service.alive()).toEqual([A.id]);
  });
});
