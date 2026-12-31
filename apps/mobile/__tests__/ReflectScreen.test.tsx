/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { RefreshControl, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockFetch = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    canGoBack: () => false,
    back: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
  }),
}));

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'View' }));
jest.mock('@/components/ui/Card', () => ({
  Card: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const Icon = () => <View />;
  return { ArrowLeft: Icon, AlertCircle: Icon, Brain: Icon };
});
jest.mock('@/src/ui/theme', () => {
  const tokens = jest.requireActual('@/src/ui/theme/tokens');
  return {
    useTheme: () => ({ colors: tokens.lightColors, statusBarStyle: 'dark' }),
    useThemeColors: () => tokens.lightColors,
  };
});
jest.mock('@/src/features/auth/store', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand');
  return {
    useAuthStore: create(() => ({ isClerkLoaded: true, isClerkSignedIn: true })),
  };
});
jest.mock('@/src/features/chat/store/appModeStore', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand');
  return { useChatAppModeStore: create(() => ({ appMode: 'cloud', setAppMode: jest.fn() })) };
});
jest.mock('@/src/features/settings/Common', () => ({
  CloudAccountRequired: () => null,
  CloudSyncBlockedBanner: () => null,
}));
jest.mock('@/src/features/reflect', () => {
  class ReflectMemoryRequiredError extends Error {}
  return {
    REFLECT_RANGES: [
      { value: '30d', label: '30 days' },
      { value: '90d', label: '3 months' },
    ],
    ReflectMemoryRequiredError,
    fetchReflectRecap: (...args: unknown[]) => mockFetch(...args),
  };
});

import { ReflectMemoryRequiredError, type ReflectRecap } from '@/src/features/reflect';
import ReflectScreen from '../app/(app)/settings/reflect';

type Call = {
  range: string;
  signal: AbortSignal | undefined;
  reject: (error: unknown) => void;
};

describe('Reflect header', () => {
  it('titles the page with the shared centred settings header', () => {
    mockFetch.mockReset();
    mockFetch.mockReturnValue(new Promise(() => undefined));
    const screen = render(<ReflectScreen />);

    const header = screen.getByRole('header', { name: 'Reflect' });
    expect(StyleSheet.flatten(header.props.style)).toMatchObject({ textAlign: 'center' });
    expect(screen.getByLabelText('Go back')).toBeTruthy();
  });
});

describe('Reflect insights', () => {
  it('names each insight dimension as a word, not its enum id', async () => {
    mockFetch.mockReset();
    const recap: ReflectRecap = {
      range: '30d',
      generatedAt: '2026-12-01T00:00:00.000Z',
      period: {
        start: '2026-11-01T00:00:00.000Z',
        end: '2026-12-01T00:00:00.000Z',
        label: 'Past 30 days',
      },
      summary: { headline: 'A steady month', body: 'You came back to the same work often.' },
      stats: { totalConversations: 4, activeDays: 3, mostActiveDay: null, peakHour: null },
      dailyActivity: [],
      topics: [],
      insights: [
        {
          dimension: 'discernment',
          title: 'You check answers',
          observation: 'You asked for sources before acting.',
          nextStep: 'Keep asking for sources.',
        },
      ],
      sampled: false,
      sampledConversationCount: 4,
    };
    mockFetch.mockResolvedValue(recap);
    const screen = render(<ReflectScreen />);

    expect(await screen.findByText('Discernment')).toBeTruthy();
    expect(screen.queryByText('discernment')).toBeNull();
  });
});

describe('Reflect activity chart', () => {
  const day = (dateKey: string) =>
    new Date(`${dateKey}T12:00:00`).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });

  it('draws one active day as one bar among the days of the whole period', async () => {
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({
      range: '30d',
      generatedAt: '2026-12-30T12:00:00.000Z',
      period: {
        start: '2026-11-30T12:00:00.000Z',
        end: '2026-12-30T12:00:00.000Z',
        label: 'Past 30 days',
      },
      summary: { headline: 'A quiet month', body: 'One busy day.' },
      stats: { totalConversations: 5, activeDays: 1, mostActiveDay: null, peakHour: null },
      dailyActivity: [{ date: '2026-12-15', conversationCount: 5 }],
      topics: [],
      insights: [],
      sampled: false,
      sampledConversationCount: 5,
    } satisfies ReflectRecap);
    const screen = render(<ReflectScreen />);

    const chart = await screen.findByLabelText('Conversation activity across 1 active days');
    const heights = React.Children.toArray(chart.props.children).map(
      (bar) =>
        StyleSheet.flatten((bar as React.ReactElement<{ style: object }>).props.style) as {
          height: number | string;
          backgroundColor?: string;
        },
    );
    expect(heights).toHaveLength(31);
    expect(heights.filter((bar) => bar.height === '100%')).toHaveLength(1);
    expect(heights.filter((bar) => bar.height === 0 && !bar.backgroundColor)).toHaveLength(30);
    expect(screen.getByText(day('2026-11-30'))).toBeTruthy();
    expect(screen.getByText(day('2026-12-30'))).toBeTruthy();
  });
});

describe('Reflect request lifetime', () => {
  let calls: Call[];

  beforeEach(() => {
    calls = [];
    mockFetch.mockReset();
    mockFetch.mockImplementation(
      (range: string, signal?: AbortSignal) =>
        new Promise((_resolve, reject) => {
          calls.push({ range, signal, reject });
        }),
    );
  });

  async function refresh(screen: ReturnType<typeof render>) {
    const control = screen.UNSAFE_getByType(RefreshControl);
    await act(async () => {
      control.props.onRefresh();
    });
  }

  it('gives a manual refresh an abort signal that the next range selection aborts', async () => {
    const screen = render(<ReflectScreen />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].signal?.aborted).toBe(false);

    await refresh(screen);
    expect(calls).toHaveLength(2);
    expect(calls[0].signal?.aborted).toBe(true);
    expect(calls[1].signal).toBeInstanceOf(AbortSignal);
    expect(calls[1].signal?.aborted).toBe(false);

    fireEvent.press(screen.getByLabelText('Show the past 3 months'));
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[1].signal?.aborted).toBe(true);
    expect(calls[2].range).toBe('90d');
    expect(calls[2].signal?.aborted).toBe(false);
  });

  it('does not let a superseded refresh publish its result', async () => {
    const screen = render(<ReflectScreen />);
    await waitFor(() => expect(calls).toHaveLength(1));
    await refresh(screen);

    fireEvent.press(screen.getByLabelText('Show the past 3 months'));
    await waitFor(() => expect(calls).toHaveLength(3));

    await act(async () => {
      calls[1].reject(new ReflectMemoryRequiredError());
    });
    expect(screen.queryByText('Memory is off')).toBeNull();
  });

  it('aborts an in-flight refresh when the screen unmounts', async () => {
    const screen = render(<ReflectScreen />);
    await waitFor(() => expect(calls).toHaveLength(1));
    await refresh(screen);
    expect(calls).toHaveLength(2);

    screen.unmount();
    expect(calls[1].signal?.aborted).toBe(true);
  });
});
