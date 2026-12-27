/**
 * `@clerk/expo` puts its own `updateClient` around the Clerk SDK: when the session on screen is gone
 * it opens another one of the device by itself, and it does so again whenever its iOS and Android
 * half says that the list of sessions changed. A log out has to go together with that.
 */
import { act } from '@testing-library/react-native';
import { endClerkSessions, forgetClerkSessions } from '@/services/endClerkSession';
import { fakeSignInService } from '@/test-utils/installedClerk';
import { openAppWithInstalledClerk, settle } from '@/test-utils/installedExpoClerk';

const A = { id: 'sess_a', userId: 'user_a' };
const B = { id: 'sess_b', userId: 'user_b' };
const C = { id: 'sess_c', userId: 'user_c' };

async function inExpo(...accounts: (typeof A)[]) {
  const service = fakeSignInService();
  service.signIn(...accounts);
  const app = await openAppWithInstalledClerk(service);
  const { clerk } = app;
  expect(clerk.session?.id).toBe(accounts[0]!.id);
  expect(app.nativeSessionIds()).toEqual(accounts.map(({ id }) => id));
  return {
    ...app,
    service,
    listed: () => clerk.client.signedInSessions.map(({ id }) => id),
    logOutOfA: ({ then }: { then?: typeof A } = {}) =>
      act(async () => {
        const client = await endClerkSessions(clerk, [A.id]);
        if (then) await clerk.setActive({ session: then.id });
        await forgetClerkSessions(clerk, client, [A.id]);
      }),
  };
}

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('shows nobody once the only account is logged out', async () => {
  const { clerk, logOutOfA, nativeSessionIds } = await inExpo(A);

  await logOutOfA();
  await settle();

  expect(clerk.session).toBeNull();
  expect(nativeSessionIds()).toEqual([]);
});

it('stays on the account that was opened before the other one is forgotten', async () => {
  const { service, clerk, logOutOfA, nativeSessionIds } = await inExpo(A, B);

  await logOutOfA({ then: B });
  await settle();

  expect(clerk.session?.id).toBe(B.id);
  expect(service.alive()).toEqual([B.id]);
  expect(nativeSessionIds()).toEqual([B.id]);
});

it('opens the other account by itself when it was not opened first', async () => {
  const { service, clerk, logOutOfA } = await inExpo(A, B);

  await logOutOfA();
  await settle();

  expect(clerk.session?.id).toBe(B.id);
  expect(service.alive()).toEqual([B.id]);
});

describe('a list of sessions that was written before the log out and arrives after it', () => {
  it('does not open the account that left', async () => {
    const { clerk, delayedList, listed, logOutOfA } = await inExpo(A);
    const list = await delayedList();

    await logOutOfA();
    await act(async () => list.arrive());
    await settle();

    expect(clerk.session).toBeNull();
    expect(listed()).toEqual([]);
  });

  it('does not take the account that was chosen off the screen', async () => {
    const { clerk, delayedList, listed, logOutOfA } = await inExpo(A, B);
    const list = await delayedList();

    await logOutOfA({ then: B });
    await act(async () => list.arrive());
    await settle();

    expect(clerk.session?.id).toBe(B.id);
    expect(listed()).toEqual([B.id]);
  });
});

describe('the tokens of the account that left', () => {
  it('are not handed out any more', async () => {
    const { clerk, logOutOfA } = await inExpo(A);
    const session = clerk.session!;
    expect(await session.getToken()).toEqual(expect.any(String));

    await logOutOfA();

    await expect(session.getToken()).rejects.toBeTruthy();
  });

  it('leave the copy the SDK keeps for a start without a connection', async () => {
    const { logOutOfA, storedCopy } = await inExpo(A);
    expect(storedCopy('session_jwt')).toBeTruthy();

    await logOutOfA();
    await settle();

    expect(storedCopy('session_jwt')).toBeFalsy();
    expect(storedCopy('client')).not.toContain(A.id);
  });

  it('leave that copy also when only our own server could say that the session is over', async () => {
    const { service, clerk, storedCopy } = await inExpo(A);
    service.be('offline');

    await act(() => forgetClerkSessions(clerk, null, [A.id]));
    await settle();

    expect(storedCopy('session_jwt')).toBeFalsy();
    expect(storedCopy('client')).not.toContain(A.id);
  });

  it('give way in that copy to those of the account on screen, and of nobody else on the phone', async () => {
    const { service, clerk, storedCopy } = await inExpo(A, C, B);

    await act(async () => {
      const client = await endClerkSessions(clerk, [A.id]);
      await clerk.setActive({ session: B.id });
      service.be('offline');
      await forgetClerkSessions(clerk, client, [A.id]);
    });
    await settle();

    expect(clerk.session?.id).toBe(B.id);
    const [, claims] = (JSON.parse(storedCopy('session_jwt')!) as string).split('.');
    expect(JSON.parse(Buffer.from(claims!, 'base64').toString())).toMatchObject({ sub: B.userId });
  });
});
