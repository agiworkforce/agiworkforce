import { HOST_FULL_SCREEN_CHANNELS } from '@agiworkforce/local-runtime-contract';
import { showsTrustedPage } from './permissionPolicy';

export interface FullScreenWindow {
  isDestroyed(): boolean;
  isFullScreen(): boolean;
  on(event: 'enter-full-screen' | 'leave-full-screen', listener: () => void): unknown;
  readonly webContents: {
    isDestroyed(): boolean;
    getURL(): string;
    send(channel: string, ...args: unknown[]): void;
  };
}

/** Tells the app's own page when its window starts or stops filling the screen. */
export function followFullScreen(win: FullScreenWindow): void {
  const tell = (): void => {
    if (win.isDestroyed() || !showsTrustedPage(win.webContents)) return;
    win.webContents.send(HOST_FULL_SCREEN_CHANNELS.changed, win.isFullScreen());
  };
  win.on('enter-full-screen', tell);
  win.on('leave-full-screen', tell);
}
