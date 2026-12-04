import { chatTypography } from '@/src/ui/theme/tokens';

// iOS sets chat text in SF Pro, whose ascender and descender are 1950 and 494 of 2048 units.
const SYSTEM_FONT_ASCENT = 1950 / 2048;
const SYSTEM_FONT_DESCENT = 494 / 2048;
// An inline view's placeholder character carries no font, so TextKit gives it Helvetica 12, and
// RCTTextLayoutManager lifts the view by that font's descender off the bottom of its line.
const PLACEHOLDER_FONT_DESCENDER = 2.76;

// The text an inline view sits in, at its unscaled size.
export interface InlineTextMetrics {
  fontSize: number;
  lineHeight: number;
}

// Fabric sizes an inline view to its measured height plus 0.01, rounded up to the next device
// pixel (ParagraphShadowNode), and positions that frame in the line.
export function inlineFrameHeight(height: number, pixelRatio: number): number {
  return Math.ceil((height + 0.01) * pixelRatio) / pixelRatio;
}

// How far below the text's baseline React Native puts the bottom of an inline view. Android
// stands it on the baseline (TextLayoutManager.kt). iOS stands it on the bottom of the line, less
// the placeholder's descender, while the text sits its descent plus half the extra leading above
// that bottom (RCTTextLayoutManager, RCTApplyBaselineOffset). The TextKit this was measured in
// took the font's ascent and descent in whole points.
export function inlineViewDrop(
  platform: string,
  fontScale: number,
  text: InlineTextMetrics = chatTypography.body,
): number {
  if (platform !== 'ios') return 0;
  const fontSize = text.fontSize * fontScale;
  const ascent = Math.round(fontSize * SYSTEM_FONT_ASCENT);
  const descent = Math.round(fontSize * SYSTEM_FONT_DESCENT);
  const leading = text.lineHeight * fontScale - ascent - descent;
  return descent + Math.max(0, leading / 2) - PLACEHOLDER_FONT_DESCENDER;
}
