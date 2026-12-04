/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { NativeModules, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';

let mockViewportWidth = 402;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockViewportWidth, height: 1024, scale: 2, fontScale: 1 }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  return new Proxy({}, { get: () => (props: Record<string, unknown>) => <RN.View {...props} /> });
});

jest.mock('@/src/ui/theme', () => {
  const actual = jest.requireActual('@/src/ui/theme/tokens');
  return { useThemeColors: () => actual.lightColors };
});

import { DrawerButton } from '../DrawerButton';
import { useSettingsStore } from '@/stores/settingsStore';
import { notificationCenterStore } from '@/services/notifications';
import '@/src/i18n';
import { resetWindowControlsInsetForTests } from '@/src/platform/windowControls';

const originalModule = NativeModules.AGIWindowControls;

function slotStyle(root: ReactTestInstance) {
  return StyleSheet.flatten(root.props.style) as Record<string, unknown>;
}

beforeEach(() => {
  notificationCenterStore.clear();
  resetWindowControlsInsetForTests();
  NativeModules.AGIWindowControls = undefined;
  act(() => useSettingsStore.setState({ sidebarCollapsed: false }));
});

afterAll(() => {
  NativeModules.AGIWindowControls = originalModule;
  resetWindowControlsInsetForTests();
});

describe('DrawerButton with the sidebar hidden', () => {
  it.each([1000, 1194, 1366])('pins the sidebar again at %ipt instead of opening it', (width) => {
    mockViewportWidth = width;
    act(() => useSettingsStore.setState({ sidebarCollapsed: true }));
    const onPress = jest.fn();
    const { getByLabelText, queryByLabelText } = render(<DrawerButton onPress={onPress} />);

    const button = getByLabelText('Show sidebar');
    expect(button).toHaveStyle({ width: 44, height: 44 });
    expect(queryByLabelText(/Open navigation drawer/)).toBeNull();

    fireEvent.press(button);
    expect(useSettingsStore.getState().sidebarCollapsed).toBe(false);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('speaks the unread count on the Show sidebar button', () => {
    mockViewportWidth = 1366;
    act(() => useSettingsStore.setState({ sidebarCollapsed: true }));
    notificationCenterStore.add({
      request: {
        identifier: 'run-1',
        content: { title: 'Task', body: 'Done', data: { type: 'task_completed' } },
      },
    } as never);

    const { getByLabelText } = render(<DrawerButton onPress={jest.fn()} />);
    expect(getByLabelText('Show sidebar, 1 unread')).toBeTruthy();
  });

  it.each([402, 820, 999])(
    'still slides the drawer over at %ipt and leaves the choice alone',
    (width) => {
      mockViewportWidth = width;
      act(() => useSettingsStore.setState({ sidebarCollapsed: true }));
      const onPress = jest.fn();
      const { getByLabelText, queryByLabelText } = render(<DrawerButton onPress={onPress} />);

      fireEvent.press(getByLabelText('Open navigation drawer'));
      expect(onPress).toHaveBeenCalledTimes(1);
      expect(queryByLabelText('Show sidebar')).toBeNull();
      expect(useSettingsStore.getState().sidebarCollapsed).toBe(true);
    },
  );
});

describe('DrawerButton beside iPad window controls', () => {
  it('keeps the phone slot exactly 44 by 44 when nothing reports window controls', () => {
    mockViewportWidth = 402;
    const { root } = render(<DrawerButton onPress={jest.fn()} />);
    expect(slotStyle(root)).toEqual({ width: 44, height: 44 });
  });

  it('moves inward by the leading inset the window reports', async () => {
    mockViewportWidth = 820;
    NativeModules.AGIWindowControls = {
      getInsets: jest.fn().mockResolvedValue({ top: 0, leading: 74, trailing: 0 }),
    };
    const { root } = render(<DrawerButton onPress={jest.fn()} />);

    await waitFor(() => expect(slotStyle(root)).toMatchObject({ marginStart: 74 }));
  });

  it('leaves the inset to a header row that already clears the controls', async () => {
    mockViewportWidth = 820;
    const getInsets = jest.fn().mockResolvedValue({ top: 0, leading: 74, trailing: 0 });
    NativeModules.AGIWindowControls = { getInsets };
    const { root } = render(<DrawerButton onPress={jest.fn()} clearsWindowControls={false} />);

    await waitFor(() => expect(getInsets).toHaveBeenCalled());
    await act(async () => {});
    expect(slotStyle(root).marginStart).toBeUndefined();
  });

  it('does not move beside the pinned sidebar, which owns the window edge', async () => {
    mockViewportWidth = 1366;
    const getInsets = jest.fn().mockResolvedValue({ top: 0, leading: 74, trailing: 0 });
    NativeModules.AGIWindowControls = { getInsets };
    const { root } = render(<DrawerButton onPress={jest.fn()} />);

    await waitFor(() => expect(getInsets).toHaveBeenCalled());
    await act(async () => {});
    expect(slotStyle(root).marginStart).toBeUndefined();
  });
});
