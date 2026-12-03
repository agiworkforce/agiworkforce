/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  TOOL_APPROVAL_POLICIES,
  TOOL_APPROVAL_POLICY_OPTIONS,
  TOOL_APPROVAL_PREFERENCE_NAMESPACE,
} from '@agiworkforce/types';

const mockHistoryGet = jest.fn();
jest.mock('@/services/api', () => ({
  api: { get: (...args: unknown[]) => mockHistoryGet(...args) },
}));

const mockFetchNamespace = jest.fn();
const mockSaveNamespace = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    navigate: jest.fn(),
  }),
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const Icon = (props: Record<string, unknown>) => <View {...props} />;
  return new Proxy({}, { get: () => Icon });
});

let mockAutonomyAllowed = true;

jest.mock('@/services/preferences', () => ({
  fetchToolApprovalNamespace: async (...args: unknown[]) => ({
    settings: await mockFetchNamespace(...args),
    autonomousToolApprovalsAllowed: mockAutonomyAllowed,
  }),
  savePreferenceNamespace: (...args: unknown[]) => mockSaveNamespace(...args),
}));

jest.mock('@/lib/mmkv', () => ({
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store, _name) => {
    if (store?.persist?.rehydrate) store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

import AutoApproveScreen from '../app/(app)/settings/auto-approve';
import {
  activateCloudAccount,
  __resetCloudAccountSessionForTests,
} from '../src/features/auth/services/cloudAccountSession';
import { getToolApprovalPolicySnapshot } from '../src/features/settings/tool-approvals/toolApprovalPolicyOwner';
import { useSettingsStore } from '../stores/settingsStore';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';

const READ_ONLY = TOOL_APPROVAL_POLICY_OPTIONS.find(
  (option) => option.policy === 'auto_approve_read_only',
)!;
const AUTONOMOUS = TOOL_APPROVAL_POLICY_OPTIONS.find((option) => option.policy === 'autonomous')!;

function rowLabel(option: (typeof TOOL_APPROVAL_POLICY_OPTIONS)[number]): string {
  return `${option.label}. ${option.description.replace(/[.。]+$/, '')}`;
}

describe('Action approvals settings screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHistoryGet.mockResolvedValue({ approvals: [] });
    __resetCloudAccountSessionForTests();
    activateCloudAccount('user-1');
    useAuthStore.setState({ isClerkLoaded: true, clerkUserId: 'user-1' });
    mockAutonomyAllowed = true;
    mockFetchNamespace.mockResolvedValue({ defaultPolicy: DEFAULT_TOOL_APPROVAL_POLICY });
    mockSaveNamespace.mockResolvedValue(undefined);
    useSettingsStore.setState({ toolApprovalPolicy: DEFAULT_TOOL_APPROVAL_POLICY });
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkSignedIn: false });
  });

  it('offers exactly the policies the server accepts', () => {
    const { getByLabelText, queryByText } = render(<AutoApproveScreen />);

    expect(TOOL_APPROVAL_POLICIES).toHaveLength(3);
    for (const option of TOOL_APPROVAL_POLICY_OPTIONS) {
      expect(getByLabelText(rowLabel(option))).toBeTruthy();
    }
    expect(queryByText('Approve all actions')).toBeNull();
  });

  it('stays selectable in Local mode without reaching the server', () => {
    const { getByLabelText } = render(<AutoApproveScreen />);

    fireEvent.press(getByLabelText(rowLabel(READ_ONLY)));

    expect(useSettingsStore.getState().toolApprovalPolicy).toBe('auto_approve_read_only');
    expect(mockFetchNamespace).not.toHaveBeenCalled();
    expect(mockSaveNamespace).not.toHaveBeenCalled();
    expect(mockHistoryGet).not.toHaveBeenCalled();
  });

  it('offers the autonomous policy as its own row', () => {
    const { getByLabelText } = render(<AutoApproveScreen />);

    fireEvent.press(getByLabelText(rowLabel(AUTONOMOUS)));

    expect(useSettingsStore.getState().toolApprovalPolicy).toBe('autonomous');
  });

  it('names the safest setting in the Safety default box and never presents Run actions without asking as the default', () => {
    const ASK = TOOL_APPROVAL_POLICY_OPTIONS.find((option) => option.policy === 'ask_every_time')!;
    const { getByLabelText, getByText, queryByText } = render(<AutoApproveScreen />);

    expect(getByText('Safety default')).toBeTruthy();
    expect(getByText(`${ASK.label} is the safest setting, and it is on.`)).toBeTruthy();

    fireEvent.press(getByLabelText(rowLabel(AUTONOMOUS)));

    expect(
      getByText(`${ASK.label} is the safest setting. Your account is set to ${AUTONOMOUS.label}.`),
    ).toBeTruthy();
    expect(queryByText(/Current setting/)).toBeNull();
  });

  it('loads and writes the account default through the server preference namespace', async () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    mockFetchNamespace.mockResolvedValue({ defaultPolicy: 'auto_approve_read_only' });

    const screen = render(<AutoApproveScreen />);

    await waitFor(() =>
      expect(mockFetchNamespace).toHaveBeenCalledWith(
        TOOL_APPROVAL_PREFERENCE_NAMESPACE,
        expect.objectContaining({
          accountEpoch: expect.objectContaining({ ownerId: 'user-1' }),
          signal: expect.anything(),
        }),
      ),
    );
    await waitFor(() =>
      expect(getToolApprovalPolicySnapshot().policy).toBe('auto_approve_read_only'),
    );

    await act(async () => {
      fireEvent.press(screen.getByLabelText(rowLabel(TOOL_APPROVAL_POLICY_OPTIONS[0])));
    });

    expect(mockSaveNamespace).toHaveBeenCalledWith(
      TOOL_APPROVAL_PREFERENCE_NAMESPACE,
      { defaultPolicy: 'ask_every_time' },
      expect.objectContaining({
        accountEpoch: expect.objectContaining({ ownerId: 'user-1' }),
        signal: expect.anything(),
      }),
    );
  });

  it('restores the previous policy and says so when the server rejects the write', async () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    mockSaveNamespace.mockRejectedValue(new Error('Preference service unavailable'));

    const screen = render(<AutoApproveScreen />);
    await waitFor(() =>
      expect(screen.getByLabelText(rowLabel(READ_ONLY)).props.accessibilityState.disabled).toBe(
        false,
      ),
    );

    await act(async () => {
      fireEvent.press(screen.getByLabelText(rowLabel(READ_ONLY)));
    });

    await waitFor(() =>
      expect(
        screen.getByText(
          'Your approval default could not be saved. The server may have received the change. Retry to reload it.',
        ),
      ).toBeTruthy(),
    );
    expect(screen.queryByText('Preference service unavailable')).toBeNull();
    expect(getToolApprovalPolicySnapshot()).toMatchObject({
      policy: DEFAULT_TOOL_APPROVAL_POLICY,
      status: 'error',
      ready: true,
    });
    expect(useSettingsStore.getState().toolApprovalPolicy).toBe(DEFAULT_TOOL_APPROVAL_POLICY);
  });

  it('does not offer skipping approvals when the workspace forbids it', async () => {
    mockAutonomyAllowed = false;
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    mockFetchNamespace.mockResolvedValue({ defaultPolicy: 'autonomous' });

    const screen = render(<AutoApproveScreen />);

    await waitFor(() => expect(mockFetchNamespace).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByText(/Your workspace does not allow skipping approvals\./)).toBeTruthy(),
    );
    await act(async () => {
      fireEvent.press(screen.getByText(AUTONOMOUS.label));
    });

    expect(mockSaveNamespace).not.toHaveBeenCalled();
    mockAutonomyAllowed = true;
  });

  it('keeps a failed initial Cloud load unselected and offers a working Retry', async () => {
    mockFetchNamespace.mockRejectedValueOnce(new Error('offline'));
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: 'user-1' });
    activateCloudAccount('user-1');
    const screen = render(<AutoApproveScreen />);
    const retry = await screen.findByLabelText('Retry loading approval default');
    for (const option of TOOL_APPROVAL_POLICY_OPTIONS) {
      expect(screen.getByLabelText(rowLabel(option)).props.accessibilityState).toMatchObject({
        selected: false,
        disabled: true,
      });
    }
    mockFetchNamespace.mockResolvedValueOnce({ defaultPolicy: 'auto_approve_read_only' });
    fireEvent.press(retry);
    await waitFor(() =>
      expect(screen.getByLabelText(rowLabel(READ_ONLY)).props.accessibilityState).toMatchObject({
        selected: true,
        disabled: false,
      }),
    );
  });

  it('does not offer a dead Retry while signed out', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false, clerkUserId: null });
    const screen = render(<AutoApproveScreen />);
    expect(screen.getByText('Sign in to load your account approval default.')).toBeTruthy();
    expect(screen.queryByLabelText('Retry loading approval default')).toBeNull();
  });
});
