/* eslint-disable @typescript-eslint/no-require-imports */

const mockWebViewProps: Array<Record<string, unknown>> = [];

jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return {
    WebView: (props: Record<string, unknown>) => {
      mockWebViewProps.push(props);
      return require('react').createElement(View, { testID: 'math-webview' });
    },
  };
});

const mockTheme = { isDark: false, colors: {} as Record<string, string> };

jest.mock('@/src/ui/theme', () => {
  const tokens = jest.requireActual('@/src/ui/theme/tokens');
  return {
    ...tokens,
    useTheme: () => mockTheme,
    useThemeColors: () => mockTheme.colors,
  };
});

import { act, render } from '@testing-library/react-native';
import {
  Dimensions,
  PixelRatio,
  Platform,
  StyleSheet,
  unstable_TextAncestorContext as TextAncestorContext,
} from 'react-native';
import { getColors } from '../src/ui/theme/tokens';
import {
  MathBlock,
  buildMathDocument,
  readMathSize,
} from '../src/features/chat/components/MathBlock';

function lastDocument(): string {
  const props = mockWebViewProps[mockWebViewProps.length - 1];
  return (props?.source as { html: string }).html;
}

beforeEach(() => {
  mockWebViewProps.length = 0;
  mockTheme.isDark = false;
  mockTheme.colors = getColors('light', 'light', false);
});

describe('MathBlock without a network', () => {
  it('draws the equation from KaTeX built on the device and loads nothing but its bundled fonts', () => {
    render(<MathBlock latex="x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}" display />);

    const html = lastDocument();
    expect(html).toContain('class="katex-html"');
    expect(html).toContain('<math');
    expect(html).toContain('<mfrac>');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('font-src data:');
    expect(html).toMatch(/url\(data:font\/woff2;base64,/);
    expect(html).not.toMatch(/<link|<img|\b(?:src|href)=|url\((?!data:font\/woff2;base64,)/i);
  });

  it('paints the equation in the Local or Cloud theme the app is showing, not the system one', () => {
    mockTheme.isDark = true;
    mockTheme.colors = getColors('dark', 'light', false);

    render(<MathBlock latex="a^2 + b^2 = c^2" display={false} />);

    expect(lastDocument()).toContain(`color: ${mockTheme.colors.textPrimary};`);
  });

  it('shows the source instead of a broken frame when the LaTeX cannot be parsed', () => {
    const screen = render(<MathBlock latex="\frac{1}{" display />);

    expect(screen.queryByTestId('math-webview')).toBeNull();
    expect(screen.getByText('\\frac{1}{')).toBeTruthy();
  });

  it('sizes inline math to the measured equation and sets its baseline on the text baseline', () => {
    const screen = render(
      <TextAncestorContext.Provider value>
        <MathBlock latex="\sum_{i=1}^{n} i = \frac{n(n+1)}{2}" display={false} />
      </TextAncestorContext.Provider>,
    );
    const onMessage = mockWebViewProps[mockWebViewProps.length - 1]?.onMessage as (event: {
      nativeEvent: { data: string };
    }) => void;

    act(() => {
      onMessage({
        nativeEvent: {
          data: JSON.stringify({ type: 'size', height: 30, width: 152, baseline: 22 }),
        },
      });
    });

    const frame = screen.getByLabelText(
      'Inline math: the sum from i equals 1 to n of i equals n open paren n plus 1 close paren over 2',
    );
    // React Native's jest screen is iOS at 2x with a text size of 2: the 30 pt frame becomes 30.5,
    // the chat body's line drops it 12.24 pt, and the shift lands on the nearest half point.
    expect(Platform.OS).toBe('ios');
    expect(PixelRatio.get()).toBe(2);
    expect(Dimensions.get('window').fontScale).toBe(2);
    expect(StyleSheet.flatten(frame.props.style)).toMatchObject({
      height: 30,
      width: 152,
      transform: [{ translateY: -3.5 }],
    });
  });
});

describe('readMathSize', () => {
  it('reports the natural width of display math and reads only well-formed size messages', () => {
    expect(
      readMathSize(JSON.stringify({ type: 'size', height: 40, width: 300, baseline: null }), true),
    ).toEqual({ height: 60, width: 300, baseline: null });
    expect(
      readMathSize(JSON.stringify({ type: 'size', height: 33, width: 85, baseline: 23.7 }), false),
    ).toEqual({ height: 33, width: 85, baseline: 23.7 });
    expect(
      readMathSize(JSON.stringify({ type: 'size', height: 33, width: 85, baseline: null }), false),
    ).toEqual({ height: 33, width: 85, baseline: null });
    expect(readMathSize(JSON.stringify({ type: 'size', height: 0, width: 10 }), false)).toBeNull();
    expect(readMathSize('not json', false)).toBeNull();
  });

  it('builds a document whose only script reports the size and, inline, the baseline', () => {
    const colors = getColors('light', 'light', false);
    const inline = buildMathDocument('<math></math>', false, colors);
    const display = buildMathDocument('<math display="block"></math>', true, colors);

    expect(inline.match(/<script/g)).toHaveLength(1);
    expect(inline).toContain("type: 'size'");
    expect(inline).toContain('<math></math><span id="math-baseline"></span>');
    expect(display).not.toContain('<span id="math-baseline">');
  });
});
