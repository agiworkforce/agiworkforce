/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { MAX_AVATAR_BYTES } from '@agiworkforce/types';

const mockPush = jest.fn();
const mockSetProfileImage = jest.fn(async () => ({
  id: 'img_1',
  publicUrl: 'https://img.clerk.example/updated.jpg',
}));
const mockLaunchImageLibraryAsync = jest.fn();

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (selector: (state: { status: string }) => unknown) =>
    selector({ status: 'disconnected' }),
}));

const mockClerkState: {
  user: null | {
    id?: string;
    imageUrl?: string | null;
    fullName?: string | null;
    firstName?: string | null;
    username?: string | null;
    primaryEmailAddress?: { emailAddress: string } | null;
    setProfileImage?: typeof mockSetProfileImage;
  };
  isLoaded: boolean;
} = { user: null, isLoaded: true };

jest.mock('@clerk/expo', () => ({
  useUser: () => mockClerkState,
}));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchImageLibraryAsync(...args),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    navigate: jest.fn(),
    canGoBack: jest.fn(() => true),
    back: jest.fn(),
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
  const RN = require('react-native');
  const factory = (name: string) => {
    const Icon = (props: Record<string, unknown>) => <RN.View {...props} testID={`icon-${name}`} />;
    Icon.displayName = `Icon(${name})`;
    return Icon;
  };
  const cache = new Map<string, unknown>();
  return new Proxy(
    {},
    {
      get: (_target, name: string) => {
        if (name === '__esModule') return true;
        if (!cache.has(name)) cache.set(name, factory(name));
        return cache.get(name);
      },
    },
  );
});

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb: () => void) => cb()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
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
import AccountScreen from '../app/(app)/settings/account';
import ProfileScreen from '../app/(app)/profile';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useCloudSettingsStore } from '../stores/settings/cloudSettingsStore';
import { useLocalSettingsStore } from '../stores/settings/localSettingsStore';
import { useTierStore } from '../src/features/billing/store';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { api } from '../services/api';
import {
  activateCloudAccount,
  invalidateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const blankPersonalization = {
  fullName: '',
  nickname: '',
  occupation: '',
  instructions: '',
  style: 'default' as const,
  warmth: 50,
  enthusiasm: 50,
  headersLists: 50,
  emoji: 50,
};

function signInWithPhoto(imageUrl: string | null) {
  activateCloudAccount('user-1');
  useChatAppModeStore.setState({ appMode: 'cloud' });
  useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: 'user-1' });
  useWaitlistStore.setState({ cloudUnlocked: true });
  mockClerkState.user = {
    id: 'user-1',
    imageUrl,
    fullName: 'Ada Lovelace',
    firstName: 'Ada',
    username: null,
    primaryEmailAddress: { emailAddress: 'ada@example.com' },
    setProfileImage: mockSetProfileImage,
  };
  mockClerkState.isLoaded = true;
}

const ONE_PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('PAR-M43, profile photo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateCloudAccount();
    jest.spyOn(api, 'patch').mockResolvedValue({} as never);
    mockClerkState.user = null;
    mockClerkState.isLoaded = true;
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
    useWaitlistStore.setState({ cloudUnlocked: false });
    useLocalSettingsStore.setState({ personalization: blankPersonalization });
    useCloudSettingsStore.setState({
      personalization: blankPersonalization,
      settingsUpdatedAt: null,
    });
    useTierStore.setState({ tier: 'free', billingTier: 'free', billingStatus: 'none' } as never);
  });

  afterEach(() => jest.restoreAllMocks());

  it('renders the Clerk photo on the Account page when the account has one', () => {
    signInWithPhoto('https://img.clerk.example/ada.jpg');

    const { getByTestId } = render(<AccountScreen />);

    expect(getByTestId('settings-profile-avatar').props.source).toEqual({
      uri: 'https://img.clerk.example/ada.jpg',
    });
  });

  it('falls back to the initial when the account has no photo', () => {
    signInWithPhoto(null);

    const { getByTestId } = render(<AccountScreen />);

    const avatar = within(getByTestId('settings-profile-avatar'));
    expect(avatar.getByText('A')).toBeTruthy();
  });

  it('renders the same photo on the Profile screen instead of a grey letter tile', () => {
    signInWithPhoto('https://img.clerk.example/ada.jpg');

    const { getByTestId } = render(<ProfileScreen />);

    expect(getByTestId('profile-avatar').props.source).toEqual({
      uri: 'https://img.clerk.example/ada.jpg',
    });
  });

  it('drops the decorative trailing glyph from the Account header', () => {
    signInWithPhoto(null);

    const { getByLabelText } = render(<AccountScreen />);

    const header = within(getByLabelText('Edit profile'));
    expect(header.queryByTestId('icon-UserRound')).toBeNull();
    expect(header.getByText('Ada Lovelace')).toBeTruthy();
  });

  it('syncs a picked account photo to the profile read by web', async () => {
    signInWithPhoto(null);
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/pick.jpg', base64: ONE_PIXEL_PNG, mimeType: 'image/png' }],
    });

    const { getByLabelText } = render(<AccountScreen />);

    await act(async () => {
      fireEvent.press(getByLabelText('Change profile photo'));
    });

    await waitFor(() => expect(mockSetProfileImage).toHaveBeenCalledTimes(1));
    expect(mockSetProfileImage).toHaveBeenCalledWith({
      file: `data:image/png;base64,${ONE_PIXEL_PNG}`,
    });
    expect(api.patch).toHaveBeenCalledWith('/api/me', {
      avatar_url: 'https://img.clerk.example/updated.jpg',
    });
    expect(mockLaunchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ base64: true, allowsMultipleSelection: false }),
    );
  });

  it('reports a partial profile sync instead of claiming the photo is unchanged', async () => {
    signInWithPhoto(null);
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/pick.jpg', base64: ONE_PIXEL_PNG, mimeType: 'image/png' }],
    });
    jest.spyOn(api, 'patch').mockRejectedValueOnce(new Error('unavailable'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation();

    const { getByLabelText } = render(<AccountScreen />);
    await act(async () => fireEvent.press(getByLabelText('Change profile photo')));

    expect(mockSetProfileImage).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      'Photo may not have synced',
      expect.stringContaining("Couldn't sync your photo. Check your connection and try again."),
    );
  });

  it('does not patch the current account after the photo upload changes account', async () => {
    signInWithPhoto(null);
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/pick.jpg', base64: ONE_PIXEL_PNG, mimeType: 'image/png' }],
    });
    mockSetProfileImage.mockImplementationOnce(async () => {
      invalidateCloudAccount();
      activateCloudAccount('user-2');
      return { id: 'img_2', publicUrl: 'https://img.clerk.example/previous.jpg' };
    });

    const { getByLabelText } = render(<AccountScreen />);
    await act(async () => fireEvent.press(getByLabelText('Change profile photo')));

    expect(api.patch).not.toHaveBeenCalled();
  });

  it('uploads the photo without the place and camera written in it', async () => {
    signInWithPhoto(null);
    const ascii = (text: string) => Array.from(text, (character) => character.charCodeAt(0));
    const segment = (marker: number, payload: number[]) => [
      0xff,
      marker,
      0,
      payload.length + 2,
      ...payload,
    ];
    const photo = String.fromCharCode(
      0xff,
      0xd8,
      ...segment(0xe1, [...ascii('Exif'), 0, 0, ...ascii('MM GPS 37.46N Pixel')]),
      ...segment(0xc0, [8, 0, 1, 0, 1, 1, 0x11, 0]),
      ...segment(0xda, [1, 1, 0, 0, 0x3f, 0]),
      ...ascii('pixels'),
      0xff,
      0xd9,
    );
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/pick.jpg', base64: btoa(photo), mimeType: 'image/jpeg' }],
    });

    const { getByLabelText } = render(<AccountScreen />);
    await act(async () => fireEvent.press(getByLabelText('Change profile photo')));

    const sent = String(mockSetProfileImage.mock.calls[0]?.[0].file);
    expect(sent).toMatch(/^data:image\/jpeg;base64,/);
    const bytes = atob(sent.slice(sent.indexOf(',') + 1));
    expect(bytes).toContain('pixels');
    expect(bytes).not.toMatch(/Exif|GPS|Pixel/);
  });

  it('uploads nothing when the place and camera cannot be removed', async () => {
    signInWithPhoto(null);
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/pick.jpg', base64: 'QUJD', mimeType: 'image/jpeg' }],
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation();

    const { getByLabelText } = render(<AccountScreen />);
    await act(async () => fireEvent.press(getByLabelText('Change profile photo')));

    expect(mockSetProfileImage).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      'Photo unavailable',
      expect.stringContaining('location data'),
    );
  });

  it('writes nothing when the picker is cancelled', async () => {
    signInWithPhoto(null);
    mockLaunchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });

    const { getByLabelText } = render(<AccountScreen />);

    await act(async () => {
      fireEvent.press(getByLabelText('Change profile photo'));
    });

    expect(mockSetProfileImage).not.toHaveBeenCalled();
  });

  it('rejects an unsupported picked image before uploading it', async () => {
    signInWithPhoto(null);
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/pick.svg', base64: 'QUJD', mimeType: 'image/svg+xml' }],
    });

    const { getByLabelText } = render(<AccountScreen />);
    await act(async () => fireEvent.press(getByLabelText('Change profile photo')));

    expect(mockSetProfileImage).not.toHaveBeenCalled();
  });

  it('rejects a picked image over the shared avatar limit', async () => {
    signInWithPhoto(null);
    mockLaunchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///tmp/pick.jpg',
          base64: 'QUJD',
          mimeType: 'image/jpeg',
          fileSize: MAX_AVATAR_BYTES + 1,
        },
      ],
    });

    const { getByLabelText } = render(<AccountScreen />);
    await act(async () => fireEvent.press(getByLabelText('Change profile photo')));

    expect(mockSetProfileImage).not.toHaveBeenCalled();
  });

  it('hides the badge in Local mode, where no account owns the photo', () => {
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkSignedIn: true });
    mockClerkState.user = { imageUrl: null, setProfileImage: mockSetProfileImage };

    const { queryByLabelText, getByTestId } = render(<AccountScreen />);

    expect(queryByLabelText('Change profile photo')).toBeNull();
    expect(getByTestId('settings-profile-avatar')).toBeTruthy();
  });

  it('hides the badge for a signed-out Cloud session', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: false });
    mockClerkState.user = null;

    const { queryByLabelText } = render(<AccountScreen />);

    expect(queryByLabelText('Change profile photo')).toBeNull();
  });
});

describe('PAR-M44, Log Out placement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClerkState.user = null;
    mockClerkState.isLoaded = true;
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    useLocalSettingsStore.setState({ personalization: blankPersonalization });
    useCloudSettingsStore.setState({
      personalization: blankPersonalization,
      settingsUpdatedAt: null,
    });
    useTierStore.setState({ tier: 'free', billingTier: 'free', billingStatus: 'none' } as never);
  });

  it('is the last row on the screen, after Data controls', () => {
    const { getAllByRole } = render(<SettingsTabScreen />);

    const labels = getAllByRole('button')
      .map((node) => node.props.accessibilityLabel)
      .filter((label): label is string => typeof label === 'string');

    expect(labels[labels.length - 1]).toBe('Log out');
    expect(labels.indexOf('Log out')).toBeGreaterThan(labels.indexOf('Data controls'));
  });

  it('renders no chevron on the danger row', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    const logout = within(getByLabelText('Log out'));
    expect(logout.queryByTestId('icon-ChevronRight')).toBeNull();
    expect(logout.getByTestId('icon-LogOut')).toBeTruthy();
    const storage = within(getByLabelText('Storage'));
    expect(storage.getByTestId('icon-ChevronRight')).toBeTruthy();
  });

  it('stays put through the Clerk loading window instead of flickering', () => {
    mockClerkState.user = null;
    mockClerkState.isLoaded = false;

    const { getByLabelText, rerender } = render(<SettingsTabScreen />);
    expect(getByLabelText('Log out')).toBeTruthy();

    mockClerkState.user = {
      imageUrl: null,
      fullName: 'Ada Lovelace',
      primaryEmailAddress: { emailAddress: 'ada@example.com' },
      setProfileImage: mockSetProfileImage,
    };
    mockClerkState.isLoaded = true;
    rerender(<SettingsTabScreen />);

    expect(getByLabelText('Log out')).toBeTruthy();
  });

  it('is absent for a signed-out session', () => {
    useAuthStore.setState({ isClerkSignedIn: false });

    const { queryByLabelText } = render(<SettingsTabScreen />);

    expect(queryByLabelText('Log out')).toBeNull();
  });
});
