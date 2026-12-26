import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGI_CODE_FRAME_CHANNELS,
  AGI_CODE_FRAME_KEY,
  type AgiCodeDesktopFrame,
  type AgiCodeFrame,
} from '@agiworkforce/local-runtime-contract';

const exposed = new Map<string, unknown>();
const renderer = vi.hoisted(() => ({
  invoke: vi.fn(),
  send: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
}));
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (key: string, value: unknown) => exposed.set(key, value) },
  ipcRenderer: renderer,
}));
await import('../viewPreload');

const FRAME: AgiCodeFrame = {
  platform: 'darwin',
  fullScreen: true,
  windowButtons: { width: 0, height: 0 },
  theme: 'light',
  zoom: 1,
};
const frame = exposed.get(AGI_CODE_FRAME_KEY) as AgiCodeDesktopFrame;

beforeEach(() => vi.clearAllMocks());

describe('what the Code view finds in its page', () => {
  it('is one object with three functions', () => {
    expect([...exposed.keys()]).toEqual([AGI_CODE_FRAME_KEY]);
    expect(Object.keys(frame).sort()).toEqual(['ask', 'onChange', 'read']);
  });

  it('reads the frame, and nothing when the shell refuses or answers something else', async () => {
    renderer.invoke.mockResolvedValueOnce(FRAME);
    expect(await frame.read()).toEqual(FRAME);
    expect(renderer.invoke).toHaveBeenCalledWith(AGI_CODE_FRAME_CHANNELS.read);
    renderer.invoke.mockRejectedValueOnce(new Error('Untrusted caller.'));
    expect(await frame.read()).toBeNull();
    renderer.invoke.mockResolvedValueOnce({ ...FRAME, zoom: -1 });
    expect(await frame.read()).toBeNull();
  });

  it('passes on a frame that holds together, until it stops listening', () => {
    const heard = vi.fn();
    const stop = frame.onChange(heard);
    const [channel, listener] = renderer.on.mock.calls[0]!;
    expect(channel).toBe(AGI_CODE_FRAME_CHANNELS.changed);
    listener({}, { ...FRAME, theme: 'system' });
    expect(heard).not.toHaveBeenCalled();
    listener({}, FRAME);
    expect(heard).toHaveBeenCalledExactlyOnceWith(FRAME);
    stop();
    expect(renderer.removeListener).toHaveBeenCalledWith(channel, listener);
  });

  it('keeps a listener that fails from silencing the others, and refuses what is not a function', () => {
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fails = new Error('no');
    frame.onChange(() => {
      throw fails;
    });
    const listener = renderer.on.mock.calls[0]![1];
    expect(() => listener({}, FRAME)).not.toThrow();
    expect(reported).toHaveBeenCalledWith(expect.any(String), fails);
    reported.mockRestore();

    for (const wrong of [null, undefined, 'x', {}])
      expect(() => frame.onChange(wrong as unknown as () => void)).toThrow(TypeError);
    expect(renderer.on).toHaveBeenCalledOnce();
  });

  it('asks for the two places it may ask for', () => {
    frame.ask('home');
    frame.ask('settings');
    for (const other of ['quit', 'https://example.com'])
      frame.ask(other as Parameters<typeof frame.ask>[0]);
    expect(renderer.send.mock.calls).toEqual([
      [AGI_CODE_FRAME_CHANNELS.ask, 'home'],
      [AGI_CODE_FRAME_CHANNELS.ask, 'settings'],
    ]);
  });
});
