/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  TOOL_APPROVAL_POLICY_OPTIONS,
  TOOL_APPROVAL_PREFERENCE_NAMESPACE,
} from '@agiworkforce/types';

const mockFetchNamespace = jest.fn();
const mockSaveNamespace = jest.fn();
let mockAutonomyAllowed = true;

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const icons = new Map<string, unknown>();
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        const key = String(name);
        if (!icons.has(key)) {
          icons.set(key, (iconProps: object) => <View {...iconProps} testID={`icon.${key}`} />);
        }
        return icons.get(key);
      },
    },
  );
});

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
  rehydrateWhenMmkvReady: jest.fn((store) => {
    if (store?.persist?.rehydrate) store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

import { ComposerApprovalModeControl } from '../src/features/chat/components/ComposerApprovalModeControl';
import { READING_COLUMN_MAX_WIDTH } from '../src/shared/layout/contentColumn';
import {
  activateCloudAccount,
  __resetCloudAccountSessionForTests,
} from '../src/features/auth/services/cloudAccountSession';
import { getToolApprovalPolicySnapshot } from '../src/features/settings/tool-approvals/toolApprovalPolicyOwner';
import { useSettingsStore } from '../stores/settingsStore';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';

const OPTION = (policy: string) => TOOL_APPROVAL_POLICY_OPTIONS.find((o) => o.policy === policy)!;

describe('ComposerApprovalModeControl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('user-1');
    useAuthStore.setState({ isClerkLoaded: true, clerkUserId: 'user-1' });
    mockAutonomyAllowed = true;
    mockFetchNamespace.mockResolvedValue({ defaultPolicy: DEFAULT_TOOL_APPROVAL_POLICY });
    mockSaveNamespace.mockResolvedValue(undefined);
    useSettingsStore.setState({ toolApprovalPolicy: DEFAULT_TOOL_APPROVAL_POLICY });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
  });

  it('renders nothing outside signed-in cloud', () => {
    useChatAppModeStore.setState({ appMode: 'local' });
    const screen = render(<ComposerApprovalModeControl />);

    expect(screen.queryByTestId('chat.approval-mode')).toBeNull();
  });

  it('names the control as approvals with no warning glyph, so it never reads as the model', async () => {
    mockFetchNamespace.mockResolvedValue({ defaultPolicy: 'autonomous' });
    const screen = render(<ComposerApprovalModeControl />);
    await waitFor(() =>
      expect(screen.getByTestId('chat.approval-mode')).toHaveTextContent(
        `Approvals: ${OPTION('autonomous').shortLabel}`,
      ),
    );

    expect(screen.queryByText(OPTION('autonomous').shortLabel)).toBeNull();
    expect(screen.queryByTestId('icon.TriangleAlert')).toBeNull();
    expect(screen.getByTestId('chat.approval-mode')).toHaveAccessibleName(
      `Tool approvals: ${OPTION('autonomous').label}`,
    );
  });

  it('lists the three policies with the account policy checked', async () => {
    mockFetchNamespace.mockResolvedValue({ defaultPolicy: 'auto_approve_read_only' });
    const screen = render(<ComposerApprovalModeControl />);
    await waitFor(() =>
      expect(screen.getByTestId('chat.approval-mode').props.accessibilityState.disabled).toBe(
        false,
      ),
    );

    fireEvent.press(screen.getByTestId('chat.approval-mode'));

    for (const option of TOOL_APPROVAL_POLICY_OPTIONS) {
      const row = screen.getByTestId(`chat.approval-mode.${option.policy}`);
      expect(row.props.accessibilityState.selected).toBe(
        option.policy === 'auto_approve_read_only',
      );
    }
  });

  it('writes the chosen policy to the account namespace', async () => {
    const screen = render(<ComposerApprovalModeControl />);
    await waitFor(() => expect(mockFetchNamespace).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByTestId('chat.approval-mode').props.accessibilityState.disabled).toBe(
        false,
      ),
    );

    fireEvent.press(screen.getByTestId('chat.approval-mode'));
    await act(async () => {
      fireEvent.press(screen.getByTestId(`chat.approval-mode.${OPTION('autonomous').policy}`));
    });

    expect(mockSaveNamespace).toHaveBeenCalledWith(
      TOOL_APPROVAL_PREFERENCE_NAMESPACE,
      { defaultPolicy: 'autonomous' },
      expect.objectContaining({
        accountEpoch: expect.objectContaining({ ownerId: 'user-1' }),
        signal: expect.anything(),
      }),
    );
    expect(getToolApprovalPolicySnapshot().policy).toBe('autonomous');
    expect(useSettingsStore.getState().toolApprovalPolicy).toBe(DEFAULT_TOOL_APPROVAL_POLICY);
  });

  it('restores the previous policy when the save fails', async () => {
    mockSaveNamespace.mockRejectedValue(new Error('down'));
    const screen = render(<ComposerApprovalModeControl />);
    await waitFor(() =>
      expect(screen.getByTestId('chat.approval-mode').props.accessibilityState.disabled).toBe(
        false,
      ),
    );

    fireEvent.press(screen.getByTestId('chat.approval-mode'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('chat.approval-mode.auto_approve_read_only'));
    });

    await waitFor(() =>
      expect(getToolApprovalPolicySnapshot()).toMatchObject({
        policy: DEFAULT_TOOL_APPROVAL_POLICY,
        status: 'error',
        ready: true,
      }),
    );
    expect(useSettingsStore.getState().toolApprovalPolicy).toBe(DEFAULT_TOOL_APPROVAL_POLICY);
  });

  it('hides the autonomous option and shows Ask when the workspace forbids it', async () => {
    mockAutonomyAllowed = false;
    mockFetchNamespace.mockResolvedValue({ defaultPolicy: 'autonomous' });
    const screen = render(<ComposerApprovalModeControl />);
    await waitFor(() =>
      expect(screen.getByTestId('chat.approval-mode').props.accessibilityState.disabled).toBe(
        false,
      ),
    );

    expect(screen.getByLabelText(`Tool approvals: ${OPTION('ask_every_time').label}`)).toBeTruthy();
    fireEvent.press(screen.getByTestId('chat.approval-mode'));

    expect(screen.queryByTestId('chat.approval-mode.autonomous')).toBeNull();
    expect(screen.getByTestId('chat.approval-mode.ask_every_time')).toBeTruthy();
  });

  it('stays hidden when the policy could not be loaded', async () => {
    mockFetchNamespace.mockRejectedValue(new Error('offline'));
    const screen = render(<ComposerApprovalModeControl />);

    await waitFor(() => expect(mockFetchNamespace).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId('chat.approval-mode')).toBeNull());
  });

  it('stops the approval sheet at the reading column on a wide window', async () => {
    const screen = render(<ComposerApprovalModeControl />);
    await waitFor(() =>
      expect(screen.getByTestId('chat.approval-mode').props.accessibilityState.disabled).toBe(
        false,
      ),
    );

    fireEvent.press(screen.getByTestId('chat.approval-mode'));

    expect(
      StyleSheet.flatten(screen.getByTestId('chat.approval-mode.sheet').props.style),
    ).toMatchObject({ width: '100%', maxWidth: READING_COLUMN_MAX_WIDTH, alignSelf: 'center' });
  });
});
