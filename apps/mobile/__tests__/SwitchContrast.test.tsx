import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import {
  colors,
  lightColors,
  highContrastColors,
  highContrastLightColors,
  type ColorScheme,
} from '@/src/ui/theme/tokens';

let mockColors: ColorScheme = colors;

jest.mock('@/src/ui/theme', () => ({
  ...jest.requireActual('@/src/ui/theme/tokens'),
  useThemeColors: () => mockColors,
}));

type Rgb = [number, number, number];

function channel(value: number): number {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function opaque(value: string): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!hex?.[1]) {
    throw new Error(`Expected an opaque #rrggbb colour, got ${value}`);
  }
  const h = hex[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function ratio(a: string, b: string): number {
  const la = luminance(opaque(a));
  const lb = luminance(opaque(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const NON_TEXT_CONTRAST = 3;

const THEMES = {
  light: lightColors,
  dark: colors,
  'high contrast light': highContrastLightColors,
  'high contrast dark': highContrastColors,
} as const;

const SURFACES = [
  'background',
  'surfaceBase',
  'surfaceElevated',
  'surfaceOverlay',
  'surfaceHover',
] as const;

interface Painted {
  boundary: string;
  track: string;
  thumb: string;
}

// What each platform's switch paints, per state: the outer boundary that meets
// the surface, the track the thumb sits on, and the thumb.
const PAINT = {
  ios: {
    off: (t: ColorScheme): Painted => ({
      boundary: t.switchOutline,
      track: t.switchTrackOffIos,
      thumb: t.switchThumb,
    }),
    on: (t: ColorScheme): Painted => ({
      boundary: t.switchTrackOn,
      track: t.switchTrackOn,
      thumb: t.switchThumb,
    }),
  },
  android: {
    off: (t: ColorScheme): Painted => ({
      boundary: t.switchOutline,
      track: t.switchTrackOff,
      thumb: t.switchOutline,
    }),
    on: (t: ColorScheme): Painted => ({
      boundary: t.switchTrackOn,
      track: t.switchTrackOn,
      thumb: t.switchThumb,
    }),
  },
} as const;

describe('switch meets WCAG 1.4.11 non-text contrast', () => {
  for (const [platform, states] of Object.entries(PAINT)) {
    for (const [state, paint] of Object.entries(states)) {
      for (const [themeName, theme] of Object.entries(THEMES)) {
        const painted = paint(theme);
        for (const surface of SURFACES) {
          it(`${platform} ${state}, ${themeName}: track boundary on ${surface}`, () => {
            expect(ratio(painted.boundary, theme[surface])).toBeGreaterThanOrEqual(
              NON_TEXT_CONTRAST,
            );
          });
        }

        it(`${platform} ${state}, ${themeName}: thumb on the track`, () => {
          expect(ratio(painted.thumb, painted.track)).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
        });
      }
    }
  }
});

const originalOS = Platform.OS;

function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
}

function flat(testID: string) {
  return StyleSheet.flatten(
    screen.getByTestId(testID, { includeHiddenElements: true }).props.style,
  ) as Record<string, unknown>;
}

afterEach(() => {
  setOS(originalOS);
});

describe('iOS switch paints the switch tokens and an edge on its real frame', () => {
  for (const [themeName, theme] of Object.entries(THEMES)) {
    it.each([false, true])(`${themeName}: value %s`, (value) => {
      setOS('ios');
      mockColors = theme;
      render(<Switch testID="switch" value={value} onValueChange={jest.fn()} />);
      const node = screen.getByTestId('switch');
      expect(node.props.tintColor).toBe(theme.switchTrackOffIos);
      expect(node.props.onTintColor).toBe(theme.switchTrackOn);
      expect(node.props.thumbTintColor).toBe(theme.switchThumb);

      expect(screen.queryByTestId('switch-edge', { includeHiddenElements: true })).toBeNull();
      fireEvent(node, 'layout', {
        nativeEvent: { layout: { x: 0, y: 3, width: 63, height: 28 } },
      });
      const edge = flat('switch-edge');
      expect(edge).toMatchObject({
        top: 3,
        width: 63,
        height: 28,
        borderRadius: 14,
        borderColor: value ? theme.switchTrackOn : theme.switchOutline,
      });
      const edgeNode = screen.getByTestId('switch-edge', { includeHiddenElements: true });
      expect(edgeNode.props.pointerEvents).toBe('none');
      expect(screen.getAllByRole('switch')).toHaveLength(1);
    });
  }
});

describe('Android switch is a Material 3 switch', () => {
  for (const [themeName, theme] of Object.entries(THEMES)) {
    it.each([false, true])(`${themeName}: value %s paints the right layers`, (value) => {
      setOS('android');
      mockColors = theme;
      render(<Switch testID="switch" value={value} onValueChange={jest.fn()} />);
      expect(flat('switch-track-off')).toMatchObject({
        borderColor: theme.switchOutline,
        backgroundColor: theme.switchTrackOff,
      });
      expect(flat('switch-track-on')).toMatchObject({
        backgroundColor: theme.switchTrackOn,
        opacity: value ? 1 : 0,
      });
      expect(flat('switch-thumb').backgroundColor).toBe(theme.switchThumb);
      expect(flat('switch-thumb-off')).toMatchObject({
        backgroundColor: theme.switchOutline,
        opacity: value ? 0 : 1,
      });
    });
  }

  it('exposes one switch with its name, state and a 48dp target, and toggles on press', () => {
    setOS('android');
    mockColors = colors;
    const onValueChange = jest.fn();
    render(
      <Switch
        testID="switch"
        value={false}
        onValueChange={onValueChange}
        accessibilityLabel="Quiet hours"
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Quiet hours', checked: false });
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    const style = flat('switch');
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
    expect(style.minWidth).toBeGreaterThanOrEqual(48);
    fireEvent.press(toggle);
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it('does not toggle when disabled and reports the disabled state', () => {
    setOS('android');
    mockColors = colors;
    const onValueChange = jest.fn();
    render(
      <Switch
        testID="switch"
        value
        disabled
        onValueChange={onValueChange}
        accessibilityLabel="Quiet hours"
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Quiet hours' });
    expect(toggle.props.accessibilityState).toEqual({ checked: true, disabled: true });
    fireEvent.press(toggle);
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
