import { describe, expect, it } from 'vitest';
import { HOST_MENU_SHORTCUTS, isAgiCodeFrame } from '@agiworkforce/local-runtime-contract';
import { shellTokens } from '../../__tests__/shellTokenGlobals';
import { codeFrame, keyPress, menuShortcutPressed, type PressedKey } from '../frame';

const STRIP = shellTokens.titleStripHeight;
const ROOM = shellTokens.titleStripInset;

const reading = {
  platform: 'darwin' as const,
  fullScreen: false,
  dark: true,
  zoomLevel: 0,
  place: { x: 0, y: 0 },
};

describe('the frame the Code view is told', () => {
  it('keeps the same room for the window buttons as the app page', () => {
    const frame = codeFrame(reading);
    expect(frame).toEqual({
      platform: 'darwin',
      fullScreen: false,
      windowButtons: { width: ROOM, height: STRIP },
      theme: 'dark',
      zoom: 1,
    });
    expect(isAgiCodeFrame(frame)).toBe(true);
  });

  it('gives the room back in full screen, and where the buttons are not over the view', () => {
    const none = { width: 0, height: 0 };
    expect(codeFrame({ ...reading, fullScreen: true })).toMatchObject({
      fullScreen: true,
      windowButtons: none,
    });
    expect(codeFrame({ ...reading, platform: 'linux' }).windowButtons).toEqual(none);
    expect(codeFrame({ ...reading, place: { x: 0, y: STRIP } }).windowButtons).toEqual(none);
    expect(codeFrame({ ...reading, place: { x: ROOM, y: 0 } }).windowButtons).toEqual(none);
  });

  it('keeps the right end free for the window buttons of Windows, wherever the view starts', () => {
    const windows = { ...reading, platform: 'win32' as const };
    const buttons = { width: 138, height: STRIP };
    expect(codeFrame(windows).windowButtons).toEqual(buttons);
    expect(codeFrame({ ...windows, place: { x: ROOM, y: 0 } }).windowButtons).toEqual(buttons);
    const none = { width: 0, height: 0 };
    expect(codeFrame({ ...windows, fullScreen: true }).windowButtons).toEqual(none);
    expect(codeFrame({ ...windows, place: { x: 0, y: STRIP } }).windowButtons).toEqual(none);
  });

  it('measures the room in the pixels of a zoomed view, because the buttons do not zoom', () => {
    const larger = codeFrame({ ...reading, zoomLevel: 2 });
    expect(larger.zoom).toBe(1.44);
    expect(larger.windowButtons.width * larger.zoom).toBeCloseTo(ROOM, -1);
    expect(codeFrame({ ...reading, zoomLevel: -1 }).windowButtons.width).toBeGreaterThan(ROOM);
  });

  it('says light when the app is light', () => {
    expect(codeFrame({ ...reading, dark: false }).theme).toBe('light');
  });
});

const key = (value: Partial<PressedKey> & { key: string }): PressedKey => ({
  code: '',
  control: false,
  meta: false,
  alt: false,
  shift: false,
  ...value,
});

describe('a chord pressed in the Code view', () => {
  it.each([
    [key({ key: 'n', meta: true }), 'host-new-chat', 'code'],
    [key({ key: 'N', meta: true, shift: true }), 'host-new-window', 'app'],
    [key({ key: ',', meta: true }), 'host-settings', 'app'],
    [key({ key: 'w', meta: true }), 'host-close-window', 'code-first'],
    [key({ key: '[', meta: true }), 'host-back', 'code'],
    [key({ key: '{', meta: true, shift: true }), 'host-previous-chat', 'code'],
    [key({ key: 'Tab', control: true }), 'host-next-tab', 'code'],
    [key({ key: 'Tab', control: true, shift: true }), 'host-previous-tab', 'code'],
    [key({ key: '=', meta: true }), 'host-zoom-in', 'app'],
    [key({ key: '+', meta: true, shift: true }), 'host-zoom-in', 'app'],
    [key({ key: 'т', code: 'KeyN', meta: true }), 'host-new-chat', 'code'],
  ])('is recognised as the menu writes it: %j', (input, id, owner) => {
    expect(menuShortcutPressed(input, 'darwin')).toEqual({ id, owner });
  });

  it('uses Control on Windows and Linux', () => {
    expect(menuShortcutPressed(key({ key: 't', control: true }), 'linux')?.id).toBe('host-new-tab');
    expect(menuShortcutPressed(key({ key: 't', meta: true }), 'win32')).toBeNull();
  });

  it('leaves every other key alone', () => {
    for (const input of [
      key({ key: 'n' }),
      key({ key: 'n', meta: true, alt: true }),
      key({ key: 'c', meta: true }),
      key({ key: 'z', code: 'KeyW', meta: true }),
      key({ key: 'F6' }),
    ])
      expect(menuShortcutPressed(input, 'darwin'), JSON.stringify(input)).toBeNull();
  });

  it('is sent by a menu item as the keyboard would send it', () => {
    expect(keyPress('CommandOrControl+Shift+[', 'darwin')).toEqual([
      { type: 'keyDown', keyCode: '[', modifiers: ['meta', 'shift'] },
      { type: 'keyUp', keyCode: '[', modifiers: ['meta', 'shift'] },
    ]);
    expect(keyPress('Ctrl+Tab', 'darwin')[0]?.modifiers).toEqual(['control']);
    expect(keyPress('CommandOrControl+N', 'win32')[0]?.modifiers).toEqual(['control']);
  });

  it('knows every chord of the menu', () => {
    for (const { id, accelerator } of HOST_MENU_SHORTCUTS) {
      const [down] = keyPress(accelerator, 'darwin');
      const has = (name: string) => down!.modifiers!.includes(name as 'meta');
      const input = key({
        key: down!.keyCode === 'Plus' ? '+' : down!.keyCode,
        control: has('control'),
        meta: has('meta'),
        alt: has('alt'),
        shift: has('shift'),
      });
      expect(menuShortcutPressed(input, 'darwin')?.id).toBe(id);
    }
  });
});
