import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { HOST_FULL_SCREEN_CHANNELS } from '@agiworkforce/local-runtime-contract';
import { followFullScreen, type FullScreenWindow } from '../windowFullScreen';

function shellWindow(url = 'https://agiworkforce.com/chat') {
  const send = vi.fn();
  const events = new EventEmitter();
  const state = { fullScreen: false, destroyed: false };
  const win: FullScreenWindow = {
    isDestroyed: () => state.destroyed,
    isFullScreen: () => state.fullScreen,
    on: (event, listener) => events.on(event, listener),
    webContents: { isDestroyed: () => state.destroyed, getURL: () => url, send },
  };
  followFullScreen(win);
  return { events, send, state };
}

describe('telling the page that its window fills the screen', () => {
  it('says so when it starts and again when it ends', () => {
    const { events, send, state } = shellWindow();
    state.fullScreen = true;
    events.emit('enter-full-screen');
    state.fullScreen = false;
    events.emit('leave-full-screen');
    expect(send.mock.calls).toEqual([
      [HOST_FULL_SCREEN_CHANNELS.changed, true],
      [HOST_FULL_SCREEN_CHANNELS.changed, false],
    ]);
  });

  it('says nothing to a sign-in provider, or to a window that is gone', () => {
    const elsewhere = shellWindow('https://accounts.example.com/');
    elsewhere.events.emit('enter-full-screen');
    expect(elsewhere.send).not.toHaveBeenCalled();
    const gone = shellWindow();
    gone.state.destroyed = true;
    gone.events.emit('leave-full-screen');
    expect(gone.send).not.toHaveBeenCalled();
  });
});
