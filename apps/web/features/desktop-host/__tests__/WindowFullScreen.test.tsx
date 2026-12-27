import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HostBridge, HostFullScreen } from '@agiworkforce/local-runtime-contract';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { useWindowFullScreen } from '../hooks/use-window-full-screen';

function shell(initial: boolean | Promise<boolean>) {
  let push: (fullScreen: boolean) => void = () => undefined;
  const stop = vi.fn();
  const fullScreen: HostFullScreen = {
    read: async () => initial,
    onChange: (callback) => {
      push = callback;
      return stop;
    },
  };
  return {
    host: hostBridgeStub({ fullScreen }),
    stop,
    push: (next: boolean) => act(() => push(next)),
  };
}

function Harness({ host }: { host: HostBridge | null }) {
  useWindowFullScreen(host);
  return null;
}

const marked = () => document.documentElement.hasAttribute('data-host-full-screen');
const settled = () => act(async () => undefined);

afterEach(() => document.documentElement.removeAttribute('data-host-full-screen'));

describe('a window that fills the screen', () => {
  it('marks the page that opens in it', async () => {
    render(<Harness host={shell(true).host} />);
    await settled();
    expect(marked()).toBe(true);
  });

  it('marks it when full screen starts and takes the mark away when it ends', async () => {
    const window = shell(false);
    const { unmount } = render(<Harness host={window.host} />);
    await settled();
    expect(marked()).toBe(false);
    window.push(true);
    expect(marked()).toBe(true);
    window.push(false);
    expect(marked()).toBe(false);
    window.push(true);
    unmount();
    expect(marked()).toBe(false);
    expect(window.stop).toHaveBeenCalledOnce();
  });

  it('believes a change over an answer that was asked for before it', async () => {
    let answer: (fullScreen: boolean) => void = () => undefined;
    const window = shell(new Promise((resolve) => (answer = resolve)));
    render(<Harness host={window.host} />);
    window.push(false);
    await act(async () => answer(true));
    expect(marked()).toBe(false);
  });

  it('is left alone in a browser and in an app that does not say', async () => {
    render(<Harness host={null} />);
    render(<Harness host={hostBridgeStub()} />);
    await settled();
    expect(marked()).toBe(false);
  });
});
