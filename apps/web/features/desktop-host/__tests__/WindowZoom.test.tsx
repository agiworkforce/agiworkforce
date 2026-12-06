import { render, waitFor } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HostBridge, HostZoom } from '@agiworkforce/local-runtime-contract';
import { useWindowZoom } from '../hooks/use-window-zoom';

const fakeHost = { platform: 'electron-darwin' } as unknown as HostBridge;

function shellHost(initial: number | Promise<number>) {
  let push: (factor: number) => void = () => undefined;
  const stop = vi.fn();
  const zoom: HostZoom = {
    read: vi.fn(async () => initial),
    onChange: vi.fn((callback) => {
      push = callback;
      return stop;
    }),
  };
  const host = { platform: 'electron-darwin', zoom } as unknown as HostBridge;
  return { host, zoom, stop, push: (factor: number) => push(factor) };
}

function setViewport(outer: number, inner: number) {
  Object.defineProperty(window, 'outerWidth', { value: outer, configurable: true, writable: true });
  Object.defineProperty(window, 'innerWidth', { value: inner, configurable: true, writable: true });
}

function Harness({ host }: { host: HostBridge | null }) {
  useWindowZoom(host);
  return null;
}

function zoom(): string {
  return document.documentElement.style.getPropertyValue('--agi-window-zoom');
}

afterEach(() => {
  document.documentElement.style.removeProperty('--agi-window-zoom');
  vi.restoreAllMocks();
});

describe('window zoom', () => {
  it('publishes the ratio of screen pixels to CSS pixels', () => {
    setViewport(1280, 1280);
    render(<Harness host={fakeHost} />);

    expect(zoom()).toBe('1');
  });

  // The reserved strip is CSS pixels and the window buttons over it are not, so
  // a zoomed-out window would slide its brand mark back under the close button.
  it('follows a zoom change', () => {
    setViewport(1280, 1280);
    render(<Harness host={fakeHost} />);

    setViewport(1280, 1066);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(Number(zoom())).toBeCloseTo(1.2, 2);

    setViewport(1280, 1536);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(Number(zoom())).toBeCloseTo(0.833, 2);
  });

  it('falls back to no scaling on a nonsense viewport', () => {
    setViewport(1280, 0);
    render(<Harness host={fakeHost} />);

    expect(zoom()).toBe('1');
  });

  it('publishes nothing in a browser, and clears it on unmount', () => {
    setViewport(1280, 1066);
    const { unmount } = render(<Harness host={null} />);
    expect(zoom()).toBe('');

    unmount();
    const view = render(<Harness host={fakeHost} />);
    expect(zoom()).not.toBe('');

    view.unmount();
    expect(zoom()).toBe('');
  });
});

// Regression for desktop VQ-1: after a window resize the sizes the ratio reads
// are stale, so a shell that holds the zoom factor is the only reliable source.
describe('window zoom from a shell that holds it', () => {
  it('publishes the shell factor and ignores a stale outer to inner ratio', async () => {
    setViewport(1440, 800);
    const shell = shellHost(1);
    render(<Harness host={shell.host} />);

    await waitFor(() => expect(shell.zoom.read).toHaveBeenCalled());
    await waitFor(() => expect(zoom()).toBe('1'));

    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(zoom()).toBe('1');
  });

  it('follows the factor the shell pushes', async () => {
    setViewport(1280, 1280);
    const shell = shellHost(1);
    render(<Harness host={shell.host} />);

    act(() => {
      shell.push(1.2);
    });
    expect(Number(zoom())).toBeCloseTo(1.2, 2);

    act(() => {
      shell.push(0.8333);
    });
    expect(Number(zoom())).toBeCloseTo(0.8333, 3);
  });

  it('does not let the first read overwrite a newer push', async () => {
    setViewport(1280, 1280);
    let resolveRead: (factor: number) => void = () => undefined;
    const shell = shellHost(new Promise<number>((resolve) => (resolveRead = resolve)));
    render(<Harness host={shell.host} />);

    act(() => {
      shell.push(1.44);
    });
    await act(async () => {
      resolveRead(1);
    });

    expect(Number(zoom())).toBeCloseTo(1.44, 2);
  });

  it('reads no zoom as 1, stops listening and clears on unmount', async () => {
    setViewport(1280, 1066);
    const shell = shellHost(1);
    const view = render(<Harness host={shell.host} />);

    act(() => {
      shell.push(0);
    });
    expect(zoom()).toBe('1');

    view.unmount();
    expect(shell.stop).toHaveBeenCalledTimes(1);
    expect(zoom()).toBe('');
  });
});
