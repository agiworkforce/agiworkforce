/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

let mockWindowWidth = 1376;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 1032, scale: 2, fontScale: 1 }),
}));

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  return new Proxy({}, { get: () => (props: Record<string, unknown>) => <RN.View {...props} /> });
});

import '@/src/i18n';
import { ScreenHeader } from '@/src/shared/components/cloud-screen';
import { useSettingsStore } from '@/stores/settingsStore';

function renderHeader(coversWindow = false) {
  return render(<ScreenHeader title="General" onBack={jest.fn()} coversWindow={coversWindow} />);
}

describe('a settings sub-page header with the sidebar hidden', () => {
  beforeEach(() => {
    mockWindowWidth = 1376;
    act(() => useSettingsStore.setState({ sidebarCollapsed: true }));
  });

  it('offers Show sidebar beside Back and pins the sidebar again', () => {
    renderHeader();

    fireEvent.press(screen.getByTestId('screen-header-show-sidebar'));

    expect(useSettingsStore.getState().sidebarCollapsed).toBe(false);
    expect(screen.queryByTestId('screen-header-show-sidebar')).toBeNull();
    expect(screen.getByLabelText('Go back')).toBeOnTheScreen();
  });

  it('shows nothing extra while the sidebar is pinned', () => {
    act(() => useSettingsStore.setState({ sidebarCollapsed: false }));
    renderHeader();

    expect(screen.queryByTestId('screen-header-show-sidebar')).toBeNull();
  });

  it('shows nothing extra on a phone or in a window too narrow for the sidebar', () => {
    mockWindowWidth = 390;
    renderHeader();

    expect(screen.queryByTestId('screen-header-show-sidebar')).toBeNull();
  });

  it('shows nothing extra in a full-screen modal that covers the sidebar', () => {
    renderHeader(true);

    expect(screen.queryByTestId('screen-header-show-sidebar')).toBeNull();
  });
});
