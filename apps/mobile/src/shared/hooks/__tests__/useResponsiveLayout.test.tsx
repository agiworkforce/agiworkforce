import React from 'react';
import { Dimensions, Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { drawerGestureOptions } from '@/src/features/shell/drawerGestures';
import { useSettingsStore } from '@/stores/settingsStore';
import {
  getResponsiveLayout,
  PERSISTENT_DRAWER_WIDTH,
  useResponsiveLayout,
} from '../useResponsiveLayout';
import { getTabletLayout } from '../useTabletLayout';

describe('getResponsiveLayout with the sidebar hidden', () => {
  it.each([320, 393, 430, 744, 999])(
    'changes nothing at %ipt, where the sidebar never fits',
    (width) => {
      expect(getResponsiveLayout(width, { sidebarCollapsed: true })).toEqual(
        getResponsiveLayout(width),
      );
    },
  );

  it.each([1000, 1024, 1180, 1366])('gives the page the whole window at %ipt', (width) => {
    const pinned = getResponsiveLayout(width);
    const hidden = getResponsiveLayout(width, { sidebarCollapsed: true });

    expect(pinned).toMatchObject({ fitsPersistentDrawer: true, usesPersistentDrawer: true });
    expect(hidden).toMatchObject({
      fitsPersistentDrawer: true,
      usesPersistentDrawer: false,
      contentWidth: width,
    });
    expect(pinned.contentWidth).toBe(width - PERSISTENT_DRAWER_WIDTH);
  });

  it('keeps the drawer width, so hiding changes only the drawer type', () => {
    expect(getResponsiveLayout(1366, { sidebarCollapsed: true }).drawerWidth).toBe(
      getResponsiveLayout(1366).drawerWidth,
    );
  });

  it('turns the hidden sidebar into the swipeable overlay drawer', () => {
    const hidden = getResponsiveLayout(1366, { sidebarCollapsed: true });
    expect(drawerGestureOptions({ usesPersistentDrawer: hidden.usesPersistentDrawer })).toEqual(
      expect.objectContaining({ drawerType: 'front', swipeEnabled: true }),
    );
  });

  it('carries the choice through the tablet layout', () => {
    const screen = { width: 1366, height: 1024 };
    expect(getTabletLayout(screen, screen, { sidebarCollapsed: true })).toMatchObject({
      usesPersistentDrawer: false,
      contentWidth: 1366,
      sizeClass: 'regular',
    });
  });
});

describe('useResponsiveLayout', () => {
  const startingWindow = Dimensions.get('window');
  const startingScreen = Dimensions.get('screen');

  function resize(width: number, height: number) {
    const metrics = { ...startingWindow, width, height };
    act(() => {
      Dimensions.set({ window: metrics, screen: metrics });
    });
  }

  function Probe() {
    const { usesPersistentDrawer, contentWidth } = useResponsiveLayout();
    return <Text testID="layout">{`${usesPersistentDrawer}:${contentWidth}`}</Text>;
  }

  afterEach(() => {
    act(() => {
      Dimensions.set({ window: startingWindow, screen: startingScreen });
      useSettingsStore.setState({ sidebarCollapsed: false });
    });
  });

  it('never writes the preference when the window is resized', () => {
    act(() => useSettingsStore.setState({ sidebarCollapsed: true }));
    const writes = jest.fn();
    const unsubscribe = useSettingsStore.subscribe(writes);
    resize(1366, 1024);
    const screen = render(<Probe />);
    expect(screen.getByTestId('layout')).toHaveTextContent('false:1366');

    resize(678, 1024);
    expect(screen.getByTestId('layout')).toHaveTextContent('false:678');
    resize(1366, 1024);

    expect(screen.getByTestId('layout')).toHaveTextContent('false:1366');
    expect(writes).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().sidebarCollapsed).toBe(true);
    unsubscribe();
  });

  it('pins the sidebar again as soon as the preference clears', () => {
    act(() => useSettingsStore.setState({ sidebarCollapsed: true }));
    resize(1366, 1024);
    const screen = render(<Probe />);

    act(() => useSettingsStore.getState().setSidebarCollapsed(false));

    expect(screen.getByTestId('layout')).toHaveTextContent('true:1086');
  });
});
