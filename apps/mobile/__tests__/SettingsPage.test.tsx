import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { Alert, ScrollView } from 'react-native';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockNavigate = jest.fn();
const mockBack = jest.fn();
const mockCanGoBack = jest.fn<boolean, []>();
let mockRemoteStatus = 'disconnected';
let mockRemoteDesktopName: string | null = null;
const mockClerkState: {
  user: null | {
    fullName?: string | null;
    firstName?: string | null;
    username?: string | null;
    primaryEmailAddress?: { emailAddress: string } | null;
  };
} = { user: null };

jest.mock('@clerk/expo', () => ({
  useUser: () => mockClerkState,
}));

jest.mock('@/lib/v1FeatureFlags', () => {
  const actual = jest.requireActual('@/lib/v1FeatureFlags');
  return { FEATURES: { ...actual.FEATURES } };
});

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (
    selector: (state: { status: string; desktopName: string | null }) => unknown,
  ) => selector({ status: mockRemoteStatus, desktopName: mockRemoteDesktopName }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    navigate: mockNavigate,
    canGoBack: mockCanGoBack,
    back: mockBack,
  }),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: '2.1.0',
      ios: { buildNumber: '42' },
    },
  },
}));

jest.mock('react-native-safe-area-context', () => {
  return {
    SafeAreaView: ({ children }: { children: unknown }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock('lucide-react-native', () => {
  const icons: Record<string, jest.Mock> = {};
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        icons[String(name)] ??= jest.fn().mockReturnValue(null);
        return icons[String(name)];
      },
    },
  );
});

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store, _name) => {
    if (store?.persist?.rehydrate) store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

import SettingsTabScreen from '../app/(app)/settings/index';
import { useSettingsStore } from '../stores/settingsStore';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useTierStore } from '../src/features/billing/store';
import { useAuthStore } from '../src/features/auth/store';
import {
  CLOUD_CHAT_POST_AUTH_INTENT,
  POST_AUTH_INTENT_PARAM,
} from '../src/features/auth/services/postAuthIntent';

const setRemoteFeatures = (enabled: boolean) => {
  const { FEATURES } = jest.requireMock('@/lib/v1FeatureFlags');
  FEATURES.companion = enabled;
  FEATURES.dispatch = enabled;
};

describe('Settings page', () => {
  afterEach(() => {
    setRemoteFeatures(false);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockCanGoBack.mockReturnValue(true);
    mockClerkState.user = null;
    useSettingsStore.setState({ themeMode: 'system', accentColor: 'neutral' });
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
    mockRemoteStatus = 'disconnected';
    mockRemoteDesktopName = null;
    useTierStore.setState({
      tier: 'free',
      billingTier: 'free',
      billingStatus: 'none',
      grantedCapabilities: [],
      isRefreshing: false,
      lastRefreshedAt: null,
    } as never);
    useWaitlistStore.setState({
      joined: false,
      email: undefined,
      country: undefined,
      rank: undefined,
      joinedAt: undefined,
      cloudUnlocked: false,
      inviteId: undefined,
      inviteCode: undefined,
      cloudUnlockedAt: undefined,
    });
  });

  it('renders the short settings list and none of the rows that moved below it', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    const { getByText, queryByText } = render(<SettingsTabScreen />);

    expect(getByText('Settings')).toBeTruthy();
    for (const label of [
      'Account',
      'Switch account',
      'Customize',
      'General',
      'Notifications',
      'Voice',
      'Safety',
      'Security and login',
      'Storage',
      'Data controls',
    ]) {
      expect(getByText(label)).toBeTruthy();
    }
    for (const label of [
      'Personalization',
      'Memory',
      'Capabilities',
      'Media',
      'Appearance',
      'Accent color',
      'Quick Access',
      'Time and focus',
      'Permissions',
      'Device Integrations',
      'Email',
      'Account details',
      'Age',
      'Usage',
      'Workspace',
      'Shared Links',
      'Archived Chats',
      'Reflect',
      'Connectors',
      'Privacy',
      'Help Center',
      'Export diagnostics',
      'About',
      'Safety & security',
      'Account Security',
      'Parental Controls',
      'Remote control',
      'Connections',
    ]) {
      expect({ label, drawn: queryByText(label) !== null }).toEqual({ label, drawn: false });
    }
    expect(queryByText(/byok/i)).toBeNull();
  });

  it('keeps each row label at its own width so a long value truncates instead of hiding it', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    const screen = render(<SettingsTabScreen />);
    const label = screen.getByTestId('settings-row-label-general');

    expect(label).toHaveStyle({ flexGrow: 1, flexShrink: 0 });
    expect(label).not.toHaveStyle({ flex: 1 });
  });

  it('keeps Remote control off the Settings list in both modes while Code settings link to it', () => {
    setRemoteFeatures(true);
    for (const mode of ['local', 'cloud'] as const) {
      useChatAppModeStore.setState({ appMode: mode });
      const screen = render(<SettingsTabScreen />);

      expect(screen.queryByText('Remote control')).toBeNull();
      expect(screen.queryByLabelText(/^Connections/)).toBeNull();
      screen.unmount();
    }
  });

  it('opens Storage from Settings with a return path to the same screen', () => {
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByLabelText('Storage'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(app)/settings/storage',
      params: { returnTo: '/(app)/settings' },
    });
  });

  it('does not duplicate the Skills catalog or expose an unbuilt Plugins setting', () => {
    const { queryByText } = render(<SettingsTabScreen />);
    expect(queryByText('Skills')).toBeNull();
    expect(queryByText('Plugins')).toBeNull();
    expect(queryByText('Restore purchases')).toBeNull();
  });

  it('does not use local personalization as the Cloud settings identity', () => {
    useSettingsStore.setState({
      personalization: {
        fullName: 'Siddhartha Local',
        nickname: 'Sid',
        occupation: 'Founder',
        instructions: '',
        warmth: 50,
        enthusiasm: 50,
        headersLists: 50,
        emoji: 50,
      },
    });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });

    const { getByLabelText, queryByText, getAllByLabelText } = render(<SettingsTabScreen />);

    expect(getByLabelText('Account. AGI Cloud')).toBeTruthy();
    expect(queryByText('Sid')).toBeNull();
    expect(queryByText('Founder')).toBeNull();
    expect(getAllByLabelText(/^Customize/)).toHaveLength(1);
  });

  it('shows the Clerk name and email on the first Cloud render without waiting for a reload', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    mockClerkState.user = {
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      primaryEmailAddress: { emailAddress: 'ada@example.com' },
    };

    const { getByLabelText, getByText } = render(<SettingsTabScreen />);

    expect(getByLabelText('Account. Ada Lovelace')).toBeTruthy();
    expect(getByLabelText('Switch account. ada@example.com')).toBeTruthy();
    expect(getByText('Log out')).toBeTruthy();
  });

  it('keeps Log Out reachable when Clerk holds a session that AGI Cloud could not verify', () => {
    useAuthStore.setState({ isClerkSignedIn: false });
    mockClerkState.user = { primaryEmailAddress: { emailAddress: 'ada@example.com' } };
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    const { getByText } = render(<SettingsTabScreen />);
    fireEvent.press(getByText('Log out'));

    expect(alertSpy).toHaveBeenCalledWith(
      'Log out',
      'Log out of ada@example.com on this device?',
      expect.any(Array),
    );
    alertSpy.mockRestore();
  });

  it('draws the sign-in state in one style on the two rows that need an account', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText, queryByText } = render(<SettingsTabScreen />);

    for (const label of ['Account', 'Security and login']) {
      expect(getByLabelText(`${label}. Sign in`)).toBeTruthy();
    }
    expect(queryByText('Log out')).toBeNull();
    expect(queryByText('Billing')).toBeNull();
  });

  it('does not route to sign-in again once the account is signed in', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText(/^Account\./));
    fireEvent.press(getByLabelText('Security and login'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/account');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/account-security');
    expect(mockPush).not.toHaveBeenCalledWith('/(auth)/login');
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('reaches the scope-agnostic Data controls screen from a single unduplicated row', () => {
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const { getAllByLabelText, getByLabelText } = render(<SettingsTabScreen />);

    expect(getAllByLabelText(/^Data controls/)).toHaveLength(1);
    fireEvent.press(getByLabelText('Data controls'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/data-controls');
  });

  it('routes a signed-out Cloud row tap to sign-in (public alpha, no invite or waitlist gate)', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Account. Sign in'));
    fireEvent.press(getByLabelText('Security and login. Sign in'));

    expect(mockPush).toHaveBeenNthCalledWith(1, {
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-settings-account' },
    });
    expect(mockPush).toHaveBeenNthCalledWith(2, {
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-account-security' },
    });
  });

  it('navigates to real local settings routes', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('General'));
    fireEvent.press(getByLabelText('Safety'));
    fireEvent.press(getByLabelText('Data controls'));
    fireEvent.press(getByLabelText(/^Customize/));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/general');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/safety-security');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/data-controls');
    expect(mockPush).toHaveBeenCalledWith('/(app)/customize');
  });

  it('closes settings back to the screen it was opened from', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Close settings'));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('closes to the chat tab only when there is no history to pop', () => {
    mockCanGoBack.mockReturnValue(false);
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Close settings'));

    expect(mockNavigate).toHaveBeenCalledWith('/(app)/(tabs)/chat');
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('keeps the close control outside the scrolling list so it cannot scroll away', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    const hostAncestors = (node: ReturnType<typeof getByLabelText>) => {
      const types: string[] = [];
      for (let current = node.parent; current; current = current.parent) {
        if (typeof current.type === 'string') types.push(current.type);
      }
      return types;
    };

    expect(hostAncestors(getByLabelText('General'))).toContain('RCTScrollView');
    expect(hostAncestors(getByLabelText('Close settings'))).not.toContain('RCTScrollView');
  });

  it('centres the Settings title in semibold as a header', () => {
    const { getByRole } = render(<SettingsTabScreen />);

    const title = getByRole('header', { name: 'Settings' });
    const style = Object.assign({}, ...[title.props.style].flat(Infinity).filter(Boolean));
    expect(style).toMatchObject({ textAlign: 'center', fontWeight: '600' });
  });

  it('keeps the native scroll indicator on the list', () => {
    const { UNSAFE_getByType } = render(<SettingsTabScreen />);

    expect(UNSAFE_getByType(ScrollView).props.showsVerticalScrollIndicator).not.toBe(false);
  });

  it('gives Safety and Security and login their own icons', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText } = render(<SettingsTabScreen />);
    const lucide = jest.requireMock('lucide-react-native');
    const usesIcon = (label: string, icon: unknown) =>
      getByLabelText(label).findAll((node) => node.type === icon).length > 0;

    expect(usesIcon('Safety', lucide.ShieldCheck)).toBe(true);
    expect(usesIcon('Security and login. Sign in', lucide.KeyRound)).toBe(true);
    expect(usesIcon('Security and login. Sign in', lucide.ShieldCheck)).toBe(false);
  });

  it('hints where a navigational row goes and what Log Out does', () => {
    mockClerkState.user = { primaryEmailAddress: { emailAddress: 'ada@example.com' } };
    const { getByLabelText } = render(<SettingsTabScreen />);

    expect(getByLabelText('General').props.accessibilityHint).toBe('Opens General');
    expect(getByLabelText(/^Customize/).props.accessibilityHint).toBe(
      'Personality, memory and more',
    );
    expect(getByLabelText('Log out').props.accessibilityHint).toBe('Signs you out on this device');
  });

  it('lists only this device in Local and adds the account in Cloud', () => {
    const local = render(<SettingsTabScreen />);

    expect(local.getByText('Profile')).toBeTruthy();
    expect(local.queryByText('Account')).toBeNull();
    expect(local.queryByText('Switch account')).toBeNull();
    expect(local.queryByText('Security and login')).toBeNull();
    expect(local.getByText('Customize')).toBeTruthy();
    local.unmount();

    useChatAppModeStore.setState({ appMode: 'cloud' });
    const cloud = render(<SettingsTabScreen />);

    expect(cloud.getByText('Account')).toBeTruthy();
    expect(cloud.getByText('Security and login')).toBeTruthy();
    expect(cloud.queryByText('Profile')).toBeNull();
  });

  it('switches the list between Local and Cloud once Cloud is unlocked', () => {
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByTestId('chat.mode-toggle.cloud'));

    expect(useChatAppModeStore.getState().appMode).toBe('cloud');
    expect(screen.getAllByText('Account').length).toBeGreaterThan(0);
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('chat.mode-toggle.local'));

    expect(useChatAppModeStore.getState().appMode).toBe('local');
    expect(screen.queryByText('Account')).toBeNull();
  });

  it('sends a signed-out Cloud tap to sign-in and keeps the Local list', () => {
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByTestId('chat.mode-toggle.cloud'));

    expect(useChatAppModeStore.getState().appMode).toBe('local');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { [POST_AUTH_INTENT_PARAM]: CLOUD_CHAT_POST_AUTH_INTENT },
    });
    expect(screen.queryByText('Account')).toBeNull();
  });

  it('keeps Log Out in the Local list while Clerk still holds a session', () => {
    mockClerkState.user = { primaryEmailAddress: { emailAddress: 'owner@example.com' } };
    const { getByText, queryByText } = render(<SettingsTabScreen />);

    expect(queryByText('Account')).toBeNull();
    expect(getByText('Log out')).toBeTruthy();
  });

  it('opens Customize in Local and in Cloud', () => {
    const local = render(<SettingsTabScreen />);
    fireEvent.press(local.getByLabelText(/^Customize/));
    local.unmount();

    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const cloud = render(<SettingsTabScreen />);
    fireEvent.press(cloud.getByLabelText(/^Customize/));

    expect(mockPush).toHaveBeenNthCalledWith(1, '/(app)/customize');
    expect(mockPush).toHaveBeenNthCalledWith(2, '/(app)/customize');
  });
});
