import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ clerk: null as unknown }));

vi.mock('@clerk/nextjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuth: () => {
    const { user, session } = mocks.clerk as ReturnType<typeof signedIn>;
    return { isLoaded: true, isSignedIn: true, userId: user.id, sessionId: session.id };
  },
  useClerk: () => mocks.clerk,
  useSession: () => ({ session: (mocks.clerk as ReturnType<typeof signedIn>).session }),
  useUser: () => ({
    isLoaded: true,
    isSignedIn: true,
    user: (mocks.clerk as ReturnType<typeof signedIn>).user,
  }),
}));

import { PasskeysPanel } from './PasskeysPanel';
import { SignInMethodsPanel } from './SignInMethodsPanel';

/** The service's refusal of a sign-in that is no longer fresh, as the tester's log has it. */
const NOT_FRESH = Object.assign(new Error('forbidden'), {
  status: 403,
  errors: [{ code: 'session_reverification_required', message: 'Reverification required' }],
});

function signedIn() {
  let fresh = false;
  const listeners = new Set<() => void>();
  const whenFresh = <T,>(answer: T) =>
    vi.fn(async (): Promise<T> => {
      if (!fresh) throw NOT_FRESH;
      return answer;
    });
  const user = {
    id: 'person',
    passwordEnabled: true,
    twoFactorEnabled: false,
    passkeys: [
      {
        id: 'pk_1',
        name: 'MacBook',
        createdAt: new Date('2026-09-01'),
        lastUsedAt: null,
        delete: whenFresh(undefined),
      },
    ],
    externalAccounts: [
      {
        id: 'external-1',
        provider: 'google',
        emailAddress: 'person@example.com',
        verification: { status: 'verified' },
        destroy: whenFresh(undefined),
      },
    ],
    primaryEmailAddress: {
      emailAddress: 'person@example.com',
      verification: { status: 'verified' },
    },
    reload: vi.fn(async () => ({ id: 'person' })),
    createPasskey: whenFresh(undefined),
    createExternalAccount: whenFresh({
      verification: { externalVerificationRedirectURL: new URL('https://provider.example/start') },
    }),
  };
  // Every answer of the service makes the SDK build new objects for the same session and user.
  const rebuild = () => {
    clerk.user = { ...user };
    clerk.session = { ...session, user: clerk.user };
    act(() => {
      for (const listener of [...listeners]) listener();
    });
  };
  const session = {
    id: 'session-a',
    user,
    getToken: async () => 'token-a',
    startVerification: vi.fn(async (_: { level: string }) => {
      rebuild();
      return {
        status: 'needs_first_factor',
        supportedFirstFactors: [{ strategy: 'password' }],
        supportedSecondFactors: [],
      };
    }),
    attemptFirstFactorVerification: vi.fn(async (_: { password: string }) => {
      fresh = true;
      rebuild();
      return { status: 'complete' };
    }),
  };
  const clerk = {
    loaded: true,
    user,
    session,
    calls: { user, session },
    addListener: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return clerk;
}

let clerk: ReturnType<typeof signedIn>;
const assign = vi.fn();

beforeEach(() => {
  clerk = signedIn();
  mocks.clerk = clerk;
  assign.mockClear();
  vi.stubGlobal('location', { ...window.location, href: 'https://agi.example/settings', assign });
  vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        identities: [],
        providers: [
          { id: 'google', label: 'Google' },
          { id: 'github', label: 'GitHub' },
        ],
        consequence: 'You cannot sign in with it.',
      }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function confirmItIsYou() {
  await screen.findByText('Confirm it is you');
  await userEvent.type(await screen.findByLabelText('Password'), 'secret{Enter}');
}

describe('a change of the sign-in methods when the sign-in is not fresh', () => {
  it('connects a provider after the person has confirmed it is them', async () => {
    clerk.calls.user.externalAccounts = [];
    render(<SignInMethodsPanel />);
    const [connectGoogle] = await screen.findAllByRole('button', { name: 'Connect' });
    await userEvent.click(connectGoogle!);

    expect(await screen.findByText(/able to sign in to this account with Google/)).toBeVisible();
    expect(assign).not.toHaveBeenCalled();
    await confirmItIsYou();

    await waitFor(() =>
      expect(assign).toHaveBeenCalledExactlyOnceWith('https://provider.example/start'),
    );
    expect(clerk.calls.session.startVerification).toHaveBeenCalledWith({ level: 'first_factor' });
    expect(clerk.calls.user.createExternalAccount).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('changes nothing and says nothing went wrong when the question is closed', async () => {
    render(<SignInMethodsPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    await screen.findByLabelText('Password');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled());
    expect(clerk.calls.user.createExternalAccount).toHaveBeenCalledOnce();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('disconnects a provider after the confirmation', async () => {
    render(<SignInMethodsPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    const asked = await screen.findByRole('alertdialog');
    await userEvent.click(within(asked).getByRole('button', { name: 'Disconnect' }));
    await confirmItIsYou();
    await waitFor(() =>
      expect(clerk.calls.user.externalAccounts[0]!.destroy).toHaveBeenCalledTimes(2),
    );
    await waitFor(() => expect(clerk.calls.user.reload).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('adds a passkey after the confirmation', async () => {
    render(<PasskeysPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a passkey' }));
    await confirmItIsYou();
    await waitFor(() => expect(clerk.calls.user.createPasskey).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(clerk.calls.user.reload).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a passkey' })).toBeEnabled();
  });

  it('removes a passkey after the confirmation', async () => {
    render(<PasskeysPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove MacBook' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove passkey' }));
    await confirmItIsYou();
    await waitFor(() => expect(clerk.calls.user.passkeys[0]!.delete).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
