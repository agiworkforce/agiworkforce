/**
 * `@clerk/expo` puts its own `updateClient` around the Clerk SDK: when the session on screen is gone
 * it opens another one of the device by itself. A log out has to go together with that.
 */
import path from 'path';
import { render } from '@testing-library/react-native';
import {
  endClerkSessions,
  forgetClerkSessions,
  type SessionEndingClerk,
} from '@/services/endClerkSession';
import { fakeSignInService, loadInstalledClerk } from '@/test-utils/installedClerk';

const A = { id: 'sess_a', userId: 'user_a' };
const B = { id: 'sess_b', userId: 'user_b' };

function installedClientSync() {
  const expoRoot = path.dirname(require.resolve('@clerk/expo/package.json'));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(path.join(expoRoot, 'dist/provider/nativeClientSync.js')) as {
    NativeClientSync: React.ComponentType<Record<string, unknown>>;
  };
}

async function inExpo(...accounts: (typeof A)[]) {
  const service = fakeSignInService();
  service.signIn(...accounts);
  const clerk = await loadInstalledClerk(service);
  const { NativeClientSync } = installedClientSync();
  render(
    <NativeClientSync
      enabled={false}
      clerkInstance={clerk}
      nativeRefreshFromJsControllerRef={{ current: null }}
      suppressJsClientChangedRef={{ current: 0 }}
      suppressTokenCacheNotificationsRef={{ current: 0 }}
      tokenCache={undefined}
      tokenCacheListenersRef={{ current: new Set() }}
    />,
  );
  return { service, clerk: clerk as typeof clerk & SessionEndingClerk };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

it('shows nobody once the only account is logged out', async () => {
  const { clerk } = await inExpo(A);

  await forgetClerkSessions(clerk, await endClerkSessions(clerk, [A.id]), [A.id]);
  await settled();

  expect(clerk.session).toBeNull();
});

it('stays on the account that was opened before the other one is forgotten', async () => {
  const { service, clerk } = await inExpo(A, B);

  const client = await endClerkSessions(clerk, [A.id]);
  await clerk.setActive({ session: B.id });
  await forgetClerkSessions(clerk, client, [A.id]);
  await settled();

  expect(clerk.session?.id).toBe(B.id);
  expect(service.alive()).toEqual([B.id]);
});

it('opens the other account by itself when it was not opened first', async () => {
  const { service, clerk } = await inExpo(A, B);

  await forgetClerkSessions(clerk, await endClerkSessions(clerk, [A.id]), [A.id]);
  await settled();

  expect(clerk.session?.id).toBe(B.id);
  expect(service.alive()).toEqual([B.id]);
});
