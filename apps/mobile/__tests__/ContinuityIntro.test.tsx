/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockGetBoolean = jest.fn();
const mockSet = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const Icon = () => <View />;
  return { Bell: Icon, MessageCircle: Icon, MonitorSmartphone: Icon, X: Icon };
});

jest.mock('../lib/mmkv', () => ({
  storage: {
    getBoolean: (key: string) => mockGetBoolean(key),
    getString: jest.fn().mockReturnValue(undefined),
    set: (key: string, value: boolean) => mockSet(key, value),
  },
  whenMmkvReady: jest.fn((callback) => callback()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

import { ContinuityIntro, openContinuityIntro } from '../src/features/continuity';
import {
  acknowledgeContinuityOnboarding,
  hasAcknowledgedContinuityOnboarding,
  useContinuityIntroRequest,
} from '../src/features/continuity/continuity-onboarding';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useTierStore } from '../src/features/billing/store';
import {
  __resetPromptQueueForTests,
  holdPrompts,
  markAccountSetUpThisSession,
  usePromptTurn,
} from '../src/features/onboarding/promptCoordinator';
import { sitsInColumn } from '../test-utils/sheetColumn';

const PLAN_REFRESHED_AT = '2026-11-14T00:00:00.000Z';
const ACKNOWLEDGED = ['continuity-onboarding:v1:user-1', true] as const;
const TITLE = 'Start a task, then step away';

async function renderIntro() {
  const screen = render(<ContinuityIntro />);
  await act(async () => Promise.resolve());
  return screen;
}

describe('the introduction to tasks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetPromptQueueForTests();
    mockGetBoolean.mockReturnValue(false);
    useContinuityIntroRequest.setState({ requested: false });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: 'user-1' });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useTierStore.setState({ tier: 'premium', lastRefreshedAt: PLAN_REFRESHED_AT });
  });

  it('stores that an account has seen it under that account', () => {
    acknowledgeContinuityOnboarding('user/one');
    expect(mockSet).toHaveBeenCalledWith('continuity-onboarding:v1:user%2Fone', true);

    mockGetBoolean.mockReturnValue(true);
    expect(hasAcknowledgedContinuityOnboarding('user/one')).toBe(true);
    expect(mockGetBoolean).toHaveBeenCalledWith('continuity-onboarding:v1:user%2Fone');
  });

  describe('introducing itself', () => {
    it('opens over the current screen, without going anywhere', async () => {
      const screen = await renderIntro();
      expect(screen.getByRole('header', { name: TITLE })).toBeTruthy();
      expect(mockPush).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('waits while a sheet or the keyboard holds the prompts', async () => {
      const release = holdPrompts('sheet:test');
      const screen = await renderIntro();
      expect(screen.queryByText(TITLE)).toBeNull();
      act(() => release());
      expect(screen.getByText(TITLE)).toBeTruthy();
    });

    it('waits for the plan, then opens once the plan includes tasks', async () => {
      useTierStore.setState({ tier: 'premium', lastRefreshedAt: null });
      const screen = await renderIntro();
      expect(screen.queryByText(TITLE)).toBeNull();
      act(() => useTierStore.setState({ lastRefreshedAt: PLAN_REFRESHED_AT }));
      await waitFor(() => expect(screen.getByText(TITLE)).toBeTruthy());
    });

    it.each([
      ['in the session the account signed in', () => markAccountSetUpThisSession()],
      ['to a plan without tasks', () => useTierStore.setState({ tier: 'free' })],
      ['in Local Mode', () => useChatAppModeStore.setState({ appMode: 'local' })],
      ['to an account that has seen it', () => mockGetBoolean.mockReturnValue(true)],
      [
        'to someone who is signed out',
        () => useAuthStore.setState({ isClerkSignedIn: false, clerkUserId: null }),
      ],
    ])('stays away %s', async (_when, arrange) => {
      arrange();
      const screen = await renderIntro();
      expect(screen.queryByText(TITLE)).toBeNull();
    });

    it.each(['continuity-intro-close', 'continuity-intro-scrim'])(
      'is put away for good by %s',
      async (control) => {
        const screen = await renderIntro();
        fireEvent.press(screen.getByTestId(control, { includeHiddenElements: true }));
        expect(mockSet).toHaveBeenCalledWith(...ACKNOWLEDGED);
        expect(screen.queryByText(TITLE)).toBeNull();
        screen.rerender(<ContinuityIntro />);
        expect(screen.queryByText(TITLE)).toBeNull();
      },
    );
  });

  describe('what it says and does', () => {
    it('explains a task in three points, each read out as one', async () => {
      const screen = await renderIntro();
      for (const point of [/^Ask in any chat\. /, /^Get told when it’s ready\. /, /^Open it any/]) {
        expect(screen.getByLabelText(point)).toBeTruthy();
      }
      expect(screen.queryByText(/beta|phone/i)).toBeNull();
    });

    it('starts an ordinary chat in AGI Cloud', async () => {
      useChatAppModeStore.setState({ appMode: 'local' });
      const screen = await renderIntro();
      act(() => openContinuityIntro());
      fireEvent.press(screen.getByLabelText('Start a chat in AGI Cloud'));
      expect(mockSet).toHaveBeenCalledWith(...ACKNOWLEDGED);
      expect(useChatAppModeStore.getState().appMode).toBe('cloud');
      expect(mockReplace).toHaveBeenCalledWith('/(app)/(tabs)/chat');
      expect(screen.queryByText(TITLE)).toBeNull();
    });

    it('stops at the reading column on a wide window', async () => {
      const screen = await renderIntro();
      expect(sitsInColumn(screen.getByTestId('continuity-intro-sheet'), 'reading')).toBe(true);
    });
  });

  describe('opened again from Settings', () => {
    it('opens for an account that has seen it', async () => {
      mockGetBoolean.mockReturnValue(true);
      const screen = await renderIntro();
      expect(screen.queryByText(TITLE)).toBeNull();
      act(() => openContinuityIntro());
      expect(screen.getByText(TITLE)).toBeTruthy();
      fireEvent.press(screen.getByTestId('continuity-intro-close'));
      expect(screen.queryByText(TITLE)).toBeNull();
    });

    it('keeps the app’s own offers back while it is open', async () => {
      mockGetBoolean.mockReturnValue(true);
      function OtherOffer() {
        const { Text } = require('react-native');
        return usePromptTurn('app-lock-offer', true) ? <Text>other offer</Text> : null;
      }
      act(() => openContinuityIntro());
      const screen = render(
        <>
          <ContinuityIntro />
          <OtherOffer />
        </>,
      );
      expect(screen.queryByText('other offer')).toBeNull();
      act(() => useContinuityIntroRequest.getState().setRequested(false));
      await waitFor(() => expect(screen.getByText('other offer')).toBeTruthy());
    });

    it('says tasks are not in the plan, with no purchase step, on a plan without them', async () => {
      useTierStore.setState({ tier: 'free' });
      const screen = await renderIntro();
      act(() => openContinuityIntro());
      expect(screen.getByText('Multi-step tasks aren’t included in your plan.')).toBeTruthy();
      expect(screen.queryByTestId('continuity-intro-start')).toBeNull();
      expect(screen.queryByText(/upgrade/i)).toBeNull();
      fireEvent.press(screen.getByTestId('continuity-intro-done'));
      expect(screen.queryByText(TITLE)).toBeNull();
    });

    it('sends someone who is signed out to sign in and records nothing', async () => {
      useAuthStore.setState({ isClerkSignedIn: false, clerkUserId: null });
      const screen = await renderIntro();
      act(() => openContinuityIntro());
      fireEvent.press(screen.getByTestId('continuity-intro-start'));
      expect(mockSet).not.toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(auth)/login',
        params: { postAuthIntent: 'cloud-chat' },
      });
      expect(screen.queryByText(TITLE)).toBeNull();
    });
  });
});
