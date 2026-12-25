import React from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { READING_COLUMN_MAX_WIDTH } from '@/src/shared/layout/contentColumn';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockFetchResearchReports = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    back: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: jest.requireActual('@/test-utils/screenFocus').useControlledFocusEffect,
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: () => icon });
});

jest.mock('@clerk/expo', () => ({
  getClerkInstance: () => null,
}));

jest.mock('@/lib/mmkv', () => ({
  whenMmkvReady: jest.fn((callback: () => void) => callback()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  storage: {
    getString: jest.fn().mockReturnValue(undefined),
    set: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('@/src/features/chat/components/research/ResearchSourcesAppendix', () => ({
  ResearchSourcesAppendix: () => null,
}));
jest.mock('@/src/features/chat/components/MessageContentRenderer', () => ({
  renderMarkdownContent: () => null,
}));

jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  fetchResearchReports: (...args: unknown[]) => mockFetchResearchReports(...args),
}));

import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { leaveAndReturn } from '@/test-utils/screenFocus';
import { ReportsScreen } from '../ReportsScreen';
import { RESEARCH_REPORTS_LIMIT } from '../service';

function reports(from: number, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `report-${from + index}`,
    requestId: `request-${from + index}`,
    title: `Report ${from + index}`,
    query: `Question ${from + index}`,
    summary: '',
    content: '',
    citations: [],
    steps: [],
    keyFindings: [],
    status: 'completed',
    sourcesConsulted: 0,
    createdAt: '2026-11-01T00:00:00.000Z',
  }));
}

function page(from: number, count: number, nextCursor: string | null) {
  return { reports: reports(from, count), nextCursor };
}

describe('Reports list paging', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ isClerkSignedIn: true });
    useChatAppModeStore.setState({ appMode: 'cloud' });
  });

  it('reads the next page of older reports from the cursor when the list reaches its end', async () => {
    mockFetchResearchReports
      .mockResolvedValueOnce(page(0, RESEARCH_REPORTS_LIMIT, 'cursor-after-49'))
      .mockResolvedValueOnce(page(RESEARCH_REPORTS_LIMIT, 3, null));
    const { findByText, UNSAFE_getByType } = render(<ReportsScreen />);

    await findByText('Report 0');
    expect(UNSAFE_getByType(FlatList).props.data).toHaveLength(RESEARCH_REPORTS_LIMIT);
    fireEvent(UNSAFE_getByType(FlatList), 'endReached');

    await waitFor(() =>
      expect(mockFetchResearchReports).toHaveBeenLastCalledWith({ cursor: 'cursor-after-49' }),
    );
    await waitFor(() =>
      expect(UNSAFE_getByType(FlatList).props.data).toHaveLength(RESEARCH_REPORTS_LIMIT + 3),
    );
  });

  it('holds the report list to the reading column on a wide pane', async () => {
    mockFetchResearchReports.mockResolvedValueOnce(page(0, 3, null));
    const { findByText, UNSAFE_getByType } = render(<ReportsScreen />);

    await findByText('Report 0');
    expect(
      StyleSheet.flatten(UNSAFE_getByType(FlatList).props.contentContainerStyle),
    ).toMatchObject({
      width: '100%',
      maxWidth: READING_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
      paddingHorizontal: 16,
    });
  });

  it('holds the loading, empty and error states to the same reading column', async () => {
    const column = { width: '100%', maxWidth: READING_COLUMN_MAX_WIDTH, alignSelf: 'center' };
    mockFetchResearchReports.mockReturnValueOnce(new Promise(() => undefined));
    const loading = render(<ReportsScreen />);
    expect(
      StyleSheet.flatten(loading.getByTestId('research-reports-loading').props.style),
    ).toMatchObject(column);
    loading.unmount();

    mockFetchResearchReports.mockResolvedValueOnce(page(0, 0, null));
    const empty = render(<ReportsScreen />);
    expect(
      StyleSheet.flatten((await empty.findByTestId('research-reports-empty')).props.style),
    ).toMatchObject(column);
    empty.unmount();

    mockFetchResearchReports.mockRejectedValueOnce(new Error('Network down'));
    const failed = render(<ReportsScreen />);
    expect(
      StyleSheet.flatten((await failed.findByTestId('research-reports-error')).props.style),
    ).toMatchObject(column);
    failed.unmount();
  });

  it('offers a signed-in person in Local mode the way to Cloud, not a sign-in they have done', () => {
    useChatAppModeStore.setState({ appMode: 'local' });
    const { getByText } = render(<ReportsScreen />);

    fireEvent.press(getByText('Switch to AGI Cloud'));
    expect(useChatAppModeStore.getState().appMode).toBe('cloud');
  });

  it('reads the list again on return, and keeps it when that read fails', async () => {
    mockFetchResearchReports
      .mockResolvedValueOnce(page(0, 1, null))
      .mockResolvedValueOnce(page(1, 1, null))
      .mockRejectedValueOnce(new Error('down'));
    const { findByText, getByText } = render(<ReportsScreen />);
    await findByText('Report 0');

    leaveAndReturn();
    await findByText('Report 1');

    leaveAndReturn();
    await waitFor(() => expect(mockFetchResearchReports).toHaveBeenCalledTimes(3));
    expect(getByText('Report 1')).toBeTruthy();
  });

  it('stops asking for more once the server sends no cursor, whatever the page size', async () => {
    mockFetchResearchReports.mockResolvedValueOnce(page(0, RESEARCH_REPORTS_LIMIT, null));
    const { findByText, UNSAFE_getByType } = render(<ReportsScreen />);

    await findByText('Report 0');
    fireEvent(UNSAFE_getByType(FlatList), 'endReached');

    expect(mockFetchResearchReports).toHaveBeenCalledTimes(1);
  });

  it('keeps asking for older reports while the server sends a cursor, even for a short page', async () => {
    mockFetchResearchReports
      .mockResolvedValueOnce(page(0, 3, 'cursor-1'))
      .mockResolvedValueOnce(page(3, 1, null));
    const { findByText, UNSAFE_getByType } = render(<ReportsScreen />);

    await findByText('Report 0');
    fireEvent(UNSAFE_getByType(FlatList), 'endReached');

    await waitFor(() =>
      expect(mockFetchResearchReports).toHaveBeenLastCalledWith({ cursor: 'cursor-1' }),
    );
  });

  it('says older reports could not be loaded, keeps the list and retries from the same cursor', async () => {
    mockFetchResearchReports
      .mockResolvedValueOnce(page(0, RESEARCH_REPORTS_LIMIT, 'cursor-after-49'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(page(RESEARCH_REPORTS_LIMIT, 1, null));
    const { findByText, findByLabelText, UNSAFE_getByType } = render(<ReportsScreen />);

    await findByText('Report 0');
    fireEvent(UNSAFE_getByType(FlatList), 'endReached');

    expect(await findByText('Could not load older reports.')).toBeTruthy();
    expect(UNSAFE_getByType(FlatList).props.data).toHaveLength(RESEARCH_REPORTS_LIMIT);
    fireEvent.press(await findByLabelText('Try loading older reports again'));

    await waitFor(() => expect(mockFetchResearchReports).toHaveBeenCalledTimes(3));
    expect(mockFetchResearchReports).toHaveBeenNthCalledWith(2, { cursor: 'cursor-after-49' });
    expect(mockFetchResearchReports).toHaveBeenNthCalledWith(3, { cursor: 'cursor-after-49' });
    await waitFor(() =>
      expect(UNSAFE_getByType(FlatList).props.data).toHaveLength(RESEARCH_REPORTS_LIMIT + 1),
    );
  });
});
