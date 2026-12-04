import { inlineFrameHeight, inlineViewDrop } from '../inlineViewPlacement';

describe('where React Native seats an inline view in a line of chat body text', () => {
  it('drops it below the baseline on iOS, by more as the text grows', () => {
    expect(inlineViewDrop('ios', 1)).toBeCloseTo(4.74, 3);
    expect(inlineViewDrop('ios', 1.235)).toBeCloseTo(6.295, 3);
  });

  it('stands it on the baseline on Android at every text size', () => {
    expect(inlineViewDrop('android', 1)).toBe(0);
    expect(inlineViewDrop('android', 1.235)).toBe(0);
  });

  it('counts the device pixel Fabric adds to the measured height', () => {
    expect(inlineFrameHeight(18, 3)).toBeCloseTo(18 + 1 / 3, 6);
    expect(inlineFrameHeight(33, 2)).toBe(33.5);
    expect(inlineFrameHeight(32.4, 3)).toBeCloseTo(32 + 2 / 3, 6);
  });
});
