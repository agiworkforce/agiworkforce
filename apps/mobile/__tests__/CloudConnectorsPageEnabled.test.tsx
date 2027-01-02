/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { formatDaysAgo } from '@agiworkforce/utils/format';
import { Image } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockAuthState = {
  isClerkLoaded: true,
  isClerkSignedIn: true,
  clerkUserId: 'user-a' as string | null,
};
let mockAccountOwner = 'user-a';
let mockAccountEpoch = 1;
const mockRefreshTier = jest.fn(async () => true);
const mockTierState = {
  grantedCapabilities: ['canUseConnectors'],
  isRefreshing: false,
  lastRefreshedAt: '2026-07-26T00:00:00.000Z' as string | null,
  refreshTier: mockRefreshTier,
};

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    navigate: jest.fn(),
    push: mockPush,
  }),
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  return {
    ...jest.requireActual('react-native-svg'),
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Path: () => null,
  };
});

jest.mock('lucide-react-native', () => {
  const { Text } = require('react-native');
  const Icon = () => <Text>icon</Text>;
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : Icon) });
});

jest.mock('@/src/features/chat/store/appModeStore', () => {
  const state = { appMode: 'cloud', setAppMode: jest.fn() };
  const store = (selector: (s: typeof state) => unknown) => selector(state);
  store.getState = () => state;
  store.subscribe = jest.fn(() => jest.fn());
  return { useChatAppModeStore: store };
});

jest.mock('@/lib/v1FeatureFlags', () => ({ FEATURES: { connectors: true } }));

jest.mock('@/src/features/billing/store', () => ({
  useTierStore: (selector: (s: typeof mockTierState) => unknown) => selector(mockTierState),
}));

jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: Object.assign(
    (selector: (s: typeof mockAuthState) => unknown) => selector(mockAuthState),
    { getState: () => mockAuthState, subscribe: jest.fn(() => jest.fn()) },
  ),
}));

jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  subscribeCloudAccountEpochChange: jest.fn(() => jest.fn()),
  captureCloudAccountEpoch: () => ({ ownerId: mockAccountOwner, epoch: mockAccountEpoch }),
  isCloudAccountEpochCurrent: (snapshot: { ownerId: string; epoch: number }) =>
    snapshot.ownerId === mockAccountOwner && snapshot.epoch === mockAccountEpoch,
}));

jest.mock('@/services/preferences', () => ({
  fetchToolApprovalNamespace: jest.fn(async () => ({
    settings: { defaultPolicy: 'auto_approve_read_only' },
    autonomousToolApprovalsAllowed: true,
  })),
  savePreferenceNamespace: jest.fn(async () => undefined),
}));

const mockFetchDirectory = jest.fn();
const mockBrowseListings = jest.fn();
const mockAddCustom = jest.fn();
const mockStartOAuth = jest.fn();
const mockAuthorizeInApp = jest.fn();
jest.mock('@/services/connectors', () => ({
  fetchConnectorDirectory: (...args: unknown[]) => mockFetchDirectory(...args),
  browseConnectorListings: (...args: unknown[]) => mockBrowseListings(...args),
  addCustomConnector: (...args: unknown[]) => mockAddCustom(...args),
  startConnectorOAuth: (...args: unknown[]) => mockStartOAuth(...args),
  authorizeConnectorInApp: (...args: unknown[]) => mockAuthorizeInApp(...args),
}));

import { toolApprovalPolicyOption } from '@agiworkforce/types';
import CloudConnectorsScreen from '../app/(app)/settings/cloud-connectors';
import { EXPIRED_SIGN_IN_NOTICE } from '../src/features/settings/cloud-connectors';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';

const CONNECTED_AGO = formatDaysAgo('2026-07-26T10:00:00.000Z');

function listing(id: string, name: string, publisher: string, overrides = {}) {
  return {
    id,
    name,
    publisher,
    description: `${name} for your team.`,
    categories: ['Productivity'],
    authMode: 'oauth',
    connectable: 'connect',
    toolNames: [],
    iconUrl: null,
    documentationUrl: null,
    websiteUrl: null,
    supportUrl: null,
    privacyPolicyUrl: null,
    ...overrides,
  };
}

const CLOUDFLARE = listing('cloudflare', 'Cloudflare', 'Cloudflare Labs');
const SLACK = listing('slack', 'Slack', 'Slack Technologies');
const LINEAR = listing('linear', 'Linear', 'Linear Orbit');

const CUSTOM_CONNECTION = {
  id: 'custom-row',
  connectorId: 'custom-ab12',
  authType: 'custom_mcp',
  connectedAt: '2026-07-26T10:00:00.000Z',
  updatedAt: '2026-07-26T10:00:00.000Z',
  source: 'custom',
  name: 'Internal tools',
};

function page(entries: unknown[], nextCursor: string | null = null) {
  return { entries, nextCursor, categories: ['Productivity'] };
}

describe('Cloud Connectors screen, shipped-feature state', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuthState, {
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'user-a',
    });
    mockAccountOwner = 'user-a';
    mockAccountEpoch = 1;
    Object.assign(mockTierState, {
      grantedCapabilities: ['canUseConnectors'],
      isRefreshing: false,
      lastRefreshedAt: '2026-07-26T00:00:00.000Z',
    });
    mockFetchDirectory.mockResolvedValue({ connectors: [CUSTOM_CONNECTION], available: [] });
    mockBrowseListings.mockResolvedValue(page([CLOUDFLARE, SLACK]));
  });

  it('renders registry listings from the connector directory, with no placeholder', async () => {
    const { getByLabelText, queryByText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(getByLabelText('Cloudflare, Cloudflare Labs. Not connected')).toBeTruthy(),
    );
    expect(queryByText('Connectors, AGI Cloud')).toBeNull();
    expect(mockFetchDirectory).toHaveBeenCalledTimes(1);
    expect(mockBrowseListings).toHaveBeenCalledWith({ search: '', category: null, cursor: null });
  });

  it('says the directory is still being indexed instead of only No connectors found', async () => {
    mockFetchDirectory.mockResolvedValue({ connectors: [], available: [] });
    mockBrowseListings.mockResolvedValue({
      ...page([]),
      stats: { bootstrapComplete: false },
    });
    const { findByText, getByText } = render(<CloudConnectorsScreen />);

    expect(await findByText('No connectors found')).toBeTruthy();
    expect(getByText(/still being indexed/)).toBeTruthy();
  });

  it('keeps the indexing note off the Connected filter and says nothing is connected', async () => {
    mockFetchDirectory.mockResolvedValue({ connectors: [], available: [] });
    mockBrowseListings.mockResolvedValue({ ...page([]), stats: { bootstrapComplete: false } });
    const { findByText, getByLabelText, queryByText } = render(<CloudConnectorsScreen />);

    expect(await findByText(/still being indexed/)).toBeTruthy();
    fireEvent.press(getByLabelText('Connected connectors'));
    expect(await findByText('No connectors connected yet.')).toBeTruthy();
    expect(queryByText(/still being indexed/)).toBeNull();
    expect(queryByText('No connectors found')).toBeNull();
  });

  it('shows only No connectors found once the directory is indexed', async () => {
    mockFetchDirectory.mockResolvedValue({ connectors: [], available: [] });
    mockBrowseListings.mockResolvedValue({ ...page([]), stats: { bootstrapComplete: true } });
    const { findByText, queryByText } = render(<CloudConnectorsScreen />);

    expect(await findByText('No connectors found')).toBeTruthy();
    expect(queryByText(/still being indexed/)).toBeNull();
  });

  it('shows the approval policy where connectors are managed and opens its controls', async () => {
    const screen = render(<CloudConnectorsScreen />);

    expect(screen.getByText('Choose when AGI asks before a connected tool acts.')).toBeTruthy();
    // In Cloud the account's saved default is the source, and the mocked account default is this one.
    const accountDefault = toolApprovalPolicyOption('auto_approve_read_only').shortLabel;
    fireEvent.press(
      await screen.findByRole('button', { name: `Action approvals. ${accountDefault}` }),
    );
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/auto-approve');
    await waitFor(() => expect(mockFetchDirectory).toHaveBeenCalledTimes(1));
  });

  it('turns connector discovery off and back on from its switch', async () => {
    act(() => useCloudSettingsStore.getState().setConnectorDiscoveryEnabled(true));
    const screen = render(<CloudConnectorsScreen />);

    try {
      const toggle = screen.getByTestId('connector-discovery-switch');
      expect(screen.getByText('Connector discovery')).toBeTruthy();
      expect(toggle.props.value).toBe(true);
      fireEvent(toggle, 'valueChange', false);
      expect(useCloudSettingsStore.getState().connectorDiscoveryEnabled).toBe(false);
      fireEvent(screen.getByTestId('connector-discovery-switch'), 'valueChange', true);
      expect(useCloudSettingsStore.getState().connectorDiscoveryEnabled).toBe(true);
      await waitFor(() => expect(mockFetchDirectory).toHaveBeenCalledTimes(1));
    } finally {
      act(() => useCloudSettingsStore.getState().setConnectorDiscoveryEnabled(true));
    }
  });

  it('shows handshake loading instead of a false denial before the first tier refresh', () => {
    Object.assign(mockTierState, {
      grantedCapabilities: [],
      isRefreshing: false,
      lastRefreshedAt: null,
    });

    const { getByLabelText, queryByText } = render(<CloudConnectorsScreen />);

    expect(getByLabelText('Checking connector access')).toBeTruthy();
    expect(queryByText('Connectors are not available for this account.')).toBeNull();
    expect(mockRefreshTier).toHaveBeenCalledTimes(1);
    expect(mockFetchDirectory).not.toHaveBeenCalled();
    expect(mockBrowseListings).not.toHaveBeenCalled();
  });

  it('offers a retry when the access check fails, instead of checking for ever', async () => {
    Object.assign(mockTierState, {
      grantedCapabilities: [],
      isRefreshing: false,
      lastRefreshedAt: null,
    });
    mockRefreshTier.mockResolvedValueOnce(false);
    const { findByText, getByLabelText, queryByLabelText } = render(<CloudConnectorsScreen />);

    expect(await findByText('Could not load connectors. Retry.')).toBeTruthy();
    expect(queryByLabelText('Checking connector access')).toBeNull();
    fireEvent.press(getByLabelText('Try again'));
    expect(mockRefreshTier).toHaveBeenCalledTimes(2);
    expect(getByLabelText('Checking connector access')).toBeTruthy();
  });

  it('does not render an account-A directory response after switching to account B', async () => {
    let resolveAccountA!: (value: unknown) => void;
    mockFetchDirectory
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveAccountA = resolve;
        }),
      )
      .mockResolvedValueOnce({ connectors: [], available: [] });
    const screen = render(<CloudConnectorsScreen />);
    await waitFor(() => expect(mockFetchDirectory).toHaveBeenCalledTimes(1));

    mockAccountOwner = 'user-b';
    mockAccountEpoch = 2;
    mockAuthState.clerkUserId = 'user-b';
    screen.rerender(<CloudConnectorsScreen />);
    await waitFor(() => expect(mockFetchDirectory).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByLabelText('Cloudflare, Cloudflare Labs. Not connected')).toBeTruthy(),
    );

    await act(async () => {
      resolveAccountA({
        connectors: [
          {
            id: 'account-a-slack',
            connectorId: 'slack',
            authType: 'oauth',
            connectedAt: '2026-07-26T10:00:00.000Z',
            updatedAt: '2026-07-26T10:00:00.000Z',
            source: 'oauth',
            name: 'Account A Slack',
          },
        ],
        available: [],
      });
      await Promise.resolve();
    });

    expect(screen.getByLabelText('Cloudflare, Cloudflare Labs. Not connected')).toBeTruthy();
    expect(screen.queryByLabelText(/^Slack, Slack Technologies/)).toBeNull();
    expect(screen.queryByText('Account A Slack')).toBeNull();
  });

  it('hides bank linking and the bank connector on mobile', async () => {
    const bankListing = listing('bank-accounts', 'Bank accounts', 'Plaid');
    mockFetchDirectory.mockResolvedValue({
      connectors: [
        CUSTOM_CONNECTION,
        { ...CUSTOM_CONNECTION, id: 'bank-row', connectorId: 'bank-accounts', source: 'directory' },
      ],
      available: ['bank-accounts'],
    });
    mockBrowseListings.mockResolvedValue(page([CLOUDFLARE, bankListing]));

    const { getByLabelText, queryByLabelText, queryByText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(getByLabelText('Cloudflare, Cloudflare Labs. Not connected')).toBeTruthy(),
    );
    expect(queryByText('Link a bank account')).toBeNull();
    expect(queryByText('Bank accounts')).toBeNull();
    expect(queryByLabelText(/Bank accounts/)).toBeNull();
  });

  it('draws connector rows with a generic icon instead of fetching brand logos', async () => {
    mockBrowseListings.mockResolvedValue(
      page([
        listing('cloudflare', 'Cloudflare', 'Cloudflare', {
          iconUrl: 'https://www.cloudflare.com/icon.png',
        }),
      ]),
    );
    const screen = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(screen.getByLabelText('Cloudflare, Cloudflare. Not connected')).toBeTruthy(),
    );
    expect(screen.UNSAFE_queryAllByType(Image)).toHaveLength(0);
  });

  it('renders connected custom MCP endpoints by their real server name', async () => {
    const { getByLabelText, getByText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(getByLabelText(`Internal tools. Connected ${CONNECTED_AGO}`)).toBeTruthy(),
    );
    expect(getByText('Internal tools')).toBeTruthy();
  });

  it('shows a connection whose server stopped answering as Not responding', async () => {
    mockFetchDirectory.mockResolvedValue({
      connectors: [
        {
          id: 'oauth-cloudflare',
          connectorId: 'cloudflare',
          authType: 'oauth',
          connectedAt: '2026-07-26T10:00:00.000Z',
          updatedAt: '2026-07-26T10:00:00.000Z',
          source: 'oauth',
          health: 'not-responding',
        },
      ],
      available: [],
    });

    const { getAllByLabelText, getByLabelText, getByText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(getByLabelText('Cloudflare, Cloudflare Labs. Not responding')).toBeTruthy(),
    );
    expect(getByText('Not responding')).toBeTruthy();
    expect(getAllByLabelText(/^Cloudflare, Cloudflare Labs\./)).toHaveLength(1);
  });

  it('leaves out an unreleased connector and keeps the released one connectable', async () => {
    const { getByLabelText, getByText, queryByLabelText, queryByText } = render(
      <CloudConnectorsScreen />,
    );

    await waitFor(() =>
      expect(getByLabelText('Cloudflare, Cloudflare Labs. Not connected')).toBeTruthy(),
    );
    expect(getByText('Cloudflare for your team.')).toBeTruthy();
    expect(queryByLabelText(/^Slack, Slack Technologies/)).toBeNull();
    expect(queryByText('Slack for your team.')).toBeNull();
    expect(queryByText(/coming soon/i)).toBeNull();
  });

  it('keeps an unreleased connector the account already connected', async () => {
    mockFetchDirectory.mockResolvedValue({
      connectors: [
        {
          id: 'oauth-slack',
          connectorId: 'slack',
          authType: 'oauth',
          connectedAt: '2026-07-26T10:00:00.000Z',
          updatedAt: '2026-07-26T10:00:00.000Z',
          source: 'oauth',
        },
      ],
      available: [],
    });
    const { getByLabelText, queryByText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(getByLabelText(`Slack, Slack Technologies. Connected ${CONNECTED_AGO}`)).toBeTruthy(),
    );
    expect(queryByText(/coming soon/i)).toBeNull();
  });

  it('reads past a directory page that lists only unreleased connectors', async () => {
    mockBrowseListings.mockImplementation(async (filter: { cursor: string | null }) =>
      filter.cursor === '1' ? page([LINEAR]) : page([SLACK], '1'),
    );
    const { getByLabelText, queryByLabelText } = render(<CloudConnectorsScreen />);

    await waitFor(() => expect(getByLabelText('Linear, Linear Orbit. Not connected')).toBeTruthy());
    expect(mockBrowseListings).toHaveBeenCalledWith({ search: '', category: null, cursor: '1' });
    expect(queryByLabelText(/^Slack, Slack Technologies/)).toBeNull();
    expect(queryByLabelText('Show more connectors')).toBeNull();
  });

  it('announces an expired connection once, and Reconnect starts its authorization', async () => {
    const expired = {
      id: 'expired-linear',
      connectorId: 'linear',
      authType: 'oauth',
      connectedAt: '2026-07-26T10:00:00.000Z',
      updatedAt: '2026-07-26T10:00:00.000Z',
      source: 'oauth',
      name: 'Linear',
      needsReauthorization: true,
    };
    mockFetchDirectory.mockResolvedValue({ connectors: [expired], available: [] });
    mockStartOAuth.mockResolvedValue({
      authorizeUrl: 'https://linear.app/oauth/authorize?state=s',
      appReturn: true,
    });
    mockAuthorizeInApp.mockResolvedValue('connected');

    const first = render(<CloudConnectorsScreen />);
    expect(await first.findByText('Linear needs to be reconnected')).toBeTruthy();
    expect(first.getAllByTestId('connector-health-notice')).toHaveLength(1);

    await act(async () => {
      fireEvent.press(first.getByLabelText('Reconnect Linear'));
    });
    expect(mockStartOAuth).toHaveBeenCalledWith('linear');
    expect(mockAuthorizeInApp).toHaveBeenCalledWith('https://linear.app/oauth/authorize?state=s');
    await waitFor(() => expect(first.queryByTestId('connector-health-notice')).toBeNull());
    first.unmount();

    const again = render(<CloudConnectorsScreen />);
    await waitFor(() =>
      expect(again.getByLabelText('Linear. Authorization expired, reconnect')).toBeTruthy(),
    );
    expect(again.queryByTestId('connector-health-notice')).toBeNull();
  });

  it('announces a not-responding connection with no Reconnect, and Dismiss closes it', async () => {
    mockFetchDirectory.mockResolvedValue({
      connectors: [
        {
          id: 'quiet-cloudflare',
          connectorId: 'cloudflare',
          authType: 'oauth',
          connectedAt: '2026-07-26T10:00:00.000Z',
          updatedAt: '2026-07-26T10:00:00.000Z',
          source: 'oauth',
          name: 'Cloudflare',
          health: 'not-responding',
        },
      ],
      available: [],
    });
    const view = render(<CloudConnectorsScreen />);

    expect(await view.findByText('Cloudflare could not answer')).toBeTruthy();
    expect(view.queryByLabelText('Reconnect Cloudflare')).toBeNull();
    fireEvent.press(view.getByLabelText('Dismiss the notice about Cloudflare'));
    expect(view.queryByTestId('connector-health-notice')).toBeNull();
    expect(mockStartOAuth).not.toHaveBeenCalled();
  });

  it('words the health notices as web does and Try again checks the connection again', async () => {
    const { connectorOutcomeNotice } = require('@agiworkforce/cloud-contracts');
    const quietCloudflare = (health: 'not-responding' | 'connected') => ({
      connectors: [
        {
          id: 'retry-cloudflare',
          connectorId: 'cloudflare',
          authType: 'oauth',
          connectedAt: '2026-07-26T10:00:00.000Z',
          updatedAt: '2026-07-26T10:00:00.000Z',
          source: 'oauth',
          name: 'Cloudflare',
          health,
        },
        {
          id: 'retry-linear',
          connectorId: 'linear',
          authType: 'oauth',
          connectedAt: '2026-07-26T10:00:00.000Z',
          updatedAt: '2026-07-26T10:00:00.000Z',
          source: 'oauth',
          name: 'Linear',
          needsReauthorization: true,
        },
      ],
      available: [],
    });
    mockFetchDirectory.mockResolvedValueOnce(quietCloudflare('not-responding'));
    const view = render(<CloudConnectorsScreen />);

    const unavailable = connectorOutcomeNotice({
      connectorId: 'cloudflare',
      connectorLabel: 'Cloudflare',
      toolName: 'its last request',
      failure: 'unavailable',
    });
    const expired = connectorOutcomeNotice({
      connectorId: 'linear',
      connectorLabel: 'Linear',
      toolName: 'its last request',
      failure: 'authorization',
    });
    expect(await view.findByText(unavailable.title)).toBeTruthy();
    expect(view.getByText(unavailable.detail)).toBeTruthy();
    expect(view.getByText(expired.title)).toBeTruthy();
    expect(view.getByText(EXPIRED_SIGN_IN_NOTICE)).toBeTruthy();
    expect(view.queryByText(expired.detail)).toBeNull();
    expect(view.getByLabelText('Reconnect Linear')).toBeTruthy();
    expect(view.queryByText(/is not responding/)).toBeNull();
    expect(mockFetchDirectory).toHaveBeenCalledTimes(1);

    mockFetchDirectory.mockResolvedValueOnce(quietCloudflare('not-responding'));
    await act(async () => {
      fireEvent.press(view.getByLabelText('Try again Cloudflare'));
    });
    await waitFor(() => expect(mockFetchDirectory).toHaveBeenCalledTimes(2));
    expect(await view.findByText(unavailable.title)).toBeTruthy();

    mockFetchDirectory.mockResolvedValueOnce(quietCloudflare('connected'));
    await act(async () => {
      fireEvent.press(view.getByLabelText('Try again Cloudflare'));
    });
    await waitFor(() => expect(mockFetchDirectory).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(view.queryByText(unavailable.title)).toBeNull());
    expect(view.getAllByTestId('connector-health-notice')).toHaveLength(1);
    expect(mockStartOAuth).not.toHaveBeenCalled();
  });

  it('opens the detail route for a registry listing instead of connecting from the list', async () => {
    const { getByLabelText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(getByLabelText('Cloudflare, Cloudflare Labs. Not connected')).toBeTruthy(),
    );
    fireEvent.press(getByLabelText('Cloudflare, Cloudflare Labs. Not connected'));

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(app)/connectors/[id]',
      params: { id: 'cloudflare' },
    });
  });

  it('opens a connected connector detail from its row', async () => {
    const { getByLabelText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(getByLabelText(`Internal tools. Connected ${CONNECTED_AGO}`)).toBeTruthy(),
    );
    fireEvent.press(getByLabelText(`Internal tools. Connected ${CONNECTED_AGO}`));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(app)/connectors/[id]',
      params: { id: 'custom-ab12' },
    });
  });

  it('routes a registry connector saved as a custom connection to that connection', async () => {
    mockFetchDirectory.mockResolvedValue({
      connectors: [
        {
          ...CUSTOM_CONNECTION,
          connectorId: 'custom-cloudflare-9f',
          directoryId: 'cloudflare',
          name: 'Cloudflare',
        },
      ],
      available: [],
    });

    const { getAllByLabelText, getByLabelText } = render(<CloudConnectorsScreen />);

    await waitFor(() =>
      expect(
        getByLabelText(`Cloudflare, Cloudflare Labs. Connected ${CONNECTED_AGO}`),
      ).toBeTruthy(),
    );
    expect(getAllByLabelText(/^Cloudflare, Cloudflare Labs\./)).toHaveLength(1);
    fireEvent.press(getByLabelText(`Cloudflare, Cloudflare Labs. Connected ${CONNECTED_AGO}`));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(app)/connectors/[id]',
      params: { id: 'custom-cloudflare-9f' },
    });
  });

  it('sends the search to the connector directory after the debounce', async () => {
    const { getByLabelText } = render(<CloudConnectorsScreen />);
    await waitFor(() =>
      expect(getByLabelText('Cloudflare, Cloudflare Labs. Not connected')).toBeTruthy(),
    );
    expect(mockBrowseListings).toHaveBeenCalledTimes(1);
    mockBrowseListings.mockResolvedValue(page([LINEAR]));

    fireEvent.changeText(getByLabelText('Search connectors'), 'linear');

    expect(mockBrowseListings).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(mockBrowseListings).toHaveBeenLastCalledWith({
        search: 'linear',
        category: null,
        cursor: null,
      }),
    );
    await waitFor(() => expect(getByLabelText('Linear, Linear Orbit. Not connected')).toBeTruthy());
  });

  it('does not flash No connectors found while the directory is still loading', async () => {
    mockFetchDirectory.mockResolvedValue({ connectors: [], available: [] });
    let resolveListings!: (value: unknown) => void;
    mockBrowseListings.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveListings = resolve;
      }),
    );

    const { getByLabelText, getByText, queryByText } = render(<CloudConnectorsScreen />);
    expect(queryByText('No connectors found')).toBeNull();
    await waitFor(() => expect(mockFetchDirectory).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });

    expect(getByLabelText('Loading connectors')).toBeTruthy();
    expect(queryByText('No connectors found')).toBeNull();

    await act(async () => {
      resolveListings(page([]));
      await Promise.resolve();
    });

    await waitFor(() => expect(getByText('No connectors found')).toBeTruthy());
  });

  it('does not fetch connectors while signed out and routes to sign-in', () => {
    Object.assign(mockAuthState, { isClerkSignedIn: false, clerkUserId: null });

    const { getByLabelText, queryByText } = render(<CloudConnectorsScreen />);

    expect(getByLabelText('Sign in to AGI Cloud')).toBeTruthy();
    expect(queryByText('Cloudflare')).toBeNull();
    expect(mockFetchDirectory).not.toHaveBeenCalled();
    expect(mockBrowseListings).not.toHaveBeenCalled();
    fireEvent.press(getByLabelText('Sign in to AGI Cloud'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-connectors' },
    });
  });
});
