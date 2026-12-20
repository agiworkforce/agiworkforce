import React from 'react';
import { render, screen, userEvent } from '@testing-library/react-native';
import {
  colors,
  lightColors,
  highContrastColors,
  highContrastLightColors,
  type ColorScheme,
} from '@/src/ui/theme/tokens';
import { SendButton } from '@/src/features/chat/components/SendButton';

let mockThemeColors: ColorScheme = colors;

jest.mock('@/src/ui/theme', () => ({
  ...jest.requireActual('@/src/ui/theme'),
  useThemeColors: () => mockThemeColors,
}));

const THEMES = [
  ['dark', colors],
  ['light', lightColors],
  ['high contrast dark', highContrastColors],
  ['high contrast light', highContrastLightColors],
] as const;

describe.each(THEMES)('%s composer send control', (_name, palette) => {
  beforeEach(() => {
    mockThemeColors = palette;
  });

  it.each([
    ['idle', 'Send message'],
    ['streaming', 'Stop generating'],
    ['queued', 'Queued'],
    ['voice', 'Start voice mode'],
  ] as const)('keeps %s neutral, reachable, and named', async (state, label) => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    render(<SendButton state={state} onPress={onPress} />);
    const control = screen.getByRole('button', { name: label });

    expect(control).toHaveStyle({ width: 44, height: 44, flexShrink: 0 });
    expect(screen.getByTestId('send-button-circle')).toHaveStyle({
      width: 36,
      height: 36,
      backgroundColor: palette.textPrimary,
    });
    await user.press(control);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disables an unavailable send while leaving Stop reachable', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    const view = render(<SendButton state="idle" disabled onPress={onPress} />);
    const send = screen.getByRole('button', { name: 'Send message' });
    expect(send).toBeDisabled();
    expect(screen.getByTestId('send-button-circle')).toHaveStyle({
      backgroundColor: palette.neutralSurface,
    });
    await user.press(send);
    expect(onPress).not.toHaveBeenCalled();

    view.rerender(<SendButton state="streaming" disabled onPress={onPress} />);
    const stop = screen.getByRole('button', { name: 'Stop generating' });
    expect(stop).toBeEnabled();
    expect(screen.getByTestId('send-button-circle')).toHaveStyle({
      backgroundColor: palette.textPrimary,
    });
    await user.press(stop);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('says it is sending, and takes no second press, while files go up first', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    render(<SendButton state="sending" onPress={onPress} />);
    const control = screen.getByRole('button', { name: 'Sending' });
    expect(control).toBeDisabled();
    expect(control).toBeBusy();
    await user.press(control);
    expect(onPress).not.toHaveBeenCalled();
  });
});
