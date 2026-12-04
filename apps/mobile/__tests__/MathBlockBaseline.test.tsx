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

import type { ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react-native';
import {
  Dimensions,
  PixelRatio,
  Platform,
  StyleSheet,
  unstable_TextAncestorContext as TextAncestorContext,
} from 'react-native';
import { chatTypography, getColors, typeScale } from '../src/ui/theme/tokens';
import {
  MathBlock,
  inlineMathShift,
  inlineMathSlotHeight,
} from '../src/features/chat/components/MathBlock';
import { InlineTextMetricsContext } from '../src/features/chat/components/inlineTextMetrics';
import {
  inlineFrameHeight,
  inlineViewDrop,
  type InlineTextMetrics,
} from '../src/features/chat/utils/inlineViewPlacement';

const NON_JOINER = '‌';
const ZERO_WIDTH_SPACE = '​';
const LARGER_TEXT = 1.235;
const BODY = chatTypography.body;
const TABLE_CELL = { fontSize: typeScale.footnote, lineHeight: 19 };
const FOOTNOTE = { fontSize: typeScale.footnote, lineHeight: 20 };

// The size message WebKit posts for these formulas at the chat body size: the document's height
// and where the formula's baseline sits below its top. y^2 posts the same box as E = mc^2, since
// the formula's line box already reaches below the tail of the y.
const E_MC2 = { height: 33, baseline: 23.703125 };
const E_MC2_LARGER = { height: 39, baseline: 27.875 };
const Y_SQUARED = { height: 33, baseline: 23.703125 };
const FRACTION = { height: 37, baseline: 23.703125 };
const FRACTION_LARGER = { height: 43, baseline: 27.875 };

// How far below the text's baseline TextKit put an inline view's bottom, laying out SF Pro from
// the iOS 26.5 runtime with React Native's attributes, by text style and text size.
const OBSERVED_DROPS: ReadonlyArray<[string, InlineTextMetrics, number, number]> = [
  ['body', BODY, 1, 4.7402],
  ['body', BODY, 1.118, 5.2742],
  ['body', BODY, LARGER_TEXT, 6.2952],
  ['body', BODY, 1.353, 6.8292],
  ['table cell', TABLE_CELL, 1, 1.7402],
  ['table cell', TABLE_CELL, LARGER_TEXT, 2.9727],
  ['footnote', FOOTNOTE, 1, 2.2402],
  ['footnote', FOOTNOTE, LARGER_TEXT, 3.5902],
  ['heading 1', chatTypography.heading1, 1, 4.7402],
  ['heading 2', chatTypography.heading2, 1, 4.2402],
  ['heading 3', chatTypography.heading3, 1, 3.2402],
];
const OBSERVATION_TOLERANCE = 0.25;

function observedDrop(text: InlineTextMetrics, fontScale: number): number {
  const row = OBSERVED_DROPS.find(([, style, scale]) => style === text && scale === fontScale);
  if (!row) throw new Error('No observation for this text style and size');
  return row[3];
}

// How far the formula's baseline lands from the text's baseline on iOS after the shift.
function offTextBaseline(
  size: { height: number; baseline: number },
  fontScale: number,
  text: InlineTextMetrics = BODY,
) {
  const shift = inlineMathShift({ ...size, fontScale, pixelRatio: 3, platform: 'ios', text });
  const slot = inlineMathSlotHeight(size.height, fontScale, 'ios', text);
  const formulaDescent = inlineFrameHeight(slot, 3) - slot + size.height - size.baseline;
  return Math.abs(observedDrop(text, fontScale) - formulaDescent + shift);
}

function inText(children: ReactNode, text?: InlineTextMetrics) {
  const line = <TextAncestorContext.Provider value>{children}</TextAncestorContext.Provider>;
  return text ? (
    <InlineTextMetricsContext.Provider value={text}>{line}</InlineTextMetricsContext.Provider>
  ) : (
    line
  );
}

function reportSize(size: { height: number; width: number; baseline?: number }) {
  const onMessage = mockWebViewProps[mockWebViewProps.length - 1]!.onMessage as (event: {
    nativeEvent: { data: string };
  }) => void;
  act(() => {
    onMessage({ nativeEvent: { data: JSON.stringify({ type: 'size', ...size }) } });
  });
}

function frameStyle() {
  return StyleSheet.flatten(screen.getByLabelText(/^Inline math:/).props.style);
}

beforeEach(() => {
  mockWebViewProps.length = 0;
  mockTheme.isDark = false;
  mockTheme.colors = getColors('light', 'light', false);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('where iOS seats an inline view below the baseline of the text around it', () => {
  it.each(OBSERVED_DROPS)('in %s text at text size %p', (_name, text, fontScale, observed) => {
    expect(Math.abs(inlineViewDrop('ios', fontScale, text) - observed)).toBeLessThan(
      OBSERVATION_TOLERANCE,
    );
  });

  it('defaults to chat body text', () => {
    expect(inlineViewDrop('ios', 1)).toBe(inlineViewDrop('ios', 1, BODY));
    expect(inlineViewDrop('ios', 1)).toBeCloseTo(4.74, 3);
    expect(inlineViewDrop('ios', 1, TABLE_CELL)).toBeCloseTo(1.74, 3);
  });
});

describe('an inline formula sits on the baseline of the text around it on iOS', () => {
  it('at the default text size', () => {
    expect(inlineMathShift({ ...E_MC2, fontScale: 1, pixelRatio: 3, platform: 'ios' })).toBeCloseTo(
      4.89,
      2,
    );
    expect(offTextBaseline(E_MC2, 1)).toBeLessThan(OBSERVATION_TOLERANCE);
  });

  it('at a larger text size, where the leading and the descent grow with it', () => {
    expect(
      inlineMathShift({ ...E_MC2_LARGER, fontScale: LARGER_TEXT, pixelRatio: 3, platform: 'ios' }),
    ).toBeCloseTo(5.053, 3);
    expect(offTextBaseline(E_MC2_LARGER, LARGER_TEXT)).toBeLessThan(OBSERVATION_TOLERANCE);
  });

  it('with a descender or a fraction, which hang below the baseline without moving it', () => {
    expect(
      inlineMathShift({ ...Y_SQUARED, fontScale: 1, pixelRatio: 3, platform: 'ios' }),
    ).toBeCloseTo(4.89, 2);
    expect(
      inlineMathShift({ ...FRACTION, fontScale: 1, pixelRatio: 3, platform: 'ios' }),
    ).toBeCloseTo(8.89, 2);
    expect(
      inlineMathShift({
        ...FRACTION_LARGER,
        fontScale: LARGER_TEXT,
        pixelRatio: 3,
        platform: 'ios',
      }),
    ).toBeCloseTo(9.053, 3);
    expect(offTextBaseline(Y_SQUARED, 1)).toBeLessThan(OBSERVATION_TOLERANCE);
    expect(offTextBaseline(FRACTION, 1)).toBeLessThan(OBSERVATION_TOLERANCE);
    expect(offTextBaseline(FRACTION_LARGER, LARGER_TEXT)).toBeLessThan(OBSERVATION_TOLERANCE);
  });

  it('in a table cell, whose shorter line drops the view less than body text does', () => {
    expect(
      inlineMathShift({ ...E_MC2, fontScale: 1, pixelRatio: 3, platform: 'ios', text: TABLE_CELL }),
    ).toBeCloseTo(7.89, 2);
    expect(offTextBaseline(E_MC2, 1, TABLE_CELL)).toBeLessThan(OBSERVATION_TOLERANCE);
    expect(offTextBaseline(E_MC2, 1, FOOTNOTE)).toBeLessThan(OBSERVATION_TOLERANCE);
  });

  it('moves a formula up when its baseline sits closer to its bottom than the view drops', () => {
    expect(
      inlineMathShift({ height: 20, baseline: 19, fontScale: 1, pixelRatio: 3, platform: 'ios' }),
    ).toBeCloseTo(-3.41, 2);
  });

  it('counts the device pixel React Native adds to the measured height', () => {
    expect(inlineFrameHeight(33, 3)).toBeCloseTo(33 + 1 / 3, 6);
    expect(inlineFrameHeight(33, 2)).toBe(33.5);
    expect(inlineFrameHeight(32.4, 3)).toBeCloseTo(32 + 2 / 3, 6);
  });
});

describe('the slot an inline formula takes in its line', () => {
  it('is one line high on iOS when the formula is taller than the line', () => {
    expect(inlineMathSlotHeight(33, 1, 'ios')).toBe(chatTypography.body.lineHeight);
    expect(inlineMathSlotHeight(33, 1, 'ios', TABLE_CELL)).toBe(TABLE_CELL.lineHeight);
  });

  it('is the formula height when it fits the line, and always on Android', () => {
    expect(inlineMathSlotHeight(20, 1, 'ios')).toBe(20);
    expect(inlineMathSlotHeight(33, 1, 'android')).toBe(33);
  });

  it('leaves the shift of a tall formula as the measured rule gives it', () => {
    expect(inlineMathShift({ ...E_MC2, fontScale: 1, pixelRatio: 3, platform: 'ios' })).toBeCloseTo(
      inlineFrameHeight(chatTypography.body.lineHeight, 3) -
        chatTypography.body.lineHeight +
        E_MC2.height -
        E_MC2.baseline -
        inlineViewDrop('ios', 1),
      6,
    );
  });
});

describe('an inline formula on Android', () => {
  it('stands its view on the baseline, so the formula moves down by its own descent', () => {
    expect(inlineViewDrop('android', 1)).toBe(0);
    expect(inlineViewDrop('android', LARGER_TEXT, TABLE_CELL)).toBe(0);
    expect(
      inlineMathShift({ ...E_MC2, fontScale: 1, pixelRatio: 3, platform: 'android' }),
    ).toBeCloseTo(33 + 1 / 3 - E_MC2.baseline, 6);
  });
});

// The React Native jest environment is an iOS screen at 2x with a text size of 2, where the chat
// body's line drops an inline view 12.24 pt and a table cell's 6.24 pt. A shift lands on a whole
// device pixel so the formula is not resampled.
describe('MathBlock in a line of text', () => {
  it('runs in the environment the expected shifts below assume', () => {
    expect(Platform.OS).toBe('ios');
    expect(PixelRatio.get()).toBe(2);
    expect(Dimensions.get('window').fontScale).toBe(2);
  });

  it('moves the measured formula onto the baseline, on a whole device pixel', () => {
    render(inText(<MathBlock latex="E = mc^2" display={false} />));
    expect(frameStyle().transform).toBeUndefined();

    reportSize({ ...E_MC2, width: 85 });

    expect(frameStyle()).toMatchObject({
      height: E_MC2.height,
      width: 85,
      transform: [{ translateY: -2.5 }],
    });
  });

  it('hangs a formula taller than the line from a slot one line high, keeping its shift', () => {
    render(inText(<MathBlock latex="\\frac{a}{b}" display={false} />));
    const tall = { height: 60, baseline: 40 };
    reportSize({ ...tall, width: 40 });

    const bodyLine = chatTypography.body.lineHeight * 2;
    expect(frameStyle()).toMatchObject({ height: bodyLine, overflow: 'visible' });
    expect(StyleSheet.flatten(screen.getByTestId('inline-math-hanging').props.style)).toMatchObject(
      {
        position: 'absolute',
        bottom: 0,
        height: tall.height,
      },
    );
  });

  it('gives a formula that fits the line a slot of its own height', () => {
    render(inText(<MathBlock latex="E = mc^2" display={false} />));
    reportSize({ ...E_MC2, width: 85 });

    expect(frameStyle().height).toBe(E_MC2.height);
    expect(screen.queryByTestId('inline-math-hanging')).toBeNull();
  });

  it('moves a formula in a table cell by the cell text, not the body text', () => {
    render(inText(<MathBlock latex="E = mc^2" display={false} />, TABLE_CELL));
    reportSize({ ...E_MC2, width: 85 });

    expect(frameStyle().transform).toEqual([{ translateY: 3.5 }]);
  });

  it('keeps the baseline when the formula scrolls back into view', () => {
    const first = render(inText(<MathBlock latex="y^2" display={false} />));
    reportSize({ ...Y_SQUARED, width: 28 });
    first.unmount();

    render(inText(<MathBlock latex="y^2" display={false} />));

    expect(frameStyle()).toMatchObject({
      height: Y_SQUARED.height,
      transform: [{ translateY: -2.5 }],
    });
  });

  it('leads with a zero-width non-joiner on iOS, which adds no line break point', () => {
    render(inText(<MathBlock latex="x" display={false} />));

    expect(screen.getByText(NON_JOINER)).toBeTruthy();
    expect(screen.queryByText(ZERO_WIDTH_SPACE)).toBeNull();
  });

  it('adds nothing before the formula on Android, where the line keeps its height', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    render(inText(<MathBlock latex="x" display={false} />));
    reportSize({ ...E_MC2, width: 22 });

    expect(screen.queryByText(NON_JOINER)).toBeNull();
    expect(frameStyle().transform).toEqual([{ translateY: 10 }]);
  });

  it('leaves a formula outside a line of text where it is laid out', () => {
    render(<MathBlock latex="\frac{1}{\sqrt{2}}" display={false} />);
    reportSize({ ...FRACTION, width: 33 });

    expect(frameStyle().transform).toBeUndefined();
    expect(screen.queryByText(NON_JOINER)).toBeNull();
  });

  it('leaves display math as it was', () => {
    render(inText(<MathBlock latex="x^2" display />));
    reportSize({ height: 40, width: 120 });

    const block = StyleSheet.flatten(screen.getByLabelText(/^Math equation:/).props.style);
    expect(block.transform).toBeUndefined();
    expect(block.height).toBe(60);
    expect(screen.queryByText(NON_JOINER)).toBeNull();
  });
});
