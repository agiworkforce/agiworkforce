import type { ComponentProps } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { billingPlanCapabilityUpgradeMessage } from '@agiworkforce/types';
import { CapabilityProvider } from '@agiworkforce/unified-chat';
import { WebSettingsModal } from './WebSettingsModal';
import { invalidateSkillsCatalog } from '@features/skills/services/skills-catalog';

type TypesModule = typeof import('@agiworkforce/types');

const connectorRelease = vi.hoisted(() => ({ released: true }));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
  connectorReleased: () => connectorRelease.released,
  hasReleasedConnectors: () => connectorRelease.released,
}));

const navigation = vi.hoisted(() => ({ pathname: '/chat' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => navigation.pathname,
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
vi.mock('../sections/ReferralsSection', () => ({ ReferralsSection: () => null }));
vi.mock('../sections/SlackSection', () => ({
  SlackSection: () => <div>Slack app settings content</div>,
}));
vi.mock('../sections/SafetySection', () => ({ SafetySection: () => null }));
vi.mock('../sections/PrivacySection', () => ({ PrivacySection: () => null }));
vi.mock('../sections/ArchivedChatsSection', () => ({ ArchivedChatsSection: () => null }));
vi.mock('../sections/DeletedChatsSection', () => ({ DeletedChatsSection: () => null }));
vi.mock('../sections/SharedLinksSection', () => ({ SharedLinksSection: () => null }));
vi.mock('../sections/BillingSection', () => ({ BillingSection: () => null }));
vi.mock('../sections/UsageSection', () => ({ UsageSection: () => null }));
vi.mock('../sections/CapabilitiesSection', () => ({ CapabilitiesSection: () => null }));
vi.mock('../sections/PersonalizationSection', () => ({
  PersonalizationSection: () => <div>Personalization settings content</div>,
}));
vi.mock('../sections/NotificationsSection', () => ({ NotificationsSection: () => null }));
vi.mock('../sections/TimeFocusSection', () => ({
  TimeFocusSection: () => <div>Time and focus settings content</div>,
}));
vi.mock('../sections/ReflectSection', () => ({
  ReflectSection: () => <div>Reflect settings content</div>,
}));

function settingsPane(): HTMLElement {
  const pane = document.getElementById('settings-pane');
  if (!pane) throw new Error('The settings pane is not rendered.');
  return pane;
}

async function findConnectedGlyph(name: string) {
  const card = (await screen.findByRole('button', { name })).closest('.group') as HTMLElement;
  return within(card).findByRole('img', { name: 'Connected' });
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
  fireEvent.click(within(nav).getByRole('button', { name: 'Connectors' }));
}

describe('WebSettingsModal connectors adapter (honest web semantics)', () => {
  beforeEach(() => {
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

  // The Connectors nav row carries a red count badge for connectors needing
  // reauthorization (title/aria-label explain the count), but nothing named
  // which connector it was about once you opened the panel it points at.
  it('names the connector a reconnect badge is about, on its own card', async () => {
    stubFetch({
      connectors: [
        { connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z', needsReauthorization: true },
      ],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    const connectorsNavButton = within(nav)
      .getByTitle('1 connector needs to be reconnected')
      .closest('button')!;
    expect(connectorsNavButton).toHaveTextContent('Connectors');

    fireEvent.click(connectorsNavButton);

    expect(await screen.findByRole('button', { name: 'Notion' })).toBeTruthy();
    expect(await screen.findByText('Needs to be reconnected.')).toBeTruthy();
  });

  it('leaves a healthy connector without a reconnect message', async () => {
    stubFetch({ connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    expect(await screen.findByRole('button', { name: 'Notion' })).toBeTruthy();
    expect(screen.queryByText('Needs to be reconnected.')).toBeNull();
  });

  it('keeps a no-endpoint, unconfigured connector out of the table instead of ever labeling it "Coming soon"', async () => {
    stubFetch({ connectors: [{ connectorId: 'notion', connectedAt: '2026-07-01T00:00:00Z' }] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="connectors" />);

    expect(await findConnectedGlyph('Notion')).toBeTruthy();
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
    expect(await screen.findByRole('menuitem', { name: 'Browse connectors' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByPlaceholderText('Search connectors')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(await screen.findByRole('button', { name: 'Notion' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Notion' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Connect GitHub' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Connect Slack' })).toBeNull();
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

  it('opens the real tri-state tool permissions dialog and persists a change to the API', async () => {
    const fetchMock = stubFetch({
      installations: [{ installation_id: 42, created_at: '2026-06-01T00:00:00Z' }],
    });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);
    await settleParentConnectorState();
    openConnectorsSection();

    const patient = { timeout: 5_000 };
    fireEvent.click(await screen.findByRole('button', { name: 'GitHub' }, patient));
    fireEvent.click(await screen.findByRole('button', { name: /Tool permissions/ }, patient));

    const dialog = await screen.findByRole('dialog', undefined, patient);
    expect(within(dialog).getByText('GitHub - Tool Permissions')).toBeTruthy();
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
    // Renders the whole modal and a dialog, with three 5s waits: 5s overall is too tight under load.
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
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Browse' }))[0]!);
    await screen.findByText('/fixture-reviewed-skill');

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));
    fireEvent.click(within(nav).getByRole('button', { name: 'Skills' }));

    expect(await screen.findByText('Skills are unavailable right now.')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);

    fireEvent.click((await screen.findAllByRole('button', { name: 'Browse' }))[0]!);
    expect(await screen.findByText('/fixture-reviewed-skill')).toBeTruthy();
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
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Browse' }))[0]!);

    await screen.findByText('/fixture-authored-skill');
    expect(screen.queryByRole('button', { name: 'New skill' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Settings fixture-authored-skill' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Manage fixture-authored-skill' })).toBeTruthy();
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
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('menuitem', { name: /^Create a skill/ })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /^Create with AGI/ })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /^Add from the catalog/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    await screen.findByText('/fixture-authored-skill');
    expect(await screen.findByRole('button', { name: 'New skill' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Settings fixture-authored-skill' })).toBeTruthy();
  });

  it('shows a plugin loading failure and retries instead of presenting a fake directory', async () => {
    stubFetch({ pluginCatalogFailAttempts: [2] });
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="plugins" />);
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click(await screen.findByRole('button', { name: 'Browse' }));
    await screen.findByText('GitHub Automation');

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));
    fireEvent.click(within(nav).getByRole('button', { name: 'Plugins' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Browse' }));

    expect(await screen.findByText('The plugin catalog is unavailable right now.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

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

  it('opens a workspace link on the Account page, marked current, with no Workspace row', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="team" />);

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'Account' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('button', { name: 'Workspace' })).toBeNull();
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
      within(notice).getByText(
        'Connecting Gmail, Google Drive, Calendar and other apps is coming soon.',
      ),
    ).toBeTruthy();
    expect(
      (await screen.findByRole('button', { name: 'GitHub, Coming soon' })).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'Connect GitHub' })).toBeNull();
    expect(screen.queryByText('Connectors are unavailable right now')).toBeNull();

    expect(screen.queryByRole('button', { name: /^Add$/ })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Add custom connector' })).toBeNull();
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
    expect(within(pane).queryByRole('button', { name: /^Add$/ })).toBeNull();
    expect(within(pane).queryByText('Needs setup')).toBeNull();

    fireEvent.click(within(pane).getByRole('button', { name: 'Notion' }));
    fireEvent.click(await within(pane).findByRole('button', { name: 'Disconnect' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/connectors?connectorId=notion',
        expect.objectContaining({ method: 'DELETE' }),
      ),
    );
  }, 15_000);

  it('still reaches the Slack app, which carries its own plan line', async () => {
    stubFetch();
    render(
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
        <WebSettingsModal open onClose={vi.fn()} initialSection="slack" />
      </CapabilityProvider>,
    );

    expect(await screen.findByText('Slack app settings content')).toBeTruthy();
    expect(
      within(settingsPane()).getByText(billingPlanCapabilityUpgradeMessage('connectors')),
    ).toBeTruthy();
    expect(document.getElementById('settings-part-slack')).not.toBeNull();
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
    expect(screen.queryByRole('button', { name: /^Add$/ })).toBeNull();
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
  it('shows the shortcut list when Keyboard is the open settings section', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="keyboard" />);

    expect(await screen.findByRole('heading', { name: 'Keyboard' })).toBeInTheDocument();
    expect(screen.getByText('Copy last message')).toBeInTheDocument();
    expect(screen.getByText('Send message')).toBeInTheDocument();
  });

  it('shows Dictation when Voice is the open settings section', async () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="voice" />);

    expect(await screen.findByRole('switch', { name: 'Dictation' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Voice' })).toBeInTheDocument();
  });
});

type ImportedModule0 = typeof import('@agiworkforce/ui');
type ImportedModule1 = typeof import('../sections/SecuritySection');

describe('WebSettingsModal rail', () => {
  const railButtons = () =>
    within(screen.getByRole('navigation', { name: 'Settings navigation' }))
      .getAllByRole('button')
      .filter((button) => button.getAttribute('aria-controls') === 'settings-pane');

  it('lists the rail in claude.ai groups, with no group label', () => {
    stubFetch();
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="general" />);

    expect(screen.queryAllByTestId('settings-nav-group-label')).toHaveLength(0);
    const labels = railButtons().map((button) => button.textContent?.replace(/Beta$/, ''));
    expect(labels).toEqual([
      'Account',
      'Billing',
      'Usage',
      'General',
      'Appearance',
      'Capabilities',
      'Notifications',
      'Personalization',
      'Privacy',
      'Safety',
      'Wellbeing',
      'Skills',
      'Connectors',
      'Plugins',
      'Help',
    ]);
  });
});

describe('WebSettingsModal parts of a page', () => {
  const PART_TOP = 400;
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  let partOffset = PART_TOP;

  // jsdom has no layout, so place each part block at an offset in the pane's
  // content and report its position relative to where the pane is scrolled.
  beforeEach(() => {
    partOffset = PART_TOP;
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      const top = this.id.startsWith('settings-part-') ? partOffset - settingsPane().scrollTop : 0;
      return { ...originalRect.call(this), top, y: top } as DOMRect;
    };
    stubFetch();
  });

  afterEach(() => {
    navigation.pathname = '/chat';
    HTMLElement.prototype.getBoundingClientRect = originalRect;
  });

  const paneScroll = () => settingsPane().scrollTop;

  const currentRow = () =>
    within(screen.getByRole('navigation', { name: 'Settings navigation' })).getByRole('button', {
      current: 'page',
    });

  it.each([
    ['security', 'Account', 'settings-part-security'],
    ['team', 'Account', 'settings-part-team'],
    ['referrals', 'Account', 'settings-part-referrals'],
    ['time-focus', 'Wellbeing', 'settings-part-time-focus'],
    ['reflect', 'Wellbeing', 'settings-part-reflect'],
    ['slack', 'Connectors', 'settings-part-slack'],
    ['voice', 'General', 'settings-part-voice'],
    ['keyboard', 'General', 'settings-part-keyboard'],
  ])('opens %s on %s with its part in view', async (part, parent, blockId) => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection={part} />);

    await waitFor(() => expect(paneScroll()).toBe(PART_TOP));
    expect(document.getElementById(blockId)).not.toBeNull();
    expect(currentRow()).toHaveTextContent(parent);
  });

  it.each([
    ['security', 'settings-part-security'],
    ['reflect', 'settings-part-reflect'],
  ])('opens a /settings/%s address on its parent with the part in view', async (part, blockId) => {
    navigation.pathname = `/settings/${part}`;
    render(<WebSettingsModal open onClose={vi.fn()} />);

    await waitFor(() => expect(paneScroll()).toBe(PART_TOP));
    expect(document.getElementById(blockId)).not.toBeNull();
  });

  it('shows Security, Workspace and Referrals as parts of Account, after the account itself', () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="account" />);

    const pane = settingsPane();
    const order = [
      'email-editor-admission',
      'settings-part-security',
      'settings-part-team',
      'settings-part-referrals',
    ].map((id) => pane.querySelector(`[data-testid="${id}"]`));
    expect(order.every(Boolean)).toBe(true);
    order.slice(1).forEach((block, index) => {
      expect(
        order[index]!.compareDocumentPosition(block!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
    expect(paneScroll()).toBe(0);
  });

  it('shows Time and focus before Reflect on Wellbeing', () => {
    render(<WebSettingsModal open onClose={vi.fn()} initialSection="wellbeing" />);

    const timeFocus = screen.getByText('Time and focus settings content');
    const reflect = screen.getByText('Reflect settings content');
    expect(
      timeFocus.compareDocumentPosition(reflect) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(paneScroll()).toBe(0);
  });

  it('brings a part into view again when its link is followed from the same page', async () => {
    const view = render(<WebSettingsModal open onClose={vi.fn()} initialSection="security" />);
    await waitFor(() => expect(paneScroll()).toBe(PART_TOP));
    settingsPane().scrollTop = 0;

    view.rerender(<WebSettingsModal open onClose={vi.fn()} initialSection="referrals" />);

    await waitFor(() => expect(paneScroll()).toBe(PART_TOP));
  });

  it('keeps a part aligned while the sections above it load, until the person scrolls', async () => {
    let resize: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private watching = true;
        constructor(callback: () => void) {
          resize = () => {
            if (this.watching) callback();
          };
        }
        observe() {}
        disconnect() {
          this.watching = false;
        }
      },
    );
    try {
      render(<WebSettingsModal open onClose={vi.fn()} initialSection="security" />);
      await waitFor(() => expect(paneScroll()).toBe(PART_TOP));

      partOffset = PART_TOP + 900;
      act(() => resize());
      expect(paneScroll()).toBe(PART_TOP + 900);

      fireEvent.wheel(settingsPane());
      partOffset = PART_TOP + 1800;
      act(() => resize());
      expect(paneScroll()).toBe(PART_TOP + 900);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ['Security', 'Account', 'settings-part-security'],
    ['Workspace', 'Account', 'settings-part-team'],
    ['Referrals', 'Account', 'settings-part-referrals'],
    ['Time and focus', 'Wellbeing', 'settings-part-time-focus'],
    ['Reflect', 'Wellbeing', 'settings-part-reflect'],
    ['Slack app', 'Connectors', 'settings-part-slack'],
    ['Voice', 'General', 'settings-part-voice'],
    ['Keyboard', 'General', 'settings-part-keyboard'],
  ])(
    'lands on the %s part of %s when its search result is chosen',
    async (label, parent, blockId) => {
      render(<WebSettingsModal open onClose={vi.fn()} initialSection="billing" />);
      const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

      fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
        target: { value: label },
      });
      fireEvent.click(within(nav).getByRole('button', { name: label }));

      await waitFor(() => expect(paneScroll()).toBe(PART_TOP));
      expect(document.getElementById(blockId)).not.toBeNull();
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
        target: { value: '' },
      });
      expect(currentRow()).toHaveTextContent(parent);
    },
  );
});
