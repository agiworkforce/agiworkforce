import { Modal } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { render, fireEvent, screen, within } from '@testing-library/react-native';
import { AppLockOverlay } from '../src/features/auth/components/AppLockOverlay';
import { SecureStorageUnavailable } from '../src/features/auth/components/SecureStorageUnavailable';

/** The copy in the app's own window; the other one is in a window above any open sheet. */
const inApp = () => within(screen.getByTestId('app-lock-in-app'));

describe('AppLockOverlay', () => {
  it('covers the whole surface so the app behind it cannot be seen or touched', () => {
    render(<AppLockOverlay onUnlock={jest.fn()} />);
    const overlay = inApp().getByTestId('app-lock-overlay');
    const style = Object.assign({}, ...[overlay.props.style].flat(Infinity).filter(Boolean));

    expect(style.position).toBe('absolute');
    expect(style.top).toBe(0);
    expect(style.left).toBe(0);
    expect(style.right).toBe(0);
    expect(style.bottom).toBe(0);
    expect(style.backgroundColor).toBeTruthy();
    expect(overlay.props.accessibilityViewIsModal).toBe(true);
  });

  it("asks for status bar text in the lock's own theme, whatever page is behind it", () => {
    const { UNSAFE_getByType } = render(<AppLockOverlay onUnlock={jest.fn()} />);
    expect(UNSAFE_getByType(StatusBar).props.style).toBe('dark');
  });

  it('runs the unlock action from the button', () => {
    const onUnlock = jest.fn();
    const { UNSAFE_getByType } = render(<AppLockOverlay onUnlock={onUnlock} />);
    fireEvent.press(inApp().getByTestId('app-lock-unlock'));
    expect(onUnlock).toHaveBeenCalledTimes(1);
    fireEvent.press(within(UNSAFE_getByType(Modal)).getByTestId('app-lock-unlock'));
    expect(onUnlock).toHaveBeenCalledTimes(2);
  });

  it('offers a way out for a gate that can no longer be satisfied', () => {
    const onReset = jest.fn();
    render(<AppLockOverlay onUnlock={jest.fn()} onReset={onReset} />);
    fireEvent.press(inApp().getByTestId('app-lock-reset'));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it.each(['locked', 'cover'] as const)(
    'puts the %s surface in its own native window above any open modal',
    (variant) => {
      const onUnlock = jest.fn();
      const { UNSAFE_getByType } = render(<AppLockOverlay onUnlock={onUnlock} variant={variant} />);
      const window = UNSAFE_getByType(Modal);

      expect(window.props.visible).toBe(true);
      expect(window.props.transparent).toBe(true);
      expect(window.props.animationType).toBe('none');
      window.props.onRequestClose();
      expect(onUnlock).not.toHaveBeenCalled();
      expect(UNSAFE_getByType(Modal)).toBeTruthy();
    },
  );

  it.each([
    ['locked', 'app-lock-overlay'],
    ['cover', 'app-screen-cover'],
  ] as const)(
    'is in the app as well when %s, for an iPhone that opens no second window',
    (variant, testID) => {
      render(<AppLockOverlay onUnlock={jest.fn()} variant={variant} />);
      expect(inApp().getByTestId(testID, { includeHiddenElements: true })).toBeTruthy();
    },
  );

  it('shows no reset action on the background cover', () => {
    const { queryByTestId } = render(
      <AppLockOverlay onUnlock={jest.fn()} onReset={jest.fn()} variant="cover" />,
    );
    expect(queryByTestId('app-lock-reset')).toBeNull();
  });
});

describe('SecureStorageUnavailable', () => {
  it('states that nothing was deleted, leaks no exception text, and offers a retry', () => {
    const onRetry = jest.fn();
    const { getByText, getByTestId, queryByText } = render(
      <SecureStorageUnavailable onRetry={onRetry} />,
    );

    expect(getByText(/Nothing was deleted\. Unlock this device and try again\./)).toBeTruthy();
    expect(queryByText(/Exception|Error|\.swift/)).toBeNull();
    fireEvent.press(getByTestId('secure-storage-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
