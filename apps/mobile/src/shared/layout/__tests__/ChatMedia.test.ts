import {
  PHONE_CHAT_MEDIA_MAX_WIDTH,
  TABLET_CHAT_MEDIA_MAX_WIDTH,
  chatMediaWidth,
  isTabletScreen,
} from '../chatMedia';
import { READING_COLUMN_MAX_WIDTH } from '../contentColumn';

const IPHONE_17_PRO_MAX = { width: 440, height: 956 };
const IPAD_PRO_13 = { width: 1032, height: 1376 };

describe('chat media width', () => {
  it('keeps every phone at the phone size, in portrait and in landscape', () => {
    expect(isTabletScreen(IPHONE_17_PRO_MAX)).toBe(false);
    expect(chatMediaWidth(390, false)).toBe(390 - 80);
    expect(chatMediaWidth(IPHONE_17_PRO_MAX.width, false)).toBe(PHONE_CHAT_MEDIA_MAX_WIDTH);
    expect(chatMediaWidth(IPHONE_17_PRO_MAX.height, false)).toBe(PHONE_CHAT_MEDIA_MAX_WIDTH);
    expect(chatMediaWidth(320, false)).toBe(240);
  });

  it('lets an iPad show media wider than a phone and still inside the reading column', () => {
    expect(isTabletScreen(IPAD_PRO_13)).toBe(true);
    expect(chatMediaWidth(IPAD_PRO_13.height, true)).toBe(TABLET_CHAT_MEDIA_MAX_WIDTH);
    expect(TABLET_CHAT_MEDIA_MAX_WIDTH).toBeGreaterThan(PHONE_CHAT_MEDIA_MAX_WIDTH);
    expect(TABLET_CHAT_MEDIA_MAX_WIDTH).toBeLessThan(READING_COLUMN_MAX_WIDTH - 2 * 16);
  });

  it('is bounded by a narrow iPad window in Split View', () => {
    expect(chatMediaWidth(375, true)).toBe(295);
    expect(chatMediaWidth(40, true)).toBe(0);
  });
});
