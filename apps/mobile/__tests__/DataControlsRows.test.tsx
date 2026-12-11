/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import DataControlsScreen from '@/src/features/settings/data-controls';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';

const mockPost = jest.fn();
const mockPush = jest.fn();
jest.mock('@/services/api', () => ({
  api: {
    get: jest.fn(),
    put: jest.fn(),
    post: (...a: unknown[]) => mockPost(...a),
    delete: jest.fn(),
  },
}));
jest.mock('@/services/dsarExport', () => ({ exportAllUserData: jest.fn() }));
jest.mock('@/src/features/settings/data-controls/localDataSnapshot', () => ({
  LocalExportAuthorityError: class LocalExportAuthorityError extends Error {},
  buildLocalDataExportSnapshot: jest.fn(() => ({})),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
    back: jest.fn(),
  }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    const { useEffect } = jest.requireActual<typeof import('react')>('react');
    useEffect(() => callback(), [callback]);
  },
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const RN = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: Record<string, unknown>) => (
      <RN.View {...props}>{children as React.ReactNode}</RN.View>
    ),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  const factory = (name: string) => (props: Record<string, unknown>) => (
    <RN.View testID={`icon-${name}`} {...props} />
  );
  return new Proxy(
    {},
    { get: (_t, name: string) => (name === '__esModule' ? true : factory(name)) },
  );
});

const labels = (screen: ReturnType<typeof render>) =>
  screen
    .getAllByRole('button')
    .map((node) => String(node.props.accessibilityLabel))
    .filter((label) => label !== 'Go back');

describe('Data controls rows that moved off the Settings home', () => {
  beforeEach(() => {
    mockPush.mockClear();
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true });
  });

  it('opens with Privacy, and Shared links only in Cloud', () => {
    const local = render(<DataControlsScreen />);
    expect(labels(local)[0]).toBe('Privacy');
    expect(local.queryByLabelText('Shared Links')).toBeNull();
    local.unmount();

    useChatAppModeStore.setState({ appMode: 'cloud' });
    const cloud = render(<DataControlsScreen />);
    expect(labels(cloud).slice(0, 2)).toEqual(['Privacy', 'Shared Links']);
  });

  it('opens Privacy in Local without any sign-in step', () => {
    const screen = render(<DataControlsScreen />);

    fireEvent.press(screen.getByLabelText('Privacy'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/cloud-privacy');
  });

  it('opens Shared Links when signed in to Cloud and asks for sign-in first when not', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const signedIn = render(<DataControlsScreen />);
    fireEvent.press(signedIn.getByLabelText('Shared Links'));
    expect(mockPush).toHaveBeenLastCalledWith('/(app)/settings/shared-links');
    signedIn.unmount();

    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
    const signedOut = render(<DataControlsScreen />);
    fireEvent.press(signedOut.getByLabelText('Shared Links'));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-shared-links' },
    });
  });

  it('has no Storage row, since Storage is its own Settings row', () => {
    const screen = render(<DataControlsScreen />);

    expect(screen.queryByLabelText('Storage')).toBeNull();
  });

  it('keeps Archived chats inside Data controls in Cloud, with the other Cloud-only chat actions', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const screen = render(<DataControlsScreen />);

    expect(screen.getByText('Chat history')).toBeTruthy();
    expect(screen.getByLabelText('Archive all cloud chats')).toBeTruthy();
    expect(screen.getByLabelText('Delete all cloud chats')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Archived chats'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/archived-chats');
  });

  it('shows no Cloud chat history block in Local, where Archived chats cannot be opened', () => {
    const screen = render(<DataControlsScreen />);

    expect(screen.queryByText('Chat history')).toBeNull();
    expect(screen.queryByLabelText('Archived chats')).toBeNull();
    expect(screen.queryByLabelText('Archive all cloud chats')).toBeNull();
    expect(screen.queryByLabelText('Delete all cloud chats')).toBeNull();
    expect(screen.getByLabelText('Delete all local chats')).toBeTruthy();
    expect(screen.getByLabelText('Sync local chats to AGI Cloud')).toBeTruthy();
    expect(screen.getByLabelText(/^Delete account/)).toBeTruthy();
  });

  it('is titled Data controls', () => {
    const screen = render(<DataControlsScreen />);

    expect(screen.getByText('Data controls')).toBeTruthy();
  });
});
