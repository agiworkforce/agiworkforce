import type { ComponentProps, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({
  saved: { two_factor_enabled: false, session_timeout: 15 } as Record<string, unknown>,
  updateSettings: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));

vi.mock('sonner', () => ({ toast }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('@features/settings/services/user-preferences', async (importOriginal) => {
  const actual = await importOriginal<UserPreferencesModule>();
  const settingsService = {
    getSettings: async () => ({ data: { ...server.saved } }),
    updateSettings: server.updateSettings,
  };
  return { ...actual, default: settingsService, settingsService };
});
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useCurrentUser: () => ({ isLoaded: true, isSignedIn: false, user: null }),
  useSignOut: () => vi.fn(),
  useSessionEndCheck: () => async () => false,
}));
vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<SessionSnapshotModule>()),
  useSessionSnapshot: () => () => null,
}));
vi.mock('@features/settings/hooks/use-mfa-readers', async (importOriginal) => ({
  ...(await importOriginal<MfaReadersModule>()),
  useMfaStatus: () => ({ data: undefined }),
}));
vi.mock('@features/settings/components/Settings/TwoFactorEnrollment', () => ({
  TwoFactorEnrollmentPanel: () => null,
}));
vi.mock('@features/settings/components/Settings/PasswordEditor', () => ({
  PasswordEditor: () => null,
}));
vi.mock('@features/settings/components/Settings/SignInMethodsPanel', () => ({
  SignInMethodsPanel: () => null,
}));
vi.mock('@features/settings/components/Settings/PasskeysPanel', () => ({
  PasskeysPanel: () => null,
}));
vi.mock('@/features/account-security/components/AdvancedAccountSecurityPanel', () => ({
  AdvancedAccountSecurityPanel: () => null,
}));
vi.mock('@features/settings/components/AuditLogPanel', () => ({ AuditLogPanel: () => null }));
vi.mock('@features/settings/components/DeviceSignInToggle', () => ({
  DeviceSignInToggle: () => null,
}));
vi.mock('@/features/support/components/HelpArticleLink', () => ({ HelpArticleLink: () => null }));
vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<UiModule>()),
  Select: ({ value, onValueChange }: ComponentProps<UiModule['Select']>) => (
    <>
      <output aria-label="Chosen limit">{value}</output>
      <button type="button" onClick={() => onValueChange?.('120')}>
        Choose 2 hours
      </button>
    </>
  ),
}));

import { SecuritySection } from './SecuritySection';

type UserPreferencesModule = typeof import('@features/settings/services/user-preferences');
type IdentityClientModule = typeof import('@/lib/identity/client');
type SessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');
type MfaReadersModule = typeof import('@features/settings/hooks/use-mfa-readers');
type UiModule = typeof import('@agiworkforce/ui');

const chosen = () => screen.getByLabelText('Chosen limit');
const save = () => screen.getByRole('button', { name: /Save security settings/ });

async function chooseTwoHours() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  render(<SecuritySection />, { wrapper });
  await waitFor(() => expect(chosen()).toHaveTextContent('15'));
  expect(save()).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Choose 2 hours' }));
  await waitFor(() => expect(save()).toBeEnabled());
}

beforeEach(() => {
  vi.clearAllMocks();
  server.saved = { two_factor_enabled: false, session_timeout: 15 };
});

it('keeps the chosen limit, ready to be saved again, when saving it failed', async () => {
  server.updateSettings.mockResolvedValueOnce({ error: 'Failed to fetch' });
  await chooseTwoHours();
  fireEvent.click(save());
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to save settings'));
  await waitFor(() => expect(save()).toBeEnabled());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(chosen()).toHaveTextContent('120');
  expect(save()).toBeEnabled();

  server.updateSettings.mockImplementationOnce(async (patch: Record<string, unknown>) => {
    server.saved = { ...server.saved, ...patch };
    return {};
  });
  fireEvent.click(save());
  await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
  await waitFor(() => expect(save()).toBeDisabled());
  expect(server.updateSettings).toHaveBeenCalledTimes(2);
  expect(chosen()).toHaveTextContent('120');
});
