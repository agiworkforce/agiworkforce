import { Platform, StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockOpenWebAccountPage = jest.fn();
const mockFetchRequirement = jest.fn();
let mockPathname = '/';

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    back: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    canGoBack: jest.fn(() => true),
  }),
  usePathname: () => mockPathname,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@/lib/mmkv', () => ({
  whenMmkvReady: jest.fn((callback: () => void) => callback()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: { getItem: jest.fn(() => null), setItem: jest.fn(), removeItem: jest.fn() },
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
}));
jest.mock('@/src/platform/webContentPage', () => ({
  openWebAccountPage: (...args: unknown[]) => mockOpenWebAccountPage(...args),
}));
jest.mock('@/src/features/settings/account-security/service', () => ({
  WEB_SECURITY_URL: 'https://example.test/settings/security',
  fetchWorkspaceMfaRequirement: (...args: unknown[]) => mockFetchRequirement(...args),
}));

import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { WEB_SECURITY_URL } from '@/src/features/settings/account-security/service';
import { WorkspaceMfaBanner } from '@/src/features/settings/account-security/WorkspaceMfaBanner';
import { usePublishPinnedSidebarWidth } from '@/src/shared/layout/pinnedSidebar';

describe('workspace two-factor banner', () => {
  let platform: jest.ReplaceProperty<'OS', typeof Platform.OS> | null = null;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = '/';
    mockFetchRequirement.mockResolvedValue(true);
    mockOpenWebAccountPage.mockResolvedValue(true);
    useAuthStore.setState({ isClerkSignedIn: true });
    useChatAppModeStore.setState({ appMode: 'cloud' });
  });

  afterEach(() => {
    platform?.restore();
    platform = null;
  });

  it('opens the native account security screen on iOS', async () => {
    platform = jest.replaceProperty(Platform, 'OS', 'ios');
    const screen = render(<WorkspaceMfaBanner />);

    fireEvent.press(await screen.findByText('Turn on'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/account-security');
    expect(mockOpenWebAccountPage).not.toHaveBeenCalled();
  });

  it('centres on the page beside a pinned sidebar and on the window without one', async () => {
    function PinnedSidebar({ width }: { width: number }) {
      usePublishPinnedSidebarWidth(width);
      return null;
    }
    const tree = (pinned: boolean) => (
      <>
        {pinned ? <PinnedSidebar width={280} /> : null}
        <WorkspaceMfaBanner />
      </>
    );
    const screen = render(tree(true));
    await screen.findByText('Turn on');
    const overlay = () =>
      StyleSheet.flatten(screen.getByTestId('workspace-mfa-overlay').props.style);
    expect(overlay()).toMatchObject({ start: 12 + 280, end: 12 });

    screen.rerender(tree(false));
    expect(overlay()).toMatchObject({ start: 12, end: 12 });
  });

  it('offers nothing to press on iOS while Account security is already open', async () => {
    platform = jest.replaceProperty(Platform, 'OS', 'ios');
    mockPathname = '/settings/account-security';
    const screen = render(<WorkspaceMfaBanner />);

    expect(await screen.findByText(/requires two-factor authentication/)).toBeTruthy();
    expect(screen.queryByText('Turn on')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('keeps opening the web security page on Android', async () => {
    platform = jest.replaceProperty(Platform, 'OS', 'android');
    const screen = render(<WorkspaceMfaBanner />);

    fireEvent.press(await screen.findByText('Turn on'));

    expect(mockOpenWebAccountPage).toHaveBeenCalledWith(WEB_SECURITY_URL);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
