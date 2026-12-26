import { SessionNotEndedError, endClerkSession } from '../services/endClerkSession';

type ClerkClient = Parameters<typeof endClerkSession>[0];

const clerk = (state: object) => {
  const signOut = jest.fn(async () => undefined);
  return { signOut, sdk: { signOut, ...state } as unknown as ClerkClient };
};

describe('endClerkSession', () => {
  it.each([
    ['has not loaded', { loaded: false, client: undefined }],
    ['holds no client', { loaded: true, client: null }],
  ])('does not call a session ended when the SDK %s', async (_label, state) => {
    const { sdk, signOut } = clerk(state);

    await expect(endClerkSession(sdk)).rejects.toBeInstanceOf(SessionNotEndedError);
    await expect(endClerkSession(sdk, 'sess_a')).rejects.toBeInstanceOf(SessionNotEndedError);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('is done once the loaded SDK holds no session', async () => {
    const { sdk } = clerk({ loaded: true, client: { signedInSessions: [] } });

    await expect(endClerkSession(sdk)).resolves.toBeUndefined();
  });
});
