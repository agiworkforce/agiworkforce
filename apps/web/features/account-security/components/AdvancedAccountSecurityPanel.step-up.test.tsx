import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountSecurityStatus } from '@agiworkforce/cloud-contracts/account-security';
import type { OwnedStepUpOptions } from '@/features/auth/step-up-fetch';
import * as client from '../lib/account-security-client';
import { AdvancedAccountSecurityPanel } from './AdvancedAccountSecurityPanel';

const listeners = vi.hoisted(() => new Set<() => void>());
const identity = vi.hoisted(() => ({
  auth: { isLoaded: true, isSignedIn: true, userId: 'owner-a', sessionId: 'session-a' },
  clerk: {
    loaded: true,
    user: { id: 'owner-a' },
    session: { id: 'session-a', user: { id: 'owner-a' }, getToken: vi.fn() },
    addListener: vi.fn((listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
  },
}));
const proof = vi.hoisted(() => ({ withStepUp: vi.fn() }));
vi.mock('@clerk/nextjs', () => ({
  useAuth: () => identity.auth,
  useClerk: () => identity.clerk,
}));
vi.mock('@features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: proof.withStepUp, dialog: null }),
}));
const confirmAction = vi.hoisted(() => vi.fn(() => ({ confirm: vi.fn(), dialog: null })));
vi.mock('@agiworkforce/ui', async () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    Alert: Box,
    AlertDescription: Box,
    Card: Box,
    CardContent: Box,
    CardDescription: Box,
    CardHeader: Box,
    CardTitle: Box,
    Button: ({
      variant: _variant,
      size: _size,
      ...props
    }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: string }) => (
      <button {...props} />
    ),
    Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
    Spinner: () => <span role="status">Working</span>,
    useConfirmAction: confirmAction,
  };
});
vi.mock('../lib/account-security-client', async (importOriginal) => {
  const actual = await importOriginal<ImportedModule0>();
  return {
    ...actual,
    addCredential: vi.fn(),
    canUseWebAuthn: vi.fn(),
    fetchAccountSecurityStatus: vi.fn(),
  };
});

const available: AccountSecurityStatus = { state: 'available', credentials: [] };
const credential = {
  id: 'credential-1',
  name: 'Key',
  kind: 'passkey' as const,
  worksAcrossDevices: true,
  createdAt: '2026-11-01T12:00:00.000Z',
  lastUsedAt: null,
};

function changeIdentity(userId: string, sessionId: string) {
  identity.auth = { isLoaded: true, isSignedIn: true, userId, sessionId };
  identity.clerk.user = { id: userId };
  identity.clerk.session = { id: sessionId, user: { id: userId }, getToken: vi.fn() };
}

/** The runner the panel hands the client, with the owned options it forwarded to `withStepUp`. */
function captureRunner() {
  let owned: OwnedStepUpOptions | undefined;
  let release!: (response: Response) => void;
  const proofResponse = new Promise<Response>((resolve) => {
    release = resolve;
  });
  proof.withStepUp.mockImplementation(
    (_send: unknown, _resource: unknown, options?: OwnedStepUpOptions) => {
      owned = options;
      return proofResponse;
    },
  );
  vi.mocked(client.addCredential).mockImplementation(async (_name, runStepUp) => {
    await runStepUp!(async () => new Response(null));
    return credential;
  });
  return { owned: () => owned, release: () => release(new Response(null)) };
}

async function addPasskey() {
  const setUp = await screen.findByRole('button', { name: 'Set up' });
  await waitFor(() => expect(setUp).toBeEnabled());
  fireEvent.click(setUp);
  fireEvent.change(
    await screen.findByRole('textbox', { name: 'Name for the new passkey or security key' }),
    { target: { value: 'Key' } },
  );
  const button = await screen.findByRole('button', { name: 'Add passkey or security key' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  changeIdentity('owner-a', 'session-a');
  vi.mocked(client.canUseWebAuthn).mockReturnValue(true);
  vi.mocked(client.fetchAccountSecurityStatus).mockResolvedValue(available);
});

describe('Advanced Account Security step-up ownership', () => {
  it('runs the proof flow under an authority bound to the opening session', async () => {
    const run = captureRunner();
    render(<AdvancedAccountSecurityPanel />);
    await addPasskey();

    await waitFor(() => expect(run.owned()).toBeDefined());
    expect(confirmAction).toHaveBeenCalledWith({ lang: 'en', dir: 'ltr' });
    const authority = run.owned()!.authority;
    expect(authority.session.sessionId).toBe('session-a');
    expect(authority.session.userId).toBe('owner-a');
    expect(authority.isCurrent()).toBe(true);

    await act(async () => {
      changeIdentity('owner-a', 'session-b');
      for (const listener of listeners) listener();
    });

    expect(authority.isCurrent()).toBe(false);
    expect(authority.signal.aborted).toBe(true);
    await act(async () => run.release());
  });

  it('retires the authority once the proof flow settles', async () => {
    const run = captureRunner();
    render(<AdvancedAccountSecurityPanel />);
    await addPasskey();
    await waitFor(() => expect(run.owned()).toBeDefined());
    const authority = run.owned()!.authority;
    expect(authority.signal.aborted).toBe(false);

    await act(async () => run.release());

    await waitFor(() => expect(authority.signal.aborted).toBe(true));
  });

  it('retires the authority when the panel unmounts mid-challenge', async () => {
    const run = captureRunner();
    const view = render(<AdvancedAccountSecurityPanel />);
    await addPasskey();
    await waitFor(() => expect(run.owned()).toBeDefined());
    const authority = run.owned()!.authority;

    view.unmount();

    expect(authority.isCurrent()).toBe(false);
    run.release();
  });
});

type ImportedModule0 = typeof import('../lib/account-security-client');
