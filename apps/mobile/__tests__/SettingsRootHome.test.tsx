import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import type { AgeGateStatus } from '../src/features/auth/services/ageGate';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockOpenBrowserAsync = jest.fn();
let mockApiUrl = 'https://agiworkforce.com';
let mockAgeStatus: AgeGateStatus = 'required';

jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowserAsync(...args),
}));

jest.mock('@/lib/constants', () =>
  Object.defineProperty({ ...jest.requireActual('@/lib/constants') }, 'API_URL', {
    enumerable: true,
    get: () => mockApiUrl,
  }),
);

jest.mock('@clerk/expo', () => ({
  useUser: () => ({ user: null }),
}));

jest.mock('@/lib/v1FeatureFlags', () => {
  const actual = jest.requireActual('@/lib/v1FeatureFlags');
  return { FEATURES: { ...actual.FEATURES } };
});

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (
    selector: (state: { status: string; desktopName: string | null }) => unknown,
  ) => selector({ status: 'disconnected', desktopName: null }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
    back: mockBack,
  }),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '2.1.0', ios: { buildNumber: '42' } } },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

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
  rehydrateWhenMmkvReady: jest.fn(),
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

jest.mock('../src/features/settings/diagnostics', () => ({
  confirmMobileDiagnosticsShare: jest.fn(async () => false),
  shareMobileDiagnostics: jest.fn(async () => 'Diagnostics summary'),
}));

jest.mock('../src/features/auth/services/ageGate', () => ({
  ...jest.requireActual('../src/features/auth/services/ageGate'),
  ageGateStatus: () => mockAgeStatus,
}));

import {
  AccessibilityInfo,
  Alert,
  Dimensions,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { EMBEDDED_PAGE_PARAM, EMBEDDED_PAGE_PARAM_VALUE } from '@agiworkforce/types';
import SettingsTabScreen from '../src/features/settings';
import { READING_COLUMN_MAX_WIDTH } from '../src/shared/layout/contentColumn';
import { TextScaleBoundary } from '../src/shared/components/TextScaleBoundary';
import { ROW_LABEL_TEXT_SCALE_LIMIT } from '../src/ui/theme/tokens';
import { LARGEST_IOS_TEXT_SCALE, setTextScale } from '../test-utils/textScale';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useAuthStore } from '../src/features/auth/store';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { SUBSCRIPTION_SCREEN_TITLE } from '../src/features/settings/screenTitles';
import { FEEDBACK_SCREEN_TITLE } from '../src/features/feedback/presentation';
import * as diagnostics from '../src/features/settings/diagnostics';

function chooseInfoMenuItem(screen: ReturnType<typeof render>, key: string) {
  fireEvent.press(screen.getByLabelText('Help and information'));
  const menu = screen
    .UNSAFE_getAllByType(Modal)
    .find((modal) => modal.props.visible && modal.props.onDismiss);
  fireEvent.press(screen.getByTestId(`conversation-action-${key}`));
  act(() => menu?.props.onDismiss());
}

function signInToCloud() {
  useChatAppModeStore.setState({ appMode: 'cloud' });
  useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true });
  useWaitlistStore.setState({ cloudUnlocked: true });
}

describe('Settings home header', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'required';
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
  });

  it('puts Close on the left, the title in the middle and the help menu on the right', () => {
    const { toJSON } = render(<SettingsTabScreen />);
    const tree = JSON.stringify(toJSON());

    const close = tree.indexOf('"accessibilityLabel":"Close settings"');
    const title = tree.indexOf('"accessibilityRole":"header"');
    const info = tree.indexOf('"accessibilityLabel":"Help and information"');
    expect(close).toBeGreaterThan(-1);
    expect(title).toBeGreaterThan(close);
    expect(info).toBeGreaterThan(title);
  });

  it('opens a menu from the info button instead of the About page', () => {
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByLabelText('Help and information'));

    expect(mockPush).not.toHaveBeenCalled();
    const items = screen
      .getAllByTestId(/^conversation-action-(?!cancel)/)
      .map((node) => node.props.accessibilityLabel);
    expect(items).toEqual([
      'Help Center',
      'Privacy Center',
      'Terms of Service',
      'Privacy Policy',
      FEEDBACK_SCREEN_TITLE,
      'Export diagnostics',
      'About. v2.1.0',
    ]);
  });

  it('shows the version beside About and opens the About page without any account or network', () => {
    const screen = render(<SettingsTabScreen />);

    chooseInfoMenuItem(screen, 'about');

    expect(mockPush).toHaveBeenCalledWith('/(app)/about');
  });

  it('opens the in-app Privacy page from Privacy Center and Report a problem with a way back', () => {
    const screen = render(<SettingsTabScreen />);

    chooseInfoMenuItem(screen, 'privacy-center');
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/settings/cloud-privacy');

    chooseInfoMenuItem(screen, 'report-problem');
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(app)/feedback',
      params: { returnTo: '/(app)/settings' },
    });
  });

  it('keeps the confirm step before Export diagnostics shares anything', async () => {
    const screen = render(<SettingsTabScreen />);

    chooseInfoMenuItem(screen, 'export-diagnostics');
    await waitFor(() => expect(diagnostics.confirmMobileDiagnosticsShare).toHaveBeenCalledTimes(1));
    expect(diagnostics.shareMobileDiagnostics).not.toHaveBeenCalled();

    jest.mocked(diagnostics.confirmMobileDiagnosticsShare).mockResolvedValueOnce(true);
    chooseInfoMenuItem(screen, 'export-diagnostics');
    await waitFor(() => expect(diagnostics.shareMobileDiagnostics).toHaveBeenCalledTimes(1));
  });

  it('claims no export once the share sheet closes, because a cancelled share looks the same', async () => {
    jest.mocked(diagnostics.confirmMobileDiagnosticsShare).mockResolvedValueOnce(true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = render(<SettingsTabScreen />);

    chooseInfoMenuItem(screen, 'export-diagnostics');

    await waitFor(() => expect(diagnostics.shareMobileDiagnostics).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(alert).not.toHaveBeenCalledWith('Diagnostics exported', expect.anything());
    alert.mockRestore();
  });

  it('still says when the diagnostics bundle could not be prepared', async () => {
    jest.mocked(diagnostics.confirmMobileDiagnosticsShare).mockResolvedValueOnce(true);
    jest.mocked(diagnostics.shareMobileDiagnostics).mockRejectedValueOnce(new Error('disk full'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = render(<SettingsTabScreen />);

    chooseInfoMenuItem(screen, 'export-diagnostics');

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Diagnostics export failed',
        'Could not prepare the diagnostics bundle. Try again.',
      ),
    );
    alert.mockRestore();
  });

  it('draws Close and the help menu button as the same 44 point circles', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    for (const label of ['Close settings', 'Help and information']) {
      expect(getByLabelText(label)).toHaveStyle({ width: 44, height: 44, borderRadius: 22 });
    }
  });

  it('keeps Close going back through the history', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Close settings'));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe('Settings home Parental Controls', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'confirmed';
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
  });

  it('has no Parental Controls row in Local or Cloud', () => {
    const local = render(<SettingsTabScreen />);
    expect(local.queryByText('Parental Controls')).toBeNull();
    local.unmount();

    signInToCloud();
    const cloud = render(<SettingsTabScreen />);
    expect(cloud.queryByText('Parental Controls')).toBeNull();
  });
});

describe('Settings home Security and login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'required';
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
  });

  it('renames the Account Security row and keeps its route, value and sign-in redirect', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText, queryByText } = render(<SettingsTabScreen />);

    expect(queryByText('Account Security')).toBeNull();
    fireEvent.press(getByLabelText('Security and login. Sign in'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-account-security' },
    });
  });

  it('opens the account security screen once signed in', () => {
    signInToCloud();
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Security and login'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/account-security');
  });
});

describe('Settings home rows at large text sizes', () => {
  const startingScale = Dimensions.get('window').fontScale;
  const { ChevronRight } = jest.requireMock('lucide-react-native') as Record<string, unknown>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'required';
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
  });

  afterEach(() => setTextScale(startingScale));

  function renderAt(scale: number) {
    setTextScale(scale);
    return render(
      <TextScaleBoundary>
        <SettingsTabScreen />
      </TextScaleBoundary>,
    );
  }

  const chevronsIn = (node: ReturnType<ReturnType<typeof render>['getByLabelText']>) =>
    node.findAll((child) => child.type === ChevronRight);

  it('keeps the row name on one line beside its value at the default size', () => {
    const screen = renderAt(1);

    const label = screen.getByTestId('settings-row-label-security-login');
    expect(label.props.numberOfLines).toBe(1);
    expect(label.props.maxFontSizeMultiplier).toBeUndefined();
    expect(screen.queryByTestId('settings-row-text-security-login')).toBeNull();
    expect(chevronsIn(screen.getByLabelText('Security and login. Sign in'))).toHaveLength(1);
  });

  it('puts the value under a whole row name at the largest size and keeps the chevron', () => {
    const screen = renderAt(LARGEST_IOS_TEXT_SCALE);

    for (const key of ['security-login', 'customize', 'storage']) {
      const label = screen.getByTestId(`settings-row-label-${key}`);
      expect(label.props.numberOfLines).toBeUndefined();
      expect(label.props.maxFontSizeMultiplier).toBe(ROW_LABEL_TEXT_SCALE_LIMIT);
      expect(
        within(screen.getByTestId(`settings-row-text-${key}`)).getByTestId(label.props.testID),
      ).toBe(label);
    }
    const detail = screen.getByTestId('settings-row-detail-security-login');
    expect(within(detail).getByText('Sign in')).toBeTruthy();
    expect(chevronsIn(screen.getByLabelText('Security and login. Sign in'))).toHaveLength(1);
    expect(chevronsIn(screen.getByLabelText('Storage'))).toHaveLength(1);
  });
});

describe('Settings home search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'required';
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
  });

  const search = (screen: ReturnType<typeof render>, query: string) =>
    fireEvent.changeText(screen.getByLabelText('Search settings'), query);

  it('has a Search settings field at the top of the list', () => {
    const screen = render(<SettingsTabScreen />);

    expect(screen.getByPlaceholderText('Search settings')).toBeTruthy();
  });

  it('lists one row per page with the Settings section it sits in as the subtitle', () => {
    const screen = render(<SettingsTabScreen />);

    search(screen, 'voice');

    expect(screen.getAllByLabelText(/^Voice\. /)).toHaveLength(1);
    expect(screen.getByLabelText('Voice. Settings')).toBeTruthy();
    expect(screen.getByLabelText('Voice language. Settings')).toBeTruthy();
    expect(screen.queryByText('Storage')).toBeNull();
  });

  it('opens the page a result names', () => {
    const screen = render(<SettingsTabScreen />);

    search(screen, 'dark mode');
    fireEvent.press(screen.getByLabelText('Appearance. General'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/appearance');
  });

  it.each([
    ['dictation', 'Voice. Settings'],
    ['read aloud', 'Voice. Settings'],
    ['haptics', 'General. Settings'],
    ['theme', 'Appearance. General'],
    ['memory', 'Memory. Customize'],
    ['delete account', 'Data controls. Settings'],
    ['age', 'Age. Account'],
    ['permissions', 'Permissions. General'],
    ['safety', 'Safety. Settings'],
    ['safety & security', 'Safety. Settings'],
    ['sensitive', 'Safety. Settings'],
    ['app lock', 'Safety. Settings'],
    ['content filter', 'Safety. Settings'],
    ['accent', 'Accent color. General'],
    ['quick access', 'Quick Access. General'],
    ['help center', 'Help Center. Help'],
    ['export diagnostics', 'Export diagnostics. Help'],
  ])('finds the page for "%s"', (query, label) => {
    const screen = render(<SettingsTabScreen />);

    search(screen, query);

    expect(screen.getByLabelText(label)).toBeTruthy();
  });

  it('finds every row drawn on Settings home by its own name, in Local and in Cloud', () => {
    const modes: Array<[string, () => void]> = [
      ['Local', () => undefined],
      [
        'Cloud signed out',
        () => {
          useChatAppModeStore.setState({ appMode: 'cloud' });
          useWaitlistStore.setState({ cloudUnlocked: true });
        },
      ],
      ['Cloud signed in', signInToCloud],
    ];
    for (const [mode, arrange] of modes) {
      arrange();
      const screen = render(<SettingsTabScreen />);
      const labels = screen
        .getAllByTestId(/^settings-row-label-/)
        .filter((node) => node.props.testID !== 'settings-row-label-logout')
        .map((node) => String(node.props.children));
      expect(labels.length).toBeGreaterThanOrEqual(9);
      for (const label of labels) {
        search(screen, label);
        expect({ mode, label, found: screen.queryByText(/^No settings match/) === null }).toEqual({
          mode,
          label,
          found: true,
        });
      }
      screen.unmount();
      useChatAppModeStore.setState({ appMode: 'local' });
      useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
    }
  });

  it('opens a row that has no page of its own the way the row does', () => {
    signInToCloud();
    const screen = render(<SettingsTabScreen />);

    // The page was titled "Email" before mobile/VQ-9; a search for the old word still finds it
    // under Account, where it now sits as Account details.
    search(screen, 'email');
    fireEvent.press(screen.getByLabelText('Account details. Account'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/cloud-account');
  });

  it('does not list a page twice when a row and a destination share its route', () => {
    signInToCloud();
    const screen = render(<SettingsTabScreen />);

    search(screen, 'security');

    expect(screen.getAllByLabelText(/^Security and login\./)).toHaveLength(1);
    expect(screen.getAllByLabelText(/^Safety\./)).toHaveLength(1);
  });

  it('never offers Log Out as a search result', () => {
    signInToCloud();
    const screen = render(<SettingsTabScreen />);

    search(screen, 'log out');

    expect(screen.queryByLabelText(/^Log Out/)).toBeNull();
  });

  it('puts the page named age before pages that only contain the letters', () => {
    const screen = render(<SettingsTabScreen />);

    search(screen, 'age');

    const labels = screen
      .getAllByRole('button')
      .map((node) => node.props.accessibilityLabel as string | undefined)
      .filter(
        (label): label is string =>
          label !== undefined &&
          (label.endsWith('. Settings') ||
            label.endsWith('. General') ||
            label.endsWith('. Account')),
      );
    expect(labels[0]).toBe('Age. Account');
    expect(labels).toContain('General. Settings');
  });

  it('says Checking on a Cloud result while the sign-in state loads', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: false, isClerkSignedIn: false });
    const screen = render(<SettingsTabScreen />);

    search(screen, 'password');

    expect(screen.getByLabelText('Security and login. Settings. Checking…')).toBeTruthy();
  });

  it('keeps the field and its text usable at the largest text sizes', () => {
    const screen = render(<SettingsTabScreen />);
    const input = screen.getByLabelText('Search settings');

    expect(input.props.maxFontSizeMultiplier).toBe(2);
    expect(JSON.stringify(screen.toJSON())).not.toContain('"height":44,"borderRadius":14');
  });

  it('announces an empty result on iOS, where a live region is not read', () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const original = Platform.OS;
    Platform.OS = 'ios';
    try {
      const screen = render(<SettingsTabScreen />);
      search(screen, 'voice');
      expect(announce).not.toHaveBeenCalled();

      search(screen, 'zzqx');
      expect(announce).toHaveBeenCalledWith('No settings match "zzqx"');

      search(screen, 'zzqxy');
      expect(announce).toHaveBeenCalledTimes(1);
    } finally {
      Platform.OS = original;
      announce.mockRestore();
    }
  });

  it('says nothing matched, in the words the person typed', () => {
    const screen = render(<SettingsTabScreen />);

    search(screen, '  zzqx ');

    expect(screen.getByText('No settings match "zzqx"')).toBeTruthy();
    expect(screen.queryByText('General')).toBeNull();
  });

  it('restores the normal list when the field is cleared', () => {
    const screen = render(<SettingsTabScreen />);
    search(screen, 'voice');
    expect(screen.queryByText('Notifications')).toBeNull();

    fireEvent.press(screen.getByLabelText('Clear settings search'));

    expect(screen.getByText('Notifications')).toBeTruthy();
    expect(screen.getByLabelText('Search settings').props.value).toBe('');
    expect(screen.queryByLabelText('Clear settings search')).toBeNull();
  });

  it('never offers a page that needs Cloud while the app is in Local', () => {
    const screen = render(<SettingsTabScreen />);

    search(screen, 'password');

    expect(screen.getByText('No settings match "password"')).toBeTruthy();
    expect(screen.queryByLabelText(/^Security and login/)).toBeNull();
  });

  it('offers Cloud pages in Cloud and sends a signed-out tap to sign-in first', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const screen = render(<SettingsTabScreen />);

    search(screen, 'password');
    fireEvent.press(screen.getByLabelText('Security and login. Settings. Sign in'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-account-security' },
    });
  });

  it('opens a Cloud page directly once signed in', () => {
    signInToCloud();
    const screen = render(<SettingsTabScreen />);

    search(screen, 'password');
    fireEvent.press(screen.getByLabelText('Security and login. Settings'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/account-security');
  });

  it('leads a search for plan to the plan page and names no price', () => {
    signInToCloud();
    const screen = render(<SettingsTabScreen />);

    search(screen, 'plan');

    expect(screen.getByLabelText(`${SUBSCRIPTION_SCREEN_TITLE}. Account`)).toBeTruthy();
    expect(screen.queryByText(/\$|price|upgrade|buy|purchase/i)).toBeNull();
  });
});

describe('Settings home Help Center', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'required';
    mockOpenBrowserAsync.mockResolvedValue({ type: 'dismiss' });
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
  });

  afterEach(() => {
    mockApiUrl = 'https://agiworkforce.com';
  });

  it.each([
    ['help-center', '/help', 'https://staging.agiworkforce.com'],
    ['terms-of-service', '/terms', 'https://staging.agiworkforce.com'],
    ['privacy-policy', '/privacy', 'https://staging.agiworkforce.com'],
    ['help-center', '/help', 'http://localhost:3000'],
  ])(
    'opens %s at %s on the web origin the app is configured for (%s), marked as the phone app',
    async (key, path, origin) => {
      mockApiUrl = origin;
      const screen = render(<SettingsTabScreen />);

      chooseInfoMenuItem(screen, key);

      await waitFor(() => expect(mockOpenBrowserAsync).toHaveBeenCalledTimes(1));
      const opened = new URL(String(mockOpenBrowserAsync.mock.calls[0]?.[0]));
      expect(opened.origin).toBe(origin);
      expect(opened.pathname).toBe(path);
      expect(opened.searchParams.getAll(EMBEDDED_PAGE_PARAM)).toEqual([EMBEDDED_PAGE_PARAM_VALUE]);
    },
  );

  it('says the link could not open when no browser on the phone opens it', async () => {
    mockOpenBrowserAsync.mockRejectedValue(new Error('No browser'));
    const openURL = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No browser'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = render(<SettingsTabScreen />);

    chooseInfoMenuItem(screen, 'help-center');

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Error',
        'Could not open the link. Please try again.',
        undefined,
        { cancelable: true },
      ),
    );
    expect(mockOpenBrowserAsync).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledTimes(1);
    openURL.mockRestore();
    alert.mockRestore();
  });

  it('finds Help Center in search and opens it the same way', async () => {
    const screen = render(<SettingsTabScreen />);
    fireEvent.changeText(screen.getByLabelText('Search settings'), 'help center');

    fireEvent.press(screen.getByLabelText('Help Center. Help'));

    await waitFor(() => expect(mockOpenBrowserAsync).toHaveBeenCalledTimes(1));
  });
});

describe('Settings home on a tablet', () => {
  const startingWindow = Dimensions.get('window');
  const startingScreen = Dimensions.get('screen');

  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'required';
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
  });

  afterEach(() => {
    act(() => {
      Dimensions.set({ window: startingWindow, screen: startingScreen });
    });
  });

  it.each([402, 820, 1032, 1376])('holds the list in a 720 point column at %i points', (width) => {
    act(() => {
      Dimensions.set({
        window: { ...startingWindow, width, height: 1376 },
        screen: { ...startingScreen, width, height: 1376 },
      });
    });
    const { UNSAFE_getByType } = render(<SettingsTabScreen />);

    const content = StyleSheet.flatten(UNSAFE_getByType(ScrollView).props.contentContainerStyle);

    expect(content).toMatchObject({
      width: '100%',
      maxWidth: READING_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
      paddingHorizontal: 16,
    });
  });
});
