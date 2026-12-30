/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockHasHardware = jest.fn();
const mockIsEnrolled = jest.fn();
const mockAuthenticate = jest.fn();
const mockSetEnabled = jest.fn();
const mockMarkPrompted = jest.fn();
let mockOwnerId = 'account-a';
let mockAuthState = { isClerkSignedIn: true, clerkUserId: 'account-a' };
let mockCloudUnlocked = true;
let mockBiometricState = { hydrated: true, enabled: false, prompted: false };

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: (...args: unknown[]) => mockHasHardware(...args),
  isEnrolledAsync: (...args: unknown[]) => mockIsEnrolled(...args),
  authenticateAsync: (...args: unknown[]) => mockAuthenticate(...args),
}));
jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof mockAuthState) => unknown) => selector(mockAuthState),
    { getState: () => mockAuthState },
  ),
}));
jest.mock('@/src/features/waitlist/store', () => ({
  useWaitlistStore: Object.assign(
    (selector: (state: { cloudUnlocked: boolean }) => unknown) =>
      selector({ cloudUnlocked: mockCloudUnlocked }),
    { getState: () => ({ cloudUnlocked: mockCloudUnlocked }) },
  ),
}));
jest.mock('@/lib/biometricFlagStore', () => ({
  useBiometricFlag: Object.assign(
    (selector: (state: typeof mockBiometricState) => unknown) => selector(mockBiometricState),
    { getState: () => ({ setEnabled: mockSetEnabled, markPrompted: mockMarkPrompted }) },
  ),
}));
jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  captureCloudAccountEpoch: () => ({ ownerId: mockOwnerId, epoch: 1 }),
  isCloudAccountEpochCurrent: (account: { ownerId: string } | null) =>
    account !== null && account.ownerId === mockOwnerId,
}));
jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  return { X: () => <RN.View /> };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

import { sitsInColumn } from '../test-utils/sheetColumn';
import { AppLockOffer } from '@/src/features/auth/components/AppLockOffer';
import {
  __resetPromptQueueForTests,
  holdPrompts,
  markAccountSetUpThisSession,
} from '@/src/features/onboarding/promptCoordinator';

beforeEach(() => {
  jest.clearAllMocks();
  mockOwnerId = 'account-a';
  mockAuthState = { isClerkSignedIn: true, clerkUserId: 'account-a' };
  mockCloudUnlocked = true;
  mockBiometricState = { hydrated: true, enabled: false, prompted: false };
  __resetPromptQueueForTests();
  mockHasHardware.mockResolvedValue(true);
  mockIsEnrolled.mockResolvedValue(true);
  mockAuthenticate.mockResolvedValue({ success: true });
  mockSetEnabled.mockResolvedValue(undefined);
  mockMarkPrompted.mockResolvedValue(undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('App Lock offer', () => {
  it('does not appear before Cloud access or on devices without enrolled authentication', async () => {
    mockCloudUnlocked = false;
    const locked = render(<AppLockOffer />);
    expect(mockHasHardware).not.toHaveBeenCalled();
    expect(locked.queryByLabelText('Turn on App Lock')).toBeNull();
    locked.unmount();

    mockCloudUnlocked = true;
    mockIsEnrolled.mockResolvedValue(false);
    const unenrolled = render(<AppLockOffer />);
    await waitFor(() => expect(mockIsEnrolled).toHaveBeenCalled());
    expect(unenrolled.queryByLabelText('Turn on App Lock')).toBeNull();
  });

  it('takes no answer from a touch beside the sheet, because a refusal is kept', async () => {
    const screen = render(<AppLockOffer />);
    await screen.findByLabelText('Turn on App Lock');
    fireEvent.press(screen.getByTestId('app-lock-offer-scrim', { includeHiddenElements: true }));

    expect(screen.getByLabelText('Turn on App Lock')).toBeTruthy();
    expect(mockMarkPrompted).not.toHaveBeenCalled();
  });

  it('is a sheet that stops at the reading column', async () => {
    const screen = render(<AppLockOffer />);
    expect(sitsInColumn(await screen.findByTestId('app-lock-offer-sheet'), 'reading')).toBe(true);
  });

  describe.each([
    ['ios', 'Use Face ID, Touch ID, or your device passcode when opening AGI.'],
    ['android', 'Use your fingerprint, face unlock, or screen lock when opening AGI.'],
  ] as const)('wording on %s', (os, wording) => {
    let platform: jest.ReplaceProperty<'OS', typeof Platform.OS>;

    beforeEach(() => {
      platform = jest.replaceProperty(Platform, 'OS', os);
    });

    afterEach(() => {
      platform.restore();
    });

    it('names the biometrics the platform has', async () => {
      const screen = render(<AppLockOffer />);

      expect(await screen.findByText(wording)).toBeTruthy();
      if (os === 'android') expect(screen.queryByText(/Face ID|Touch ID|passcode/)).toBeNull();
    });
  });

  it('is not offered in the app session the account was set up in', async () => {
    markAccountSetUpThisSession();
    const screen = render(<AppLockOffer />);
    await waitFor(() => expect(mockIsEnrolled).toHaveBeenCalled());
    expect(screen.queryByLabelText('Turn on App Lock')).toBeNull();
  });

  it('waits while a sheet, the keyboard or another question is open', async () => {
    const release = holdPrompts('sheet');
    const screen = render(<AppLockOffer />);
    await waitFor(() => expect(mockIsEnrolled).toHaveBeenCalled());
    expect(screen.queryByLabelText('Turn on App Lock')).toBeNull();

    act(() => release());
    expect(await screen.findByLabelText('Turn on App Lock')).toBeTruthy();
  });

  it.each(['Skip for now', 'Close'])('saves %s without enabling or authenticating', async (way) => {
    const screen = render(<AppLockOffer />);
    await screen.findByLabelText('Turn on App Lock');
    fireEvent.press(
      way === 'Close' ? screen.getByTestId('app-lock-offer-close') : screen.getByLabelText(way),
    );
    await waitFor(() => expect(mockMarkPrompted).toHaveBeenCalledTimes(1));
    expect(mockAuthenticate).not.toHaveBeenCalled();
    expect(mockSetEnabled).not.toHaveBeenCalled();
  });

  it('enables only after successful device authentication', async () => {
    const screen = render(<AppLockOffer />);
    fireEvent.press(await screen.findByLabelText('Turn on App Lock'));
    await waitFor(() => expect(mockSetEnabled).toHaveBeenCalledWith(true));
    expect(mockAuthenticate).toHaveBeenCalledWith(
      expect.objectContaining({ promptMessage: 'Turn On AGI App Lock' }),
    );
    expect(mockMarkPrompted).toHaveBeenCalledTimes(1);
  });

  it('does not enable for a different account while authentication is in flight', async () => {
    let resolveAuthentication!: (result: { success: boolean }) => void;
    mockAuthenticate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAuthentication = resolve;
        }),
    );
    const screen = render(<AppLockOffer />);
    fireEvent.press(await screen.findByLabelText('Turn on App Lock'));
    mockOwnerId = 'account-b';
    mockAuthState = { isClerkSignedIn: true, clerkUserId: 'account-b' };
    await act(async () => resolveAuthentication({ success: true }));

    expect(mockSetEnabled).not.toHaveBeenCalled();
    expect(mockMarkPrompted).not.toHaveBeenCalled();
  });
});
