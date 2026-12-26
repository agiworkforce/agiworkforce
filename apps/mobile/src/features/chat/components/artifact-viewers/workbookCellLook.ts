import type { TextStyle, ViewStyle } from 'react-native';
import { readableInk, type CellStyle } from '@agiworkforce/unified-chat/tabular';
import { lightColors } from '@/src/ui/theme/tokens';

// A cell's own fill decides which ink reads on it, so the ink does not follow the app theme: the
// light theme's text and background tokens are the dark and light ends of the palette.
const INK_ON_LIGHT = lightColors.textPrimary;
const INK_ON_DARK = lightColors.background;
const MIN_COLUMN_DP = 64;
const MAX_COLUMN_DP = 320;

type Writable<T> = { -readonly [Key in keyof T]: T[Key] };

export interface CellPaint {
  box: ViewStyle;
  text: TextStyle;
}

/**
 * What the workbook reader says a cell looks like (its own fill and font, and the conditional
 * formatting folded into it), as React Native styles. A fill with no font colour of its own gets
 * the ink that reads on it, as the web grid does, so a pale fill never carries the theme's light text.
 */
export function cellPaint(style: CellStyle | undefined): CellPaint {
  const box: Writable<ViewStyle> = {};
  const text: Writable<TextStyle> = {};
  if (!style) return { box, text };
  if (style.fill) box.backgroundColor = `#${style.fill}`;
  if (style.color) text.color = `#${style.color}`;
  else if (style.fill)
    text.color = readableInk(style.fill) === 'light' ? INK_ON_DARK : INK_ON_LIGHT;
  if (style.bold) text.fontWeight = '700';
  if (style.italic) text.fontStyle = 'italic';
  if (style.underline || style.strike) {
    text.textDecorationLine =
      style.underline && style.strike
        ? 'underline line-through'
        : style.underline
          ? 'underline'
          : 'line-through';
  }
  if (style.align) text.textAlign = style.align;
  return { box, text };
}

/** The column width the file sets, kept within what a phone grid can hold and still touch. */
export function columnWidth(
  widths: readonly number[] | undefined,
  column: number,
  fallback: number,
): number {
  const px = widths?.[column];
  if (px === undefined || px <= 0) return fallback;
  return Math.max(MIN_COLUMN_DP, Math.min(MAX_COLUMN_DP, px));
}
