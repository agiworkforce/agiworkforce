import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ScanText } from 'lucide-react-native';
import { CameraAccessPage } from '../src/features/image/components/CameraAccessPage';
import { useThemeColors } from '../src/ui/theme';
import { colors, lightColors } from '../src/ui/theme/tokens';

jest.mock('../src/ui/theme', () => {
  const tokens = jest.requireActual('../src/ui/theme/tokens');
  return { ...tokens, useThemeColors: jest.fn(() => tokens.lightColors) };
});

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

const LINES = [
  'Camera access required',
  'Allow camera access to scan and extract text.',
  'Open Settings',
  'Cancel',
];

type Channels = [number, number, number];

/** The colour a person sees: a see-through one is laid over the page. */
function seen(color: string, page: Channels = [0, 0, 0]): Channels {
  if (color.startsWith('#')) {
    return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as Channels;
  }
  const [red, green, blue, alpha = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [red, green, blue].map(
    (value, at) => value! * alpha + page[at]! * (1 - alpha),
  ) as Channels;
}

function luminance(channels: Channels): number {
  const [red, green, blue] = channels.map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as Channels;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(text: string, background: string): number {
  const page = seen(background);
  const pair = [luminance(seen(text, page)), luminance(page)];
  return (Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05);
}

describe('CameraAccessPage', () => {
  it.each([
    ['light', lightColors],
    ['dark', colors],
  ])('keeps every line readable in the %s theme', (_name, scheme) => {
    jest.mocked(useThemeColors).mockReturnValue(scheme as ReturnType<typeof useThemeColors>);
    const page = render(
      <CameraAccessPage
        icon={ScanText}
        description="Allow camera access to scan and extract text."
        onAllow={jest.fn()}
        close={{ onPress: jest.fn() }}
      />,
    );
    for (const line of LINES) {
      const { color } = StyleSheet.flatten(page.getByText(line).props.style) as { color: string };
      expect(contrast(color, scheme.background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('asks for the camera and lets the person leave', () => {
    const onAllow = jest.fn();
    const onPress = jest.fn();
    const page = render(
      <CameraAccessPage icon={ScanText} description="Why" onAllow={onAllow} close={{ onPress }} />,
    );
    fireEvent.press(page.getByLabelText('Allow camera access'));
    fireEvent.press(page.getByText('Cancel'));
    expect(onAllow).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
