import { REGULAR_MIN_WIDTH } from '../hooks/useTabletLayout';

// A generated image or video held to the phone size leaves most of an iPad's
// reading column empty; this keeps it well inside the column on any iPad window.
export const TABLET_CHAT_MEDIA_MAX_WIDTH = 512;

export const PHONE_CHAT_MEDIA_MAX_WIDTH = 320;

// The avatar, bubble padding and screen margins either side of inline media.
const CHAT_MEDIA_GUTTER = 80;

export function chatMediaWidth(windowWidth: number, isTabletScreen: boolean): number {
  const cap = isTabletScreen ? TABLET_CHAT_MEDIA_MAX_WIDTH : PHONE_CHAT_MEDIA_MAX_WIDTH;
  return Math.max(0, Math.min(windowWidth - CHAT_MEDIA_GUTTER, cap));
}

// The screen, not the window, decides: a phone in landscape keeps the phone
// size, and an iPad window narrowed in Split View is bounded by its width.
export function isTabletScreen(screen: { width: number; height: number }): boolean {
  return Math.max(screen.width, screen.height) >= REGULAR_MIN_WIDTH;
}
