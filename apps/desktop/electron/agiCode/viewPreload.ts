/**
 * The preload of the AGI Code view, and all it can do: hear how its window
 * looks, and ask for the app's home or its settings. `codeView.ts` checks who
 * calls and what they send.
 */
import { contextBridge, ipcRenderer } from 'electron';
import {
  AGI_CODE_FRAME_CHANNELS,
  AGI_CODE_FRAME_KEY,
  isAgiCodeAsk,
  isAgiCodeFrame,
  type AgiCodeAsk,
  type AgiCodeDesktopFrame,
  type AgiCodeFrame,
} from '@agiworkforce/local-runtime-contract';

const frame: AgiCodeDesktopFrame = {
  async read(): Promise<AgiCodeFrame | null> {
    const answer: unknown = await ipcRenderer
      .invoke(AGI_CODE_FRAME_CHANNELS.read)
      .catch(() => null);
    return isAgiCodeFrame(answer) ? answer : null;
  },

  onChange(callback: (next: AgiCodeFrame) => void): () => void {
    if (typeof callback !== 'function') throw new TypeError('onChange needs a function');
    const listener = (_event: unknown, next: unknown) => {
      if (!isAgiCodeFrame(next)) return;
      try {
        callback(next);
      } catch (error) {
        console.error('A listener of the desktop frame failed', error);
      }
    };
    ipcRenderer.on(AGI_CODE_FRAME_CHANNELS.changed, listener);
    return () => {
      ipcRenderer.removeListener(AGI_CODE_FRAME_CHANNELS.changed, listener);
    };
  },

  ask(place: AgiCodeAsk): void {
    if (isAgiCodeAsk(place)) ipcRenderer.send(AGI_CODE_FRAME_CHANNELS.ask, place);
  },
};

contextBridge.exposeInMainWorld(AGI_CODE_FRAME_KEY, frame);
