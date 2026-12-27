import { describe, expect, it } from 'vitest';
import {
  AGI_CODE_ASKS,
  AGI_CODE_COMMAND_CHORDS,
  AGI_CODE_SHORTCUT_OWNERS,
  isAgiCodeAsk,
  isAgiCodeFrame,
  type AgiCodeFrame,
} from '../agi-code-frame';
import { HOST_MENU_SHORTCUTS } from '../host-bridge';

const FRAME: AgiCodeFrame = {
  platform: 'darwin',
  fullScreen: false,
  windowButtons: { width: 84, height: 48 },
  theme: 'dark',
  zoom: 1.2,
};

describe('what the shell tells the AGI Code view', () => {
  it('is taken when every part of it is there and makes sense', () => {
    expect(isAgiCodeFrame(FRAME)).toBe(true);
    expect(isAgiCodeFrame({ ...FRAME, windowButtons: { width: 0, height: 0 } })).toBe(true);
  });

  it.each([
    null,
    'dark',
    {},
    { ...FRAME, platform: 'plan9' },
    { ...FRAME, fullScreen: 'yes' },
    { ...FRAME, windowButtons: null },
    { ...FRAME, windowButtons: { width: -1, height: 48 } },
    { ...FRAME, windowButtons: { width: Number.NaN, height: 48 } },
    { ...FRAME, theme: 'system' },
    { ...FRAME, zoom: 0 },
    { ...FRAME, zoom: Number.POSITIVE_INFINITY },
  ])('is refused otherwise: %j', (value) => {
    expect(isAgiCodeFrame(value)).toBe(false);
  });
});

describe('what the AGI Code view may ask', () => {
  it('is its home and the settings, and nothing else', () => {
    expect(AGI_CODE_ASKS).toEqual(['home', 'settings']);
    for (const ask of AGI_CODE_ASKS) expect(isAgiCodeAsk(ask)).toBe(true);
    for (const ask of ['', 'quit', 'https://example.com', null, 0, ['home'], 'constructor'])
      expect(isAgiCodeAsk(ask), String(ask)).toBe(false);
  });
});

describe('the chords of the window menu while AGI Code is in front', () => {
  it('gives every one of them exactly one owner', () => {
    expect(Object.keys(AGI_CODE_SHORTCUT_OWNERS).sort()).toEqual(
      HOST_MENU_SHORTCUTS.map(({ id }) => id).sort(),
    );
  });

  it('gives a menu item the same chord in AGI Code as its own', () => {
    const chords = new Map(HOST_MENU_SHORTCUTS.map(({ id, accelerator }) => [id, accelerator]));
    for (const command of [
      'find',
      'previous-chat',
      'next-chat',
      'previous-tab',
      'next-tab',
      'new-tab',
    ] as const)
      expect(AGI_CODE_COMMAND_CHORDS[command], command).toBe(chords.get(`host-${command}`));
  });
});
