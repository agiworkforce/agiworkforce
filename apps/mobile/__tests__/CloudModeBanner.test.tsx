import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

import { CloudSyncBlockedBanner } from '@/src/features/settings/Common';
import { lightColors } from '@/src/ui/theme/tokens';

jest.mock('@/src/ui/theme', () => {
  const tokens = jest.requireActual('@/src/ui/theme/tokens');
  return {
    useTheme: () => ({ colors: tokens.lightColors }),
    useThemeColors: () => tokens.lightColors,
  };
});

describe('the Local Mode banner', () => {
  it('is drawn as an explanation, not as a failure', () => {
    const screen = render(<CloudSyncBlockedBanner onSwitchToCloud={jest.fn()} />);

    const box = StyleSheet.flatten(screen.getByTestId('cloud-sync-blocked-banner').props.style);
    expect(box.backgroundColor).toBe(lightColors.surfaceElevated);
    expect(box.borderColor).toBe(lightColors.border);
    expect(screen.getByLabelText('Switch to AGI Cloud')).toBeTruthy();
  });
});
