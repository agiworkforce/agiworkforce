import type { ComponentProps } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { billingPlanCapabilityUpgradeMessage } from '@agiworkforce/types';
import { HOST_SETTINGS_PANE_ID } from '@agiworkforce/local-runtime-contract';
import { CapabilityProvider } from '@agiworkforce/unified-chat';
import { WebSettingsModal } from './WebSettingsModal';
import { useCloudSettingsSyncStatusStore } from '@/features/settings/lib/cloud-settings-sync-status';
import i18n from '@/app/i18n/index';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { invalidateSkillsCatalog } from '@features/skills/services/skills-catalog';

type TypesModule = typeof import('@agiworkforce/types');

const connectorRelease = vi.hoisted(() => ({ released: true }));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
  connectorReleased: () => connectorRelease.released,
  hasReleasedConnectors: () => connectorRelease.released,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/chat',
}));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));

const getTokenMock = vi.fn(async () => 'session-token');
vi.mock('@clerk/nextjs', async (original) => ({
  ...(await original()),
  useAuth: () => ({ getToken: getTokenMock }),
}));

vi.mock('../sections/GeneralSection', () => ({ GeneralSection: () => null }));
vi.mock('../sections/AppearanceSection', () => ({ AppearanceSection: () => null }));
const emailAdmission = vi.hoisted(() => vi.fn());
const cancellationAdmission = vi.hoisted(() => vi.fn());
vi.mock('../sections/AccountSection', () => ({
  AccountSection: ({
    emailEditorActive,
    deletionActionsActive,
  }: {
    emailEditorActive?: boolean;
    deletionActionsActive?: boolean;
  }) => {
    emailAdmission(emailEditorActive);
    cancellationAdmission(deletionActionsActive);
    return (
      <>
        <div data-testid="email-editor-admission">{String(emailEditorActive)}</div>
        <div data-testid="cancellation-admission">{String(deletionActionsActive)}</div>
      </>
    );
  },
  readApiError: (_data: unknown, fallback: string) => fallback,
}));
const membershipAdmission = vi.hoisted(() => vi.fn());
vi.mock('../sections/TeamSection', () => ({
  TeamSection: ({ active }: { active?: boolean }) => {
    membershipAdmission(active);
    return (
      <div>
        Team settings content<span data-testid="membership-editor-admission">{String(active)}</span>
      </div>
    );
  },
}));
vi.mock('../sections/WorkspaceConsolePointer', () => ({ WorkspaceConsolePointer: () => null }));
const passwordAdmission = vi.hoisted(() => vi.fn());
const signInAdmission = vi.hoisted(() => vi.fn());
const twoFactorAdmission = vi.hoisted(() => vi.fn());
const retainedSettings = vi.hoisted(() => ({ enabled: false, retainSecurity: false }));
vi.mock('@agiworkforce/ui', async (original) => {
  const actual = await original<ImportedModule0>();
  return {
    ...actual,
    SettingsModal: (props: ComponentProps<typeof actual.SettingsModal>) =>
      retainedSettings.enabled ? (
        <>
          {props.sectionContent[retainedSettings.retainSecurity ? 'account' : props.activeSection]}
        </>
      ) : (
        <actual.SettingsModal {...props} />
      ),
  };
});

vi.mock('../sections/SecuritySection', async (original) => ({
  ...(await original<ImportedModule1>()),
  SecuritySection: ({
    passwordEditorActive,
    signInMethodsActive,
    twoFactorActive,
    deviceSignInActive,
  }: {
    passwordEditorActive?: boolean;
    signInMethodsActive?: boolean;
    twoFactorActive?: boolean;
    deviceSignInActive?: boolean;
  }) => {
    passwordAdmission(passwordEditorActive);
    signInAdmission(signInMethodsActive);
    twoFactorAdmission(twoFactorActive);
    return (
      <>
        <div data-testid="password-editor-admission">{String(passwordEditorActive)}</div>
        <div data-testid="sign-in-methods-admission">{String(signInMethodsActive)}</div>
        <div data-testid="two-factor-admission">{String(twoFactorActive)}</div>
        <div data-testid="device-sign-in-admission">{String(deviceSignInActive)}</div>
      </>
    );
  },
}));
vi.mock('../sections/SafetySection', () => ({ SafetySection: () => null }));
vi.mock('../sections/PrivacySection', () => ({ PrivacySection: () => null }));
vi.mock('../sections/ArchivedChatsSection', () => ({ ArchivedChatsSection: () => null }));
vi.mock('../sections/DeletedChatsSection', () => ({ DeletedChatsSection: () => null }));
vi.mock('../sections/SharedLinksSection', () => ({ SharedLinksSection: () => null }));
vi.mock('../sections/BillingSection', () => ({ BillingSection: () => null }));
vi.mock('../sections/UsageSection', () => ({ UsageSection: () => null }));
// The pairing with Chrome is a part of it, and shows itself in the desktop app only.
vi.mock('../sections/CapabilitiesSection', async () => {
  const { BrowserPairingSection } =
    await import('@/features/desktop-host/components/BrowserPairingSection');
  return { CapabilitiesSection: BrowserPairingSection };
});
vi.mock('../sections/PersonalizationSection', () => ({
  PersonalizationSection: () => <div>Personalization settings content</div>,
}));
vi.mock('../sections/NotificationsSection', () => ({ NotificationsSection: () => null }));
const unsavedEdits = vi.hoisted(() => ({ dirty: false }));
vi.mock('../sections/TimeFocusSection', async () => {
  const ui = await import('@agiworkforce/ui');
  const { SettingsSectionLink } = await import('./SettingsSectionLink');
  return {
    TimeFocusSection: () => {
      const { dialog } = ui.useUnsavedChangesGuard({ dirty: unsavedEdits.dirty });
      return (
        <div>
          {dialog}
          Time and focus settings content
          <SettingsSectionLink section="reflect">Set breaks</SettingsSectionLink>
          <SettingsSectionLink section="billing">Go to billing</SettingsSectionLink>
        </div>
      );
    },
  };
});
vi.mock('../sections/ReflectSection', () => ({
  ReflectSection: () => <div>Reflect settings content</div>,
}));

function settingsPane(): HTMLElement {
  const pane = document.getElementById(HOST_SETTINGS_PANE_ID);
  if (!pane) throw new Error('The settings pane is not rendered.');
  return pane;
}

/** The list shows the first of a long Not active section; the filter reaches the rest. */
async function filterPlugins(text: string) {
  const input = await within(settingsPane()).findByRole('searchbox', {
    name: 'Filter your plugins',
  });
  fireEvent.change(input, { target: { value: text } });
}

/** The Add menu may offer plugin and skill entries, but never a custom connector. */
function expectNoCustomConnectorEntry() {
  const add = screen.queryByRole('button', { name: /^Add$/ });
  if (!add) return;
  fireEvent.click(add);
  expect(screen.queryByRole('menuitem', { name: 'Add custom connector' })).toBeNull();
  fireEvent.keyDown(document, { key: 'Escape' });
}

/** A connection that works sits in the Active section of the Plugins list. */
async function findConnectedGlyph(name: string) {
  const row = (await screen.findByRole('button', { name })).closest(
    '[data-testid="plugins-row"]',
  ) as HTMLElement;
  const region = row.closest('section') as HTMLElement;
  expect(region.getAttribute('aria-labelledby')).toBe('plugins-group-active');
  return row;
}

function stubFetch({
  connectors = [] as Array<{
    connectorId: string;
    connectedAt?: string;
    needsReauthorization?: boolean;
  }>,
  installations = [] as Array<{ installation_id: number; created_at?: string }>,
  skills = [] as Array<{
    name: string;
    description: string;
    source: string;
    lifecycle?: 'included' | 'draft';
    downloadable?: boolean;
    editable?: boolean;
  }>,
  canAuthorSkills = false,
  installedSkillNames = [] as string[],
  skillCatalogFailAttempts = [] as number[],
  plugins = [
    {
      id: 'github-automation',
      name: 'GitHub Automation',
      description: 'Pull request and issue workflows.',
      category: 'Developer',
      status: 'preview' as const,
      webInstallable: false,
      publisher: { name: 'AGI' },
      declaredSkills: ['Code Review'],
      permissions: [] as string[],
      distribution: null,
      updatedAt: '2026-08-01T00:00:00.000Z',
    },
  ],
  pluginCatalogFailAttempts = [] as number[],
  available = [] as string[],
  connectorFailuresBeforeSuccess = 0,
  connectorFailureStatus = 503,
  installationsFailuresBeforeSuccess = 0,
  installationsFailureStatus = 500,
  installationsFailureMode = 'status' as 'status' | 'invalid-schema' | 'json-throw',
} = {}) {
  let connectorRequests = 0;
  let skillCatalogAttempt = 0;
  let pluginCatalogAttempt = 0;
  let installationsRequests = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url === '/api/skills/installs') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ installed: installedSkillNames }),
      } as Response;
    }
    if (url === '/api/skills?catalog=all') {
      skillCatalogAttempt += 1;
      const shouldFail = skillCatalogFailAttempts.includes(skillCatalogAttempt);
      return {
        ok: !shouldFail,
        status: shouldFail ? 503 : 200,
        json: async () => ({
          skills: skills.map((skill) => ({
            ...skill,
            lifecycle: skill.lifecycle ?? 'included',
            downloadable: skill.downloadable ?? false,
          })),
          canAuthorSkills,
        }),
      } as Response;
    }
    if (url.includes('/api/skills')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          skills: skills.map((skill) => ({
            ...skill,
            lifecycle: skill.lifecycle ?? 'included',
            downloadable: skill.downloadable ?? false,
          })),
          canAuthorSkills,
        }),
      } as Response;
    }
    if (url.includes('/api/plugins/marketplaces/entries')) {
      return { ok: true, status: 200, json: async () => ({ entries: [] }) } as Response;
    }
    if (url.includes('/api/plugins/marketplace-installations')) {
      return { ok: true, status: 200, json: async () => ({ installations: [] }) } as Response;
    }
    if (url.includes('/api/plugins/marketplaces')) {
      return { ok: true, status: 200, json: async () => ({ sources: [] }) } as Response;
    }
    if (url.includes('/api/plugins/installations')) {
      return { ok: true, json: async () => ({ installations: [] }) } as Response;
    }
    if (url.includes('/api/plugins/organization')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ organizationId: null, organizationName: null, plugins: [] }),
      } as Response;
    }
    if (url.includes('/api/plugins/community')) {
      return { ok: true, status: 200, json: async () => ({ plugins: [] }) } as Response;
    }
    if (url.includes('/api/plugins/submissions')) {
      return { ok: true, status: 200, json: async () => ({ submissions: [] }) } as Response;
    }
    if (url.includes('/api/plugins/updates')) {
      return { ok: true, status: 200, json: async () => ({ updates: [] }) } as Response;
    }
    if (url.includes('/api/plugins')) {
      if (url.includes('source=marketplace')) {
        pluginCatalogAttempt += 1;
        if (pluginCatalogFailAttempts.includes(pluginCatalogAttempt)) {
          return { ok: false, status: 503, json: async () => ({}) } as Response;
        }
      }
      const entries = url.includes('source=partner') ? plugins : [];
      return {
        ok: true,
        status: 200,
        json: async () => ({ entries, total: entries.length }),
      } as Response;
    }
    if (url.includes('/api/github/installations')) {
      const shouldFail = installationsRequests < installationsFailuresBeforeSuccess;
      installationsRequests += 1;
      if (shouldFail) {
        if (installationsFailureMode === 'invalid-schema') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ installations: 'nope' }),
          } as Response;
        }
        if (installationsFailureMode === 'json-throw') {
          return {
            ok: true,
            status: 200,
            json: async () => {
              throw new SyntaxError('Unexpected end of JSON input');
            },
          } as unknown as Response;
        }
        return {
          ok: false,
          status: installationsFailureStatus,
          json: async () => ({ error: 'Failed to fetch installations' }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({ installations }) } as Response;
    }
    if (url.includes('/api/connectors/custom')) {
      return { ok: true, json: async () => ({ connectors: [] }) } as Response;
    }
    if (url === '/api/connectors') {
      const shouldFail = connectorRequests < connectorFailuresBeforeSuccess;
      connectorRequests += 1;
      return {
        ok: !shouldFail,
        status: shouldFail ? connectorFailureStatus : 200,
        json: async () => ({ connectors, available }),
      } as Response;
    }
    if (url.includes('/api/connectors')) {
      return { ok: true, json: async () => ({ connectors, available }) } as Response;
    }
    return { ok: false, status: 404, json: async () => ({}) } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// The directory adapter snapshots the parent's connector state (canConnect,
// connected ids, connectorsError/Notice) the moment its section first mounts.
// Mounting straight on "connectors" races WebSettingsModal's own
// /api/connectors + /api/github/installations + /api/connectors/custom
// fetch against the directory panel's own fetch, and the loser's snapshot is
// never retaken. Settling here first, then navigating, avoids that race.
async function settleParentConnectorState() {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

function openConnectorsSection() {
  const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Plugins' }));
  fireEvent.click(within(settingsPane()).getByRole('button', { name: 'Connectors' }));
}

describe('WebSettingsModal connectors adapter (honest web semantics)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/chat');
    vi.unstubAllGlobals();
    // The skills catalogue is deduped in module state, so without this a later
    // test reads the previous test's cached result instead of its own mock.
    invalidateSkillsCatalog();
  });

  it('marks connectors Connected only from real user_connectors rows', async () => {
    stubFetch({ connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Notion' }));
    expect(await screen.findByText('Connected')).toBeTruthy();
  });

  // The Plugins nav row carries a red count badge for connectors needing
  // reauthorization (title/aria-label explain the count), and the list names
  // which connector it is about under Needs attention.
  it('names the connector a reconnect badge is about, under Needs attention', async () => {
    stubFetch({
      connectors: [
        { connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z', needsReauthorization: true },
      ],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    const pluginsNavButton = within(nav)
      .getByTitle('1 connector needs to be reconnected')
      .closest('button')!;
    expect(pluginsNavButton).toHaveTextContent('Plugins');

    fireEvent.click(pluginsNavButton);

    const attention = await screen.findByRole('region', { name: 'Needs attention' });
    expect(await within(attention).findByRole('button', { name: 'Notion' })).toBeTruthy();
    expect(within(attention).getByText('Sign-in expired')).toBeTruthy();
    expect(within(attention).getByRole('button', { name: 'Reconnect Notion' })).toBeTruthy();
  });

  it('leaves a healthy connector without a reconnect message', async () => {
    stubFetch({ connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    expect(await screen.findByRole('button', { name: 'Notion' })).toBeTruthy();
    expect(screen.queryByText('Sign-in expired')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Needs attention' })).toBeNull();
  });

  it('keeps a no-endpoint, unconfigured connector out of the table instead of ever labeling it "Coming soon"', async () => {
    stubFetch({ connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    expect(await findConnectedGlyph('Notion')).toBeTruthy();
    await filterPlugins('Slack');
    expect(await within(settingsPane()).findByRole('button', { name: 'Slack' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Slack' })).toBeNull();
    expect(screen.queryByText('Coming soon')).toBeNull();
  }, 15_000);

  it('keeps valid connector rows when one response field is malformed', async () => {
    stubFetch({
      connectors: [
        { connectorId: 'notion', connectedAt: null } as unknown as {
          connectorId: string;
          connectedAt?: string;
        },
      ],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    expect(await findConnectedGlyph('Notion')).toBeTruthy();
    expect(
      await screen.findByText(
        'Some connector data could not be read. Valid connectors remain available; retry to refresh.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Connectors returned data this page could not read.')).toBeNull();
  });

  it('marks GitHub Connected from real GitHub App installations (not user_connectors)', async () => {
    stubFetch({ installations: [{ installation_id: 42, created_at: '2026-06-01T00:00:00Z' }] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    fireEvent.click(await screen.findByRole('button', { name: 'GitHub' }));
    expect(await screen.findByText('Connected')).toBeTruthy();
  });

  it('renders no Connect buttons when the server reports nothing connectable, and hides local-only connectors', async () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    fireEvent.click(await screen.findByRole('button', { name: /^Add$/ }));
    expect(await screen.findByRole('menuitem', { name: 'Add custom connector' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByRole('searchbox', { name: 'Filter your plugins' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(
      (await screen.findAllByText('Needs setup', {}, { timeout: 5_000 })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryAllByRole('button', { name: /^Connect / })).toHaveLength(0);
    expect(screen.queryByText('Coming soon')).toBeNull();
    expect(screen.queryByText('Local Filesystem')).toBeNull();
    expect(screen.queryByText('Terminal / Shell')).toBeNull();
  }, 15_000);

  it('renders a Connect button for GitHub when the server reports it available', async () => {
    stubFetch({ available: ['github'] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    expect(await screen.findByRole('button', { name: 'Connect GitHub' })).toBeTruthy();
  });

  it(
    'shows a secure-storage configuration failure on the connector row',
    { timeout: 20000 },
    async () => {
      const fetchMock = stubFetch({ available: ['notion'] });
      const readResponse = fetchMock.getMockImplementation()!;
      const message =
        'Connector authorization is unavailable because secure token storage is not configured. Contact your administrator.';
      fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (input === '/api/connectors' && init?.method === 'POST') {
          return Response.json({ error: message, connectorId: 'notion' }, { status: 503 });
        }
        return readResponse(input);
      });
      render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
      await settleParentConnectorState();
      openConnectorsSection();

      const connectButton = await screen.findByRole('button', { name: 'Connect Notion' });
      await act(async () => {
        fireEvent.click(connectButton);
      });

      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Connect Notion' })).toBeEnabled();
      expect(screen.queryByRole('img', { name: 'Connected' })).toBeNull();
    },
  );

  it('names the real cause instead of blaming the connection for a server fault', async () => {
    // A 5xx is the server failing, not the user's network. Telling them to
    // "check your connection" sends them to fix something that is not broken.
    stubFetch({ connectorFailuresBeforeSuccess: 1, connectorFailureStatus: 500 });
    const { unmount } = render(
      <WebSettingsModal open onClose={vi.fn()} initialSection="general" />,
    );
    await settleParentConnectorState();
    openConnectorsSection();
    expect(await screen.findByText(/the server returned an error/)).toBeTruthy();
    expect(screen.queryByText(/Check your connection/)).toBeNull();
    unmount();

    // A 4xx that is not an auth failure is a rejected request, not a server fault.
    stubFetch({ connectorFailuresBeforeSuccess: 1, connectorFailureStatus: 400 });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();
    expect(await screen.findByText(/the server rejected the request/)).toBeTruthy();
    expect(screen.queryByText(/the server returned an error/)).toBeNull();
  });

  it('shows a connector loading failure and retries instead of pretending the directory is empty', async () => {
    stubFetch({ connectorFailuresBeforeSuccess: 1 });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    const failure = await within(settingsPane()).findByText(
      'Connectors could not be loaded because the service is temporarily unavailable. Try again in a moment.',
    );
    expect(failure).toBeTruthy();

    fireEvent.click(within(failure.parentElement!).getByRole('button', { name: 'Try again' }));

    await filterPlugins('Notion');
    expect(await within(settingsPane()).findByRole('button', { name: 'Notion' })).toBeTruthy();
    expect(
      screen.queryByText(
        'Connectors could not be loaded because the service is temporarily unavailable. Try again in a moment.',
      ),
    ).toBeNull();
  });

  it('renders the full connector list plus a scoped GitHub notice when only installations 500s', async () => {
    stubFetch({
      connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }],
      available: ['notion', 'github'],
      installationsFailuresBeforeSuccess: Infinity,
      installationsFailureStatus: 500,
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    expect(await findConnectedGlyph('Notion')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Connect GitHub' })).toBeTruthy();

    expect(
      await screen.findByText(
        'GitHub app installations could not be loaded. GitHub may show as not connected here until this is retried.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        'Connectors could not be loaded because the server returned an error. This is not a problem with your connection, retry, or contact support if it persists.',
      ),
    ).toBeNull();
  });

  it.each([
    ['an invalid installations schema', 'invalid-schema'],
    ['an installations JSON parse failure', 'json-throw'],
  ] as const)('degrades to the scoped notice on %s', async (_label, mode) => {
    stubFetch({
      connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }],
      available: ['notion', 'github'],
      installationsFailuresBeforeSuccess: Infinity,
      installationsFailureMode: mode,
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    expect(await findConnectedGlyph('Notion')).toBeTruthy();
    expect(
      await screen.findByText(
        'GitHub app installations could not be loaded. GitHub may show as not connected here until this is retried.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        'Connectors could not be loaded because the server returned an error. This is not a problem with your connection, retry, or contact support if it persists.',
      ),
    ).toBeNull();
  });

  it('does not misreport a signed-out session when only installations 401s', async () => {
    stubFetch({
      available: ['notion', 'github'],
      installationsFailuresBeforeSuccess: Infinity,
      installationsFailureStatus: 401,
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    expect(await screen.findByRole('button', { name: 'Connect Notion' })).toBeTruthy();
    expect(
      await screen.findByText(
        'GitHub app installations could not be loaded. GitHub may show as not connected here until this is retried.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        'Your session expired. Reload the page to sign back in, then reopen Connectors.',
      ),
    ).toBeNull();
  });

  it('still shows the global error when the core /api/connectors call itself fails, even if installations succeeds', async () => {
    stubFetch({ connectorFailuresBeforeSuccess: 1, connectorFailureStatus: 500 });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    expect(
      await screen.findByText(
        'Connectors could not be loaded because the server returned an error. This is not a problem with your connection, retry, or contact support if it persists.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(
      screen.queryByText('GitHub app installations could not be loaded.', { exact: false }),
    ).toBeNull();
  });

  it('persists custom connectors and their optional bearer token through the real custom MCP endpoint', async () => {
    const fetchMock = stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    fireEvent.click(await screen.findByRole('button', { name: /^Add$/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add custom connector' }));
    fireEvent.change(screen.getByPlaceholderText('My connector'), {
      target: { value: 'My MCP' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://example.com/mcp'), {
      target: { value: 'https://mcp.example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Token is encrypted before storage'), {
      target: { value: 'secret-token' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/connectors/custom',
        expect.objectContaining({
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': 'csrf-token',
            Authorization: 'Bearer session-token',
          },
          body: JSON.stringify({
            name: 'My MCP',
            url: 'https://mcp.example.com',
            authToken: 'secret-token',
          }),
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByPlaceholderText('My connector')).toBeNull());
  });

  it('reaches per-tool connector permissions from the settings connector detail', async () => {
    stubFetch({
      connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }],
      available: ['notion'],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Notion' }));

    // The label is a span inside the button, and the button only renders once
    // the connector detail has loaded. Querying the button waits for the
    // control itself rather than for text that appears a tick earlier.
    const trigger = await screen.findByRole('button', { name: /Tool permissions/ });
    expect(trigger).toBeTruthy();
  });

  it('expands the real tri-state tool permissions inline and persists a change to the API', async () => {
    const fetchMock = stubFetch({
      installations: [{ installation_id: 42, created_at: '2026-06-01T00:00:00Z' }],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    const patient = { timeout: 5_000 };
    fireEvent.click(await screen.findByRole('button', { name: 'GitHub' }, patient));
    const settingsDialog = screen.getByRole('dialog');
    fireEvent.click(await screen.findByRole('button', { name: /Tool permissions/ }, patient));

    expect(screen.getAllByRole('dialog')).toEqual([settingsDialog]);
    const dialog = within(settingsDialog).getByRole('region', { name: 'Tool permissions' });
    await within(dialog).findByText('get_pull_request_diff', undefined, patient);
    expect(within(dialog).getByText('get_pull_request_diff')).toBeTruthy();
    expect(within(dialog).getByText('post_issue_comment')).toBeTruthy();
    expect(within(dialog).getByText('post_pull_request_review')).toBeTruthy();

    const diffGroup = within(dialog).getByRole('group', {
      name: 'Permission for get_pull_request_diff',
    });
    fireEvent.click(within(diffGroup).getByRole('button', { name: 'Allow' }));

    await waitFor(() => {
      const request = (fetchMock.mock.calls as unknown[][])
        .filter(([input]) => String(input) === '/api/connectors/permissions')
        .map(([, init]) => init as RequestInit | undefined)
        .find((init) => init?.method === 'PUT');
      expect(request).toBeDefined();
      expect(JSON.parse(String(request?.body))).toEqual(
        expect.objectContaining({
          connectorId: 'github',
          toolName: 'get_pull_request_diff',
          level: 'allow',
        }),
      );
    });
    // Renders the whole modal and the inline panel, with 5s waits: 5s overall is too tight under load.
  }, 20_000);

  it('names an expired session instead of blaming the network when connectors 401', async () => {
    stubFetch({ connectorFailuresBeforeSuccess: 1, connectorFailureStatus: 401 });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    expect(
      await screen.findByText(
        'Your session expired. Reload the page to sign back in, then reopen Connectors.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        'Connectors could not be loaded because the server returned an error. This is not a problem with your connection, retry, or contact support if it persists.',
      ),
    ).toBeNull();
  });

  it('sends the Clerk bearer token with the connector directory requests', async () => {
    const fetchMock = stubFetch({});
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    await filterPlugins('Notion');
    await screen.findByRole('button', { name: 'Notion' });
    for (const path of ['/api/connectors', '/api/github/installations', '/api/connectors/custom']) {
      expect(fetchMock).toHaveBeenCalledWith(
        path,
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer session-token' }),
        }),
      );
    }
  });

  it('shows a skills loading failure and retries instead of presenting an empty environment', async () => {
    stubFetch({
      skillCatalogFailAttempts: [2],
      skills: [
        {
          name: 'fixture-reviewed-skill',
          description: 'A reviewed fixture skill.',
          source: 'bundled',
        },
      ],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="skills" />);
    expect(await screen.findByRole('button', { name: 'Fixture reviewed skill' })).toBeTruthy();

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));
    fireEvent.click(within(nav).getByRole('button', { name: 'Plugins' }));

    expect(await screen.findByText('Skills are unavailable right now.')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);

    expect(await screen.findByRole('button', { name: 'Fixture reviewed skill' })).toBeTruthy();
    expect(screen.queryByText('Skills are unavailable right now.')).toBeNull();
  });

  it('hides New skill and row actions when the server has not enabled skill authoring', async () => {
    stubFetch({
      canAuthorSkills: false,
      skills: [
        {
          name: 'fixture-reviewed-skill',
          description: 'A reviewed fixture skill.',
          source: 'bundled',
        },
        {
          name: 'fixture-authored-skill',
          description: 'An authored fixture skill.',
          source: 'personal',
        },
      ],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="skills" />);

    const row = (await screen.findByRole('button', { name: 'Fixture authored skill' })).closest(
      '[data-testid="plugins-row"]',
    ) as HTMLElement;
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.queryByRole('menuitem', { name: /^Create a skill/ })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Upload a skill' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(
      within(row).getByRole('button', { name: 'More actions for Fixture authored skill' }),
    );
    expect(screen.getByRole('menuitem', { name: 'Open details' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Edit skill' })).toBeNull();
  });

  it('shows New skill when the server enables skill authoring', async () => {
    stubFetch({
      canAuthorSkills: true,
      skills: [
        {
          name: 'fixture-reviewed-skill',
          description: 'A reviewed fixture skill.',
          source: 'bundled',
        },
        {
          name: 'fixture-authored-skill',
          description: 'An authored fixture skill.',
          source: 'personal',
          editable: true,
        },
      ],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="skills" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Add$/ }));
    expect(await screen.findByRole('menuitem', { name: 'Create a skill' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Create a skill with AGI' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Upload a skill' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });

    const row = (await screen.findByRole('button', { name: 'Fixture authored skill' })).closest(
      '[data-testid="plugins-row"]',
    ) as HTMLElement;
    fireEvent.click(
      within(row).getByRole('button', { name: 'More actions for Fixture authored skill' }),
    );
    expect(screen.getByRole('menuitem', { name: 'Edit skill' })).toBeTruthy();
  });

  it('shows a plugin loading failure and retries instead of presenting a fake directory', async () => {
    stubFetch({ pluginCatalogFailAttempts: [2] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="plugins" />);
    await filterPlugins('GitHub Automation');
    await screen.findByText('GitHub Automation');

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));
    fireEvent.click(within(nav).getByRole('button', { name: 'Plugins' }));

    expect(await screen.findByText('The plugin catalog is unavailable right now.')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);

    await filterPlugins('GitHub Automation');
    expect(await screen.findByText('GitHub Automation')).toBeTruthy();
    expect(screen.queryByText('The plugin catalog is unavailable right now.')).toBeNull();
  });

  it('renders the account-backed Time and focus section from the shared settings nav', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="time-focus" />);

    expect(screen.getByText('Time and focus settings content')).toBeTruthy();
  });

  it('renders the account-backed Reflect section from the shared settings nav', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="reflect" />);

    expect(screen.getByText('Reflect settings content')).toBeTruthy();
  });

  it('renders the Team administration section from the shared settings nav', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="team" />);

    expect(screen.getByText('Team settings content')).toBeTruthy();
  });

  it('names the workspace section Workspace, the one term the workspace menu also uses', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="team" />);

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'Workspace' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('button', { name: 'Team' })).toBeNull();
  });

  it('lists Personalization as a top-level nav entry and gives Memory no row of its own', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'Personalization' })).toBeTruthy();
    expect(within(nav).queryByRole('button', { name: 'Memory' })).toBeNull();
    expect(within(nav).getByRole('button', { name: 'Capabilities' })).toBeTruthy();
  });

  it('opens Personalization, marked current, when asked for the memory section', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="memory" />);

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'Personalization' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('Personalization settings content')).toBeTruthy();
  });
});

describe('WebSettingsModal connectors while connectors are coming soon', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    invalidateSkillsCatalog();
    connectorRelease.released = false;
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it('locks the directory with a coming-soon notice and leaves nothing to connect', async () => {
    stubFetch({ available: ['github'] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    const notice = await screen.findByTestId('directory-locked-notice');
    expect(within(notice).getByText('Coming soon')).toBeTruthy();
    expect(
      within(notice).getByText('Some apps connect today. More connectors are coming soon.'),
    ).toBeTruthy();
    await filterPlugins('GitHub');
    const github = (await screen.findByRole('button', { name: 'GitHub' })).closest(
      '[data-testid="plugins-row"]',
    ) as HTMLElement;
    expect(within(github).getByText('Coming soon')).toBeTruthy();
    expect(within(github).queryByRole('button', { name: /^Connect/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Connect GitHub' })).toBeNull();
    expect(screen.queryByText('Connectors are unavailable right now')).toBeNull();

    expectNoCustomConnectorEntry();
  }, 15_000);
});

describe('WebSettingsModal connectors on a plan that does not include them', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    invalidateSkillsCatalog();
  });

  function renderOnPlanWithoutConnectors() {
    return render(
      <CapabilityProvider
        platform="web"
        document={{
          granted: [],
          deniedBy: { canUseConnectors: ['tier'] },
          sources: {
            model: 'models',
            tier: 'tier:free',
            surface: 'surface:web',
            settings: 'settings',
          },
        }}
      >
        <WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />
      </CapabilityProvider>,
    );
  }

  it('keeps a connection listed and disconnectable, with the plan line and Upgrade', async () => {
    const fetchMock = stubFetch({
      connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }],
    });
    renderOnPlanWithoutConnectors();

    expect(await findConnectedGlyph('Notion')).toBeTruthy();
    const pane = settingsPane();
    expect(within(pane).getByTestId('directory-locked-notice')).toHaveTextContent(
      billingPlanCapabilityUpgradeMessage('connectors'),
    );
    expect(within(pane).getByRole('button', { name: 'Upgrade' })).toBeTruthy();
    expectNoCustomConnectorEntry();
    expect(within(pane).queryByText('Needs setup')).toBeNull();

    fireEvent.click(within(pane).getByRole('button', { name: 'Notion' }));
    fireEvent.click(await within(pane).findByRole('button', { name: 'Disconnect' }));
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/connectors?connectorId=notion',
      expect.objectContaining({ method: 'DELETE' }),
    );
    const confirm = await screen.findByRole('alertdialog', { name: 'Disconnect Notion?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/connectors?connectorId=notion',
        expect.objectContaining({ method: 'DELETE' }),
      ),
    );
  }, 15_000);

  it('shows the plan reason with Upgrade instead of connectors that read as unconfigured', async () => {
    stubFetch({ available: ['notion'] });
    renderOnPlanWithoutConnectors();

    expect(
      await within(settingsPane()).findByText(billingPlanCapabilityUpgradeMessage('connectors')),
    ).toBeTruthy();
    expect(within(settingsPane()).getByRole('button', { name: 'Upgrade' })).toBeTruthy();
    expect(screen.queryByText('Needs setup')).toBeNull();
    expect(screen.queryByText(/needs credentials this deployment/)).toBeNull();
    expectNoCustomConnectorEntry();
  }, 15_000);
});

it('withdraws password editor admission when Settings closes and restores it on reopening', async () => {
  stubFetch({});
  passwordAdmission.mockClear();
  retainedSettings.enabled = true;
  const props = { onClose: vi.fn(), initialSection: 'security' as const };
  const mounted = render(<WebSettingsModal {...props} open />);
  await waitFor(() => expect(passwordAdmission).toHaveBeenLastCalledWith(true));
  mounted.rerender(<WebSettingsModal {...props} open={false} />);
  expect(passwordAdmission).toHaveBeenLastCalledWith(false);
  expect(screen.getByTestId('password-editor-admission')).toHaveTextContent('false');
  mounted.rerender(<WebSettingsModal {...props} open />);
  await waitFor(() => expect(passwordAdmission).toHaveBeenLastCalledWith(true));
  retainedSettings.enabled = false;
});

afterEach(() => {
  retainedSettings.enabled = false;
  retainedSettings.retainSecurity = false;
});

it('withdraws sign-in method admission before retained Settings content unmounts', async () => {
  stubFetch({});
  signInAdmission.mockClear();
  retainedSettings.enabled = true;
  const props = { onClose: vi.fn(), initialSection: 'security' as const };
  const mounted = render(<WebSettingsModal {...props} open />);
  await waitFor(() => expect(signInAdmission).toHaveBeenLastCalledWith(true));
  mounted.rerender(<WebSettingsModal {...props} open={false} />);
  expect(signInAdmission).toHaveBeenLastCalledWith(false);
  expect(screen.getByTestId('sign-in-methods-admission')).toHaveTextContent('false');
  mounted.rerender(<WebSettingsModal {...props} open />);
  await waitFor(() => expect(signInAdmission).toHaveBeenLastCalledWith(true));
});

it('withdraws workspace membership admission on Settings close before retained Team content unmounts', async () => {
  stubFetch();
  membershipAdmission.mockClear();
  retainedSettings.enabled = true;
  const props = { onClose: vi.fn(), initialSection: 'team' as const };
  const mounted = render(<WebSettingsModal {...props} open />);
  await waitFor(() => expect(membershipAdmission).toHaveBeenLastCalledWith(true));
  mounted.rerender(<WebSettingsModal {...props} open={false} />);
  expect(membershipAdmission).toHaveBeenLastCalledWith(false);
  expect(screen.getByTestId('membership-editor-admission')).toHaveTextContent('false');
  mounted.rerender(<WebSettingsModal {...props} open />);
  await waitFor(() => expect(membershipAdmission).toHaveBeenLastCalledWith(true));
});

it('withdraws email editor admission on Settings close before retained content unmounts', async () => {
  emailAdmission.mockClear();
  retainedSettings.enabled = true;
  stubFetch();
  const mounted = render(<WebSettingsModal open onClose={vi.fn()} initialSection="account" />);
  await waitFor(() => expect(emailAdmission).toHaveBeenLastCalledWith(true));
  mounted.rerender(<WebSettingsModal open={false} onClose={vi.fn()} initialSection="account" />);
  expect(emailAdmission).toHaveBeenLastCalledWith(false);
  expect(screen.getByTestId('email-editor-admission')).toHaveTextContent('false');
  mounted.rerender(<WebSettingsModal open onClose={vi.fn()} initialSection="account" />);
  await waitFor(() => expect(emailAdmission).toHaveBeenLastCalledWith(true));
});

it('withdraws cancellation admission on Settings close before retained content unmounts', async () => {
  cancellationAdmission.mockClear();
  retainedSettings.enabled = true;
  stubFetch({});
  const mounted = render(<WebSettingsModal open onClose={vi.fn()} initialSection="account" />);
  await waitFor(() => expect(cancellationAdmission).toHaveBeenLastCalledWith(true));
  mounted.rerender(<WebSettingsModal open={false} onClose={vi.fn()} initialSection="account" />);
  expect(cancellationAdmission).toHaveBeenLastCalledWith(false);
  expect(screen.getByTestId('cancellation-admission')).toHaveTextContent('false');
  mounted.rerender(<WebSettingsModal open onClose={vi.fn()} initialSection="account" />);
  await waitFor(() => expect(cancellationAdmission).toHaveBeenLastCalledWith(true));
  retainedSettings.enabled = false;
});

it('composes TOTP admission from open and the selected section without changing other admission rules', async () => {
  stubFetch();
  retainedSettings.enabled = true;
  retainedSettings.retainSecurity = true;
  const onClose = vi.fn();
  const mounted = render(<WebSettingsModal open onClose={onClose} initialSection="security" />);
  await waitFor(() => expect(screen.getByTestId('two-factor-admission')).toHaveTextContent('true'));
  await waitFor(() =>
    expect(screen.getByTestId('device-sign-in-admission')).toHaveTextContent('true'),
  );
  mounted.rerender(<WebSettingsModal open={false} onClose={onClose} initialSection="security" />);
  expect(screen.getByTestId('two-factor-admission')).toHaveTextContent('false');
  expect(screen.getByTestId('device-sign-in-admission')).toHaveTextContent('false');
  expect(screen.getByTestId('password-editor-admission')).toHaveTextContent('false');
  expect(screen.getByTestId('sign-in-methods-admission')).toHaveTextContent('false');
  mounted.rerender(<WebSettingsModal open onClose={onClose} initialSection="security" />);
  await waitFor(() => expect(screen.getByTestId('two-factor-admission')).toHaveTextContent('true'));
  await waitFor(() =>
    expect(screen.getByTestId('device-sign-in-admission')).toHaveTextContent('true'),
  );
  mounted.rerender(<WebSettingsModal open onClose={onClose} initialSection="general" />);
  await waitFor(() =>
    expect(screen.getByTestId('two-factor-admission')).toHaveTextContent('false'),
  );
  await waitFor(() =>
    expect(screen.getByTestId('device-sign-in-admission')).toHaveTextContent('false'),
  );
  expect(screen.getByTestId('password-editor-admission')).toHaveTextContent('true');
  expect(screen.getByTestId('sign-in-methods-admission')).toHaveTextContent('false');
  mounted.rerender(<WebSettingsModal open onClose={onClose} initialSection="security" />);
  await waitFor(() => expect(screen.getByTestId('two-factor-admission')).toHaveTextContent('true'));
  await waitFor(() =>
    expect(screen.getByTestId('device-sign-in-admission')).toHaveTextContent('true'),
  );
});

describe('WebSettingsModal keyboard section', () => {
  it('shows the shortcut list under General when Keyboard is the open settings section', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="keyboard" />);

    expect(await screen.findByRole('region', { name: 'Keyboard' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Keyboard', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Copy last message')).toBeInTheDocument();
    expect(screen.getByText('Send message')).toBeInTheDocument();
  });

  it('shows Dictation under Capabilities when Voice is the open settings section', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="voice" />);

    expect(await screen.findByRole('switch', { name: 'Dictation' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Voice', level: 2 })).toBeInTheDocument();
  });
});

describe('WebSettingsModal entries that hold several sections', () => {
  beforeEach(() => {
    stubFetch();
    window.history.replaceState(null, '', '/chat');
  });

  const current = () =>
    within(screen.getByRole('navigation', { name: 'Settings navigation' }))
      .getAllByRole('button')
      .find((button) => button.getAttribute('aria-current') === 'page')?.textContent;

  const sectionHeadings = () =>
    within(settingsPane())
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent)
      .filter((name): name is string => STACKED_NAMES.has(name ?? ''));

  const STACKED_NAMES = new Set([
    'Account',
    'Security',
    'Billing',
    'Referrals',
    'General',
    'Appearance',
    'Keyboard',
    'Capabilities',
    'Voice',
    'Privacy',
    'Safety',
    'Time and focus',
    'Reflect',
  ]);

  it.each([
    ['account', 'Account', ['Account', 'Security']],
    ['security', 'Account', ['Account', 'Security']],
    ['billing', 'Billing', ['Billing', 'Referrals']],
    ['referrals', 'Billing', ['Billing', 'Referrals']],
    ['general', 'General', ['General', 'Appearance', 'Keyboard']],
    ['appearance', 'General', ['General', 'Appearance', 'Keyboard']],
    ['keyboard', 'General', ['General', 'Appearance', 'Keyboard']],
    ['capabilities', 'Capabilities', ['Capabilities', 'Voice']],
    ['voice', 'Capabilities', ['Capabilities', 'Voice']],
    ['privacy', 'Privacy', ['Privacy', 'Safety']],
    ['safety', 'Privacy', ['Privacy', 'Safety']],
    ['time-focus', 'Wellbeing', ['Time and focus', 'Reflect']],
    ['reflect', 'Wellbeing', ['Time and focus', 'Reflect']],
  ])(
    'opens %s on the %s entry with its sections stacked in order',
    async (address, entry, headings) => {
      render(<WebSettingsModal open onClose={vi.fn()} initialSection={address} />);

      await waitFor(() => expect(sectionHeadings()).toEqual(headings));
      expect(current()).toBe(entry);
    },
  );

  it('scrolls to the heading of the section an old address names, and to the top for the entry itself', async () => {
    const styles = document.createElement('style');
    styles.textContent = '.overflow-y-auto { overflow-y: auto }';
    document.head.append(styles);
    const spies = [
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(3000),
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        return new DOMRect(0, this.id === 'settings-section-security' ? 900 : 0, 0, 0);
      }),
    ];
    const paneScrollTop = async () =>
      (await screen.findByRole('region', { name: 'Security' })).closest('.overflow-y-auto')
        ?.scrollTop;
    try {
      const { unmount } = render(
        <WebSettingsModal open onClose={vi.fn()} initialSection="security" />,
      );
      await waitFor(async () => expect(await paneScrollTop()).toBe(900));
      unmount();

      render(<WebSettingsModal open onClose={vi.fn()} initialSection="account" />);
      expect(await paneScrollTop()).toBe(0);
    } finally {
      for (const spy of spies) spy.mockRestore();
      styles.remove();
    }
  });

  it('goes to the pairing with Chrome from its row in Computer use, and names the entry in the address', async () => {
    const styles = document.createElement('style');
    styles.textContent = '.overflow-y-auto { overflow-y: auto }';
    document.head.append(styles);
    const spies = [
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(3000),
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const top = this.getAttribute('aria-label') === 'Chrome' ? 1346 : 0;
        return new DOMRect(0, top, 0, 0);
      }),
    ];
    window.agiHost = hostBridgeStub();
    window.history.replaceState(null, '', '/chat#settings/general');
    try {
      render(<WebSettingsModal open onClose={vi.fn()} initialSection="computer-use" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));

      const chrome = await screen.findByRole('region', { name: 'Chrome' });
      expect(current()).toBe('Capabilities');
      expect(chrome.closest('.overflow-y-auto')?.scrollTop).toBe(1346);
      expect(window.location.hash).toBe('#settings/capabilities');
    } finally {
      delete window.agiHost;
      for (const spy of spies) spy.mockRestore();
      styles.remove();
    }
  });

  it('returns to a section asked for again after the user moved to another entry', async () => {
    const view = render(
      <WebSettingsModal open onClose={vi.fn()} initialSection="billing" sectionRequest={1} />,
    );
    await waitFor(() => expect(current()).toBe('Billing'));
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    fireEvent.click(within(nav).getByRole('button', { name: 'Usage' }));
    await waitFor(() => expect(current()).toBe('Usage'));

    // The same props again leave the user where they went.
    view.rerender(
      <WebSettingsModal open onClose={vi.fn()} initialSection="billing" sectionRequest={1} />,
    );
    expect(current()).toBe('Usage');

    // A second request for Billing, from a link or the address, is followed.
    view.rerender(
      <WebSettingsModal open onClose={vi.fn()} initialSection="billing" sectionRequest={2} />,
    );
    await waitFor(() => expect(current()).toBe('Billing'));
  });

  // SettingsModalProvider decides from this report whether a request is already
  // on screen, so a dialog that stopped reporting would leave it guessing.
  it('reports the entry on screen as it opens and as the user moves, and nothing once it closes', async () => {
    const onSectionShown = vi.fn();
    const view = render(
      <WebSettingsModal
        open
        onClose={vi.fn()}
        initialSection="billing"
        onSectionShown={onSectionShown}
      />,
    );
    await waitFor(() => expect(onSectionShown).toHaveBeenLastCalledWith('billing'));

    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Settings navigation' })).getByRole('button', {
        name: 'Usage',
      }),
    );
    await waitFor(() => expect(onSectionShown).toHaveBeenLastCalledWith('usage'));

    view.unmount();
    expect(onSectionShown).toHaveBeenLastCalledWith(null);
  });

  it('keeps Help as a link under the rail that opens its pane, and not as an entry', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    const footer = within(nav).getByTestId('settings-nav-footer');
    const entries = within(nav).getByTestId('settings-nav-scroll-region');
    expect(within(entries).queryByRole('button', { name: 'Help' })).toBeNull();

    fireEvent.click(within(footer).getByRole('button', { name: 'Help' }));

    expect(within(footer).getByRole('button', { name: 'Help' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(window.location.hash).toBe('#settings/help');
  });

  it('opens Help from its old address', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="help" />);
    const footer = within(
      screen.getByRole('navigation', { name: 'Settings navigation' }),
    ).getByTestId('settings-nav-footer');
    expect(within(footer).getByRole('button', { name: 'Help' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

type ImportedModule0 = typeof import('@agiworkforce/ui');
type ImportedModule1 = typeof import('../sections/SecuritySection');

describe('WebSettingsModal links between sections', () => {
  beforeEach(() => {
    stubFetch();
    window.history.replaceState(null, '', '/chat');
    unsavedEdits.dirty = true;
  });
  afterEach(() => {
    unsavedEdits.dirty = false;
  });

  it('only scrolls for a link to a section of the pane that is open, and keeps its unsaved edits', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="wellbeing" />);

    fireEvent.click(
      await screen
        .findByRole('link', { name: 'Set breaks' })
        .catch(() => screen.findByText('Set breaks')),
    );

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(window.location.hash).toBe('#settings/reflect');
    expect(await screen.findByRole('heading', { name: 'Reflect', level: 2 })).toBeInTheDocument();
  });

  it('still asks before a link to another pane discards them', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="wellbeing" />);

    fireEvent.click(await screen.findByText('Go to billing'));

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(window.location.hash).not.toBe('#settings/billing');
  });
});

describe('WebSettingsModal sections that do something when they open', () => {
  const referralCalls = (fetchMock: ReturnType<typeof stubFetch>) =>
    (fetchMock.mock.calls as unknown[][]).filter(([input]) =>
      String(input).includes('/api/referrals'),
    );

  beforeEach(() => {
    window.history.replaceState(null, '', '/chat');
  });

  it('does not create a referral code, or record anything, when Billing opens', async () => {
    const fetchMock = stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="billing" />);

    expect(await screen.findByRole('button', { name: 'Show Referrals' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(referralCalls(fetchMock)).toHaveLength(0);
  });

  it('asks for Referrals only when the person presses its button', async () => {
    const fetchMock = stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="billing" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Show Referrals' }));

    await waitFor(() => expect(referralCalls(fetchMock).length).toBeGreaterThan(0));
  });

  it('opens Referrals from its own address without a button', async () => {
    const fetchMock = stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="referrals" />);

    await waitFor(() => expect(referralCalls(fetchMock).length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: 'Show Referrals' })).toBeNull();
  });

  it('does not build the Reflect recap when Wellbeing opens, only when Reflect is asked for', async () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="wellbeing" />);

    expect(await screen.findByRole('button', { name: 'Show Reflect' })).toBeInTheDocument();
    expect(screen.queryByText('Reflect settings content')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show Reflect' }));
    expect(await screen.findByText('Reflect settings content')).toBeInTheDocument();
  });
});

describe('WebSettingsModal settings search for a kind of Plugins', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
    window.history.replaceState(null, '', '/chat');
  });

  it.each([
    ['en', 'connectors', '#settings/customize-connectors'],
    ['en', 'skills', '#settings/customize-skills'],
    ['de', 'Konnektoren', '#settings/customize-connectors'],
  ])('in %s, "%s" opens Plugins on that kind', async (language, query, hash) => {
    stubFetch();
    window.history.replaceState(null, '', '/chat');
    await i18n.changeLanguage(language);
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="usage" />);
    const field = screen.getAllByRole('searchbox')[0];
    if (!field) throw new Error('The settings search field is not rendered.');
    fireEvent.change(field, { target: { value: query } });
    const nav = field.closest('nav') as HTMLElement;

    fireEvent.click(within(nav).getAllByRole('button', { name: /^(Plugins|Complementos)/ })[0]!);

    await waitFor(() => expect(window.location.hash).toBe(hash));
  });
});

describe('WebSettingsModal settings search for a stacked section', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  const searchFor = (query: string) => {
    // The rail's field comes first in the dialog; its name is translated.
    const field = screen.getAllByRole('searchbox')[0];
    if (!field) throw new Error('The settings search field is not rendered.');
    fireEvent.change(field, { target: { value: query } });
    return field.closest('nav') as HTMLElement;
  };

  it('opens the entry that holds a section at the section, and focuses its heading', async () => {
    stubFetch();
    window.history.replaceState(null, '', '/chat');
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="usage" />);

    const nav = searchFor('security');
    fireEvent.click(within(nav).getByRole('button', { name: /^Account/ }));

    const heading = await screen.findByRole('heading', { level: 2, name: 'Security' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it('finds a section by its name in the reader language', async () => {
    stubFetch();
    window.history.replaceState(null, '', '/chat');
    await i18n.changeLanguage('de');
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="usage" />);

    const nav = searchFor('Sicherheit');
    fireEvent.click(within(nav).getByRole('button', { name: /^Konto/ }));

    const heading = await screen.findByRole('heading', { level: 2, name: 'Sicherheit' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it.each([
    ['es', 'contraseña', /^Cuenta/, 'Contraseña'],
    ['es', 'password', /^Cuenta/, 'Contraseña'],
    ['de', 'Konto löschen', /^Konto/, 'Konto löschen'],
    ['ja', '暗い', null, null],
    ['ja', '表示言語', /^一般/, '表示言語'],
    ['zh', '归档', /^隐私/, '已归档的聊天'],
  ])(
    'in %s, "%s" finds the setting by the name on its page',
    async (language, query, entry, name) => {
      stubFetch();
      window.history.replaceState(null, '', '/chat');
      await i18n.changeLanguage(language);
      render(<WebSettingsModal open onClose={vi.fn()} initialSection="usage" />);

      const nav = searchFor(query);

      if (entry === null) {
        expect(within(nav).queryByTestId('settings-nav-matched-field')).toBeNull();
        return;
      }
      const result = within(nav).getByRole('button', { name: entry });
      expect(within(result).getByTestId('settings-nav-matched-field')).toHaveTextContent(name!);
    },
  );

  it.each([
    ['de', 'Konnektoren', /^Plugins/],
    ['fr', 'Connecteurs', /^Plugins/],
    ['fr', 'Compétences', /^Plugins/],
    ['es', 'Conectores', /^Complementos/],
    ['pt', 'Habilidades', /^Plugins/],
  ])('finds Plugins in %s by the name of its kind, %s', async (language, query, entry) => {
    stubFetch();
    window.history.replaceState(null, '', '/chat');
    await i18n.changeLanguage(language);
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="usage" />);

    const nav = searchFor(query);

    expect(within(nav).getByRole('button', { name: entry })).toBeInTheDocument();
    expect(within(nav).queryByText('No matches.')).toBeNull();
  });
});

describe('a choice in General that could not be saved', () => {
  it('is told once, at the foot of the pane and not inside one of its parts', () => {
    const { setStatus } = useCloudSettingsSyncStatusStore.getState();
    setStatus('Your settings did not reach your account.', () => undefined);
    try {
      render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);

      const notice = within(settingsPane()).getByText(/did not reach your account/);
      expect(notice.closest('[data-stacked-section]')).toBeNull();
      expect(notice.parentElement?.classList.contains('sticky')).toBe(true);
      const parts = [...settingsPane().querySelectorAll('[data-stacked-section]')];
      expect(parts.at(-1)!.compareDocumentPosition(notice)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    } finally {
      act(() => setStatus(null, null));
    }
  });
});
