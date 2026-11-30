import type { TextStyle, ViewStyle } from 'react-native';
import { readableInk, type CellStyle } from '@agiworkforce/unified-chat/tabular';

const INK_ON_LIGHT = '#000000';
const INK_ON_DARK = '#FFFFFF';
const MIN_COLUMN_DP = 64;
const MAX_COLUMN_DP = 320;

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
  const box: ViewStyle = {};
  const text: TextStyle = {};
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
