import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { DrawerSceneTouchGuard } from '../DrawerSceneTouchGuard';

const CLOSED = { history: [{ type: 'route', key: 'chat' }] };
const OPEN = {
  history: [
    { type: 'route', key: 'chat' },
    { type: 'drawer', status: 'open' },
  ],
};

function renderGuard(state: { current: unknown }, usesPersistentDrawer = false) {
  render(
    <DrawerSceneTouchGuard
      navigation={{ getState: () => state.current }}
      usesPersistentDrawer={usesPersistentDrawer}
    >
      <Text>scene</Text>
    </DrawerSceneTouchGuard>,
  );
  return screen.getByText('scene').parent?.parent as { props: Record<string, () => boolean> };
}

describe('DrawerSceneTouchGuard', () => {
  it('lets touches through to the screen while the drawer is closed', () => {
    const guard = renderGuard({ current: CLOSED });

    expect(guard.props.onStartShouldSetResponderCapture?.()).toBe(false);
  });

  it('swallows a touch that starts after the drawer was told to open, before any re-render', () => {
    const state = { current: CLOSED as unknown };
    const guard = renderGuard(state);

    state.current = OPEN;

    expect(guard.props.onStartShouldSetResponderCapture?.()).toBe(true);
    expect(guard.props.onMoveShouldSetResponderCapture?.()).toBe(true);
  });

  it('never blocks the screen beside a permanent sidebar', () => {
    const guard = renderGuard({ current: OPEN }, true);

    expect(guard.props.onStartShouldSetResponderCapture?.()).toBe(false);
  });
});
