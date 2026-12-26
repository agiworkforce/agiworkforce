import { fireEvent, render } from '@testing-library/react-native';

let mockPathname = '/chat';
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  usePathname: () => mockPathname,
}));

import '@/src/i18n';
import { IdleAccountCover } from '@/src/features/auth/components/IdleAccountCover';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';

beforeEach(() => {
  mockPathname = '/chat';
  useChatAppModeStore.setState({ appMode: 'cloud' });
});

it('covers Cloud and offers another try and Local', () => {
  const onRetry = jest.fn();
  const screen = render(<IdleAccountCover failed onRetry={onRetry} />);

  expect(screen.getByText('We could not log you out yet')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Retry'));
  expect(onRetry).toHaveBeenCalledTimes(1);

  fireEvent.press(screen.getByText('Continue in Local'));
  expect(useChatAppModeStore.getState().appMode).toBe('local');
  expect(screen.queryByTestId('idle-account-cover')).toBeNull();
});

it.each(['/settings/cloud-account', '/settings/account-security', '/settings/account'])(
  'covers %s in Local as well, because it shows the account',
  (pathname) => {
    mockPathname = pathname;
    useChatAppModeStore.setState({ appMode: 'local' });
    const screen = render(<IdleAccountCover failed={false} onRetry={jest.fn()} />);

    expect(screen.getByText('Logging you out')).toBeOnTheScreen();
  },
);

it.each(['/chat', '/settings', '/settings/general'])('leaves %s open in Local', (pathname) => {
  mockPathname = pathname;
  useChatAppModeStore.setState({ appMode: 'local' });

  expect(render(<IdleAccountCover failed onRetry={jest.fn()} />).toJSON()).toBeNull();
});
