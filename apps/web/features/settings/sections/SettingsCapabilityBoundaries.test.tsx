import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { AVAILABLE_NOW_LABEL, isReleased, SURFACE_STATUS } from '@/lib/surface-status';
import { NotificationsSection } from './NotificationsSection';
import { SecuritySection } from './SecuritySection';

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  return {
    ...createClerkSessionFixture(
      () => ({
        isLoaded: true,
        isSignedIn: false,
        userId: null,
        sessionId: null,
        getToken: async () => null,
      }),
      { signOut: vi.fn() },
    ),
    useUser: () => ({ isLoaded: true, user: { publicMetadata: { role: 'member' } } }),
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (
    selector: (state: { subscription: { status: string; tier: string } }) => unknown,
  ) => selector({ subscription: { status: 'active', tier: 'premium' } }),
}));

vi.mock('@/app/settings/_lib/preferences-client', async (original) => ({
  ...(await original<MockedModule0>()),
  PREFERENCE_NAMESPACE_SAVED_EVENT: 'agi:preference-namespace-saved',
  fetchStoredPreferenceNamespace: vi.fn(async () => ({})),
  fetchPreferenceNamespace: vi.fn(async () => ({})),
  savePreferenceNamespace: vi.fn(async () => {}),
  refreshProfileConsumers: vi.fn(async () => {}),
  saveDisplayName: vi.fn(async () => {}),
}));

vi.mock('@features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal()),
  useUserSettings: () => ({ data: null, isLoading: false }),
  useUpdateSettings: () => ({ mutate: vi.fn(), isPending: false }),
  useChangePassword: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock('@features/settings/components/Settings/TwoFactor', async (original) => ({
  ...(await original<MockedModule1>()),
  TwoFactorPanel: () => <div>Account controls</div>,
}));

vi.mock('@features/settings/components/AuditLogPanel', () => ({
  AuditLogPanel: () => <div>Security activity</div>,
}));

vi.mock('@agiworkforce/ui', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@agiworkforce/ui');
  return {
    ...actual,
    Switch: ({ checked, 'aria-label': ariaLabel }: { checked: boolean; 'aria-label'?: string }) => (
      <span role="switch" aria-checked={checked} aria-label={ariaLabel} />
    ),
  };
});

describe('Web Settings capability boundaries', () => {
  it('shows only the notification channels with a real sender', async () => {
    render(<NotificationsSection />);

    const scheduleSelect = screen.getByRole('combobox', { name: 'Scheduled task finished' });
    const optionLabels = within(scheduleSelect)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(optionLabels).toEqual(
      isReleased('mobile')
        ? ['Off', 'Email', 'Mobile push', 'Email, Mobile push']
        : ['Off', 'Email'],
    );
    expect(screen.queryByText(/project, usage, billing/i)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/loading/i)).toBeNull());
  });

  it('offers the browser push channel that web-push delivery actually sends to', () => {
    render(<NotificationsSection />);

    const runEvent = screen.getByRole('region', { name: 'Agent run updates' });
    expect(within(runEvent).getByRole('switch', { name: 'Agent run updates' })).toBeInTheDocument();
  });

  it('does not deny the email and push schedule channels, which are implemented', () => {
    render(
      <NotificationsSection surfaceStatus={{ ...SURFACE_STATUS, mobile: AVAILABLE_NOW_LABEL }} />,
    );

    expect(screen.queryByText('Browser replies only')).not.toBeInTheDocument();
    expect(screen.queryByText(/Email, task, schedule, project/)).not.toBeInTheDocument();
    const scheduleEvent = screen.getByRole('region', { name: 'Scheduled task finished' });
    expect(within(scheduleEvent).getByRole('option', { name: 'Email' })).toBeInTheDocument();
    expect(within(scheduleEvent).getByRole('option', { name: 'Mobile push' })).toBeInTheDocument();
  });

  it('does not imply unsupported account factors or trusted contacts', () => {
    renderSecurity();

    expect(screen.getByText('Current account boundary')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Sign-in codes by SMS aren['’]t available\. Security keys need Advanced Account Security\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Trusted contact not configured')).toBeInTheDocument();
    expect(
      screen.getByText(/AGI doesn['’]t monitor chats to alert someone else\./),
    ).toBeInTheDocument();
  });

  it('leads with the working controls and keeps the boundary notes last', () => {
    renderSecurity();

    const controls = screen.getByText('Account controls');
    const boundary = screen.getByText('Current account boundary');
    const trustedContact = screen.getByText('Trusted contact not configured');

    expect(controls.compareDocumentPosition(boundary)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(boundary.compareDocumentPosition(trustedContact)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('does not deny cross-device session revocation, which is implemented', () => {
    renderSecurity();

    expect(screen.queryByText(/cross-device session revocation/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Manage sessions and linked devices in Account\./i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out of all devices' })).toBeInTheDocument();
  });
});

const notificationOwner = vi.hoisted(() => ({
  incarnation: 1,
  isCurrent: () => true,
  session: { userId: 'a', sessionId: 'a', isCurrent: () => true, getToken: async () => 'token-a' },
}));
vi.mock('../hooks/use-preference-owner', async (original) => ({
  ...(await original<MockedModule2>()),
  usePreferenceOwner: () => notificationOwner,
}));
vi.mock('../services/notification-preferences-client', () => ({
  readNotificationPreferences: async () => ({ stored: await (async () => ({}))(), version: 'v1' }),
  saveNotificationPreferences: async (_authority: unknown, patch: object) => {
    await Promise.resolve();
    return { stored: patch, version: 'v2' };
  },
}));

type MockedModule0 = typeof import('@/app/settings/_lib/preferences-client');
type MockedModule1 = typeof import('@features/settings/components/Settings/TwoFactor');
type MockedModule2 = typeof import('../hooks/use-preference-owner');

function renderSecurity() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <SecuritySection />
    </QueryClientProvider>,
  );
}
