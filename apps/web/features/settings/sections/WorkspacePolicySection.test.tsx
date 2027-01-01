import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  DEFAULT_ENTERPRISE_ADMIN_POLICY,
  DEFAULT_WORKSPACE_CONTROLS,
  type AdminPolicy,
} from '@agiworkforce/types';

type SpendLimitModule =
  typeof import('@/features/workspace-console/hooks/use-workspace-spend-limit');

const { mockOverview, mockUpdate, mockTwoFactorStatus, mockSpendLimit } = vi.hoisted(() => ({
  mockSpendLimit: vi.fn(),
  mockOverview: vi.fn(),
  mockUpdate: vi.fn(),
  mockTwoFactorStatus: vi.fn(),
}));

vi.mock('../hooks/use-settings-queries', () => ({
  useWorkspacePolicy: () => mockOverview(),
  useUpdateWorkspacePolicy: () => ({ mutate: mockUpdate, isPending: false }),
}));

vi.mock('@/features/workspace-console/hooks/use-workspace-spend-limit', async (importOriginal) => ({
  ...(await importOriginal<SpendLimitModule>()),
  useWorkspaceSpendLimit: () => ({ data: mockSpendLimit() }),
}));

vi.mock('../hooks/use-mfa-readers', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  useMfaStatus: () => mockTwoFactorStatus(),
}));

import { WorkspacePolicySection } from './WorkspacePolicySection';

const ORG = '11111111-1111-4111-8111-111111111111';

function policy(overrides: Partial<AdminPolicy> = {}): AdminPolicy {
  return {
    organizationId: ORG,
    defaultPrivacyMode: 'byok',
    allowedPrivacyModes: ['local', 'byok'],
    allowManagedCompute: false,
    requireLocalToByokPreview: true,
    chatSyncSurfaces: ['web', 'desktop', 'mobile'],
    allowCliCloudSync: false,
    allowVsCodeCloudSync: false,
    allowChromeCloudSync: false,
    auditExportEnabled: true,
    retentionDays: 365,
    retentionEnforced: false,
    externalSharingEnabled: true,
    allowMemory: false,
    secretHandling: 'redact',
    requireMfa: false,
    monthlySpendCapCents: null,
    zeroDataRetentionOnly: false,
    allowProductAnalytics: true,
    ipAllowList: [],
    controls: DEFAULT_WORKSPACE_CONTROLS,
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

function overview(overrides: Record<string, unknown> = {}) {
  return {
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    data: {
      organizationId: ORG,
      configured: true,
      canManagePolicy: true,
      currentUserRole: 'admin',
      policy: policy(),
      ...overrides,
    },
  };
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <WorkspacePolicySection />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTwoFactorStatus.mockReturnValue({
    data: { enabled: false, backupCodesReady: false, enrollmentAvailable: true },
  });
});

describe('WorkspacePolicySection security controls', () => {
  it('shows the current secret handling mode and lets an admin change it', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview());
    renderSection();

    const select = screen.getByLabelText('Secret handling') as HTMLSelectElement;
    expect(select.value).toBe('redact');

    await user.selectOptions(select, 'block');
    expect(select.value).toBe('block');

    await user.click(screen.getByRole('button', { name: /save policy/i }));
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ secretHandling: 'block' }));
  });

  it('toggles the multi-factor authentication requirement', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview());
    renderSection();

    const toggle = screen.getByLabelText('Require multi-factor authentication');
    expect(toggle).not.toBeChecked();
    await waitFor(() => expect(toggle).toBeEnabled());

    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: /save policy/i }));

    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ requireMfa: true }));
  });

  it('does not describe unreadable enrollment availability as confirmed disabled setup', () => {
    mockOverview.mockReturnValue(overview());
    mockTwoFactorStatus.mockReturnValue({
      data: undefined,
      error: new Error('Unavailable'),
      isLoading: false,
    });
    renderSection();
    expect(screen.getByLabelText('Require multi-factor authentication')).toBeDisabled();
    expect(
      screen.getByText(/We couldn['’]t check authenticator setup\. Try again first\./i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/members cannot set up an authenticator app yet/i),
    ).not.toBeInTheDocument();
  });

  it('allows an existing requirement to be turned off when enrollment status is unreadable', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview({ policy: policy({ requireMfa: true }) }));
    mockTwoFactorStatus.mockReturnValue({
      data: undefined,
      error: new Error('Unavailable'),
      isLoading: false,
    });
    renderSection();
    const toggle = screen.getByLabelText('Require multi-factor authentication');
    expect(toggle).toBeEnabled();
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: /save policy/i }));
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ requireMfa: false }));
  });

  it('turns workspace memory on and saves it', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview({ policy: policy({ allowMemory: false }) }));
    renderSection();

    const toggle = screen.getByLabelText('Allow memory');
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(/Off for every member of this workspace/i)).toBeInTheDocument();

    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: /save policy/i }));

    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ allowMemory: true }));
  });

  it('reports no spend cap when the policy has none', () => {
    mockOverview.mockReturnValue(overview());
    renderSection();

    expect(screen.getByText(/no cap/i)).toBeInTheDocument();
    const input = screen.getByLabelText('Monthly spend cap in credits') as HTMLInputElement;
    expect(input.value).toBe('');
  });

  it('names the limit in Usage and which of the two stops work', () => {
    mockSpendLimit.mockReturnValue({
      canManageLimit: true,
      state: { configured: true, monthlyCapCredits: 4_000, enforcement: 'block' },
    });
    mockOverview.mockReturnValue(overview({ policy: policy({ monthlySpendCapCents: 5000 }) }));
    renderSection();

    expect(
      screen.getByText(/The limit in Usage is lower, 4,000 credits, so it stops work first\./),
    ).toBeInTheDocument();
  });

  it('converts a credit amount into ledger cents when a spend cap is set', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview({ policy: policy({ monthlySpendCapCents: null }) }));
    renderSection();

    const input = screen.getByLabelText('Monthly spend cap in credits');
    await user.type(input, '250');
    await user.click(screen.getByRole('button', { name: /save policy/i }));

    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ monthlySpendCapCents: 125 }));
  });

  it('clearing the spend cap field sets no cap', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview({ policy: policy({ monthlySpendCapCents: 5000 }) }));
    renderSection();

    const input = screen.getByLabelText('Monthly spend cap in credits');
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: /save policy/i }));

    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ monthlySpendCapCents: null }),
    );
  });

  it('says nothing is deleted until retention enforcement is on', () => {
    mockOverview.mockReturnValue(overview({ policy: policy({ retentionEnforced: false }) }));
    renderSection();

    expect(
      screen.getByText(
        /Days since a chat's last activity\. Nothing is deleted until you turn it on below\./i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Off\. Turning it on deletes chats for good\./i)).toBeInTheDocument();
    expect(screen.getByLabelText('Enforce the retention window')).not.toBeChecked();
  });

  it('describes the nightly deletion once enforcement is on', () => {
    mockOverview.mockReturnValue(overview({ policy: policy({ retentionEnforced: true }) }));
    renderSection();

    expect(
      screen.getByText(/days are deleted for good, except under legal hold\./i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Off\. Turning it on deletes chats for good\./i),
    ).not.toBeInTheDocument();
  });

  it('toggles zero data retention only', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview());
    renderSection();

    await user.click(screen.getByLabelText('Require zero data retention providers'));
    await user.click(screen.getByRole('button', { name: /save policy/i }));

    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ zeroDataRetentionOnly: true }),
    );
  });

  it('describes an empty IP allow list as no restriction', () => {
    mockOverview.mockReturnValue(overview());
    renderSection();

    expect(screen.getByText(/from any address/i)).toBeInTheDocument();
  });

  it('adds a valid CIDR block to the allow list and saves it', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview());
    renderSection();

    const input = screen.getByLabelText('Add an IP address or CIDR block');
    await user.type(input, '203.0.113.0/24{Enter}');

    expect(screen.getByText('203.0.113.0/24')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /save policy/i }));
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ ipAllowList: ['203.0.113.0/24'] }),
    );
  });

  it('rejects a malformed IP allow list entry with inline feedback', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview());
    renderSection();

    const input = screen.getByLabelText('Add an IP address or CIDR block');
    await user.type(input, 'not-an-ip{Enter}');

    expect(screen.getByRole('alert')).toHaveTextContent(/CIDR block/i);
    expect(screen.queryByRole('list', { name: 'IP allow list' })).toBeNull();
  });

  it('removes an entry from the allow list', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview({ policy: policy({ ipAllowList: ['203.0.113.0/24'] }) }));
    renderSection();

    expect(screen.getByText('203.0.113.0/24')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Remove 203.0.113.0/24 from the allow list'));

    expect(screen.queryByText('203.0.113.0/24')).toBeNull();
  });

  it('disables every security control for a member who cannot manage policy', () => {
    mockOverview.mockReturnValue(overview({ canManagePolicy: false, currentUserRole: 'member' }));
    renderSection();

    expect(screen.getByLabelText('Secret handling')).toBeDisabled();
    expect(screen.getByLabelText('Require multi-factor authentication')).toBeDisabled();
    expect(screen.getByLabelText('Monthly spend cap in credits')).toBeDisabled();
    expect(screen.getByLabelText('Require zero data retention providers')).toBeDisabled();
    expect(screen.getByLabelText('Add an IP address or CIDR block')).toBeDisabled();
  });

  it('does not say that only owners and admins may do what a custom role can include', () => {
    mockOverview.mockReturnValue(overview({ canManagePolicy: false, currentUserRole: 'member' }));
    renderSection();

    expect(
      screen.getByText('View only. Ask an owner or admin to change these.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Roles with audit access can download it as JSONL\. Exports are logged\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Only an owner or admin|Owners and admins can/)).toBeNull();
  });
});

type ImportedModule0 = typeof import('../hooks/use-mfa-readers');

describe('WorkspacePolicySection with no saved policy', () => {
  function unconfigured() {
    return overview({
      configured: false,
      policy: {
        ...DEFAULT_ENTERPRISE_ADMIN_POLICY,
        organizationId: ORG,
        updatedAt: new Date(0).toISOString(),
      },
    });
  }

  it('opens with every switch on, matching what is already in force', () => {
    mockOverview.mockReturnValue(unconfigured());
    renderSection();

    expect(screen.getByText(/No policy yet, so nothing is restricted/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Allow Cloud compute')).toBeChecked();
    expect(screen.getByLabelText('Allow memory')).toBeChecked();
    expect(screen.getByText('Each member turns memory on in their own settings.')).toBeVisible();
    expect(screen.queryByText(/personal settings/i)).toBeNull();
    expect(screen.getByRole('checkbox', { name: /^Cloud/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /^Your own keys/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /^Local/ })).toBeChecked();
    for (const surface of ['Web', 'Desktop', 'Mobile', 'CLI', 'VS Code', 'Chrome extension']) {
      expect(screen.getByRole('checkbox', { name: surface })).toBeChecked();
    }
    expect((screen.getByLabelText('Default privacy mode') as HTMLSelectElement).value).toBe(
      'managed',
    );
  });

  it('applies exactly the defaults when nothing is changed, switching nothing off', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(unconfigured());
    renderSection();

    await user.click(screen.getByRole('button', { name: /apply policy/i }));

    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultPrivacyMode: 'managed',
        allowedPrivacyModes: ['local', 'byok', 'managed'],
        allowManagedCompute: true,
        chatSyncSurfaces: ['web', 'desktop', 'mobile'],
        allowCliCloudSync: true,
        allowVsCodeCloudSync: true,
        allowChromeCloudSync: true,
        allowMemory: true,
        externalSharingEnabled: true,
        auditExportEnabled: true,
        retentionEnforced: false,
        requireMfa: false,
        zeroDataRetentionOnly: false,
        monthlySpendCapCents: null,
      }),
    );
  });

  it('changes only the switch the owner turned off', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(unconfigured());
    renderSection();

    await user.click(screen.getByLabelText('Allow memory'));
    await user.click(screen.getByRole('button', { name: /apply policy/i }));

    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        allowMemory: false,
        allowManagedCompute: true,
        allowCliCloudSync: true,
        allowVsCodeCloudSync: true,
        allowChromeCloudSync: true,
      }),
    );
  });
});

describe('WorkspacePolicySection retention and drafts', () => {
  it('asks before saving a rule that starts deleting chats', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview());
    renderSection();

    await user.click(screen.getByRole('switch', { name: 'Enforce the retention window' }));
    await user.click(screen.getByRole('button', { name: /save policy/i }));

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(screen.getByText('Permanently delete chats idle for 365 days?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save and enforce' }));
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ retentionEnforced: true }));
  });

  it('keeps an unsaved change when the stored policy is read again', async () => {
    const user = userEvent.setup();
    mockOverview.mockReturnValue(overview());
    const view = renderSection();
    await user.selectOptions(screen.getByLabelText('Secret handling'), 'block');

    mockOverview.mockReturnValue(
      overview({ policy: policy({ updatedAt: '2026-08-02T00:00:00.000Z', allowMemory: true }) }),
    );
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <WorkspacePolicySection />
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText('Secret handling')).toHaveValue('block');
    expect(screen.getByRole('switch', { name: 'Allow memory' })).toBeChecked();
  });
});
