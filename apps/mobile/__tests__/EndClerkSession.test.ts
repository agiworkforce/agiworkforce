import path from 'path';
import {
  SessionNotEndedError,
  endClerkSessions,
  forgetClerkSessions,
  isClerkLoaded,
  type SessionEndingClerk,
} from '../services/endClerkSession';
import { withSignInService } from '../test-utils/clerkDouble';

const holding = (...ids: string[]) => {
  const signedInSessions = ids.map((id) => ({ id }));
  const clerk = {
    loaded: true,
    session: signedInSessions[0] ?? null,
    client: { signedInSessions },
    setActive: jest.fn(async () => undefined),
  };
  const service = withSignInService(clerk);
  return { clerk: clerk as typeof clerk & SessionEndingClerk, service };
};

describe('endClerkSessions', () => {
  it.each([
    ['has not loaded', { loaded: false, client: undefined }],
    ['holds no client', { loaded: true, client: null }],
    [
      'started without a connection and without a copy',
      { loaded: true, client: { id: 'client_DUMMY_ID', signedInSessions: [] } },
    ],
  ])('does not call a session ended when the SDK %s', async (_label, state) => {
    const clerk = { ...state, setActive: jest.fn() } as unknown as SessionEndingClerk;

    await expect(endClerkSessions(clerk, ['sess_a'])).rejects.toMatchObject({ session: 'unasked' });
    await expect(endClerkSessions(clerk, [])).rejects.toBeInstanceOf(SessionNotEndedError);
  });

  it('knows the client the installed SDK stands in with when it has no copy', () => {
    const sdk = path.dirname(require.resolve('@clerk/expo/package.json'));
    const { DUMMY_CLERK_CLIENT_RESOURCE } = jest.requireActual<{
      DUMMY_CLERK_CLIENT_RESOURCE: { id: string };
    }>(path.join(sdk, 'dist/cache/dummy-data/client-resource.js'));

    const client = { id: DUMMY_CLERK_CLIENT_RESOURCE.id, signedInSessions: [] };
    expect(isClerkLoaded({ loaded: true, client })).toBe(false);
  });

  it('asks for the named sessions only and leaves what the SDK shows alone', async () => {
    const { clerk, service } = holding('sess_a', 'sess_b');

    await endClerkSessions(clerk, ['sess_a']);

    expect(service.ended).toEqual(['sess_a']);
    expect(clerk.session).toEqual({ id: 'sess_a' });
  });
});

describe('forgetClerkSessions', () => {
  it('takes a session out of what the SDK holds without a list from the service', async () => {
    const { clerk } = holding('sess_a', 'sess_b');

    await forgetClerkSessions(clerk, null, ['sess_a']);

    expect(clerk.client.signedInSessions).toEqual([{ id: 'sess_b' }]);
    expect(clerk.session).toBeNull();
  });

  it('does not let a list from before the account on screen signed in take it away', async () => {
    const { clerk } = holding('sess_new', 'sess_a');

    await forgetClerkSessions(clerk, { sessions: [] }, ['sess_a']);

    expect(clerk.client.signedInSessions).toEqual([{ id: 'sess_new' }]);
    expect(clerk.session).toEqual({ id: 'sess_new' });
  });
});
