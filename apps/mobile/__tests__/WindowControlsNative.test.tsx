import fs from 'fs';
import path from 'path';
import React from 'react';
import { AppState, Dimensions, NativeModules, Platform, Text } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import {
  headerWindowInsets,
  NO_WINDOW_CONTROLS_INSET,
  readWindowControlsInset,
  resetWindowControlsInsetForTests,
  useWindowControlsInset,
} from '@/src/platform/windowControls';

const nativeRoot = path.join(__dirname, '..', 'native', 'ios');
const readNative = (relPath: string) => fs.readFileSync(path.join(nativeRoot, relPath), 'utf8');

describe('AGIWindowControls native module', () => {
  it('is copied into the app target by the native modules plugin', () => {
    const plugin = readNative('withAGINativeModulesIOS.cjs');
    const list = plugin.slice(
      plugin.indexOf('const TOP_LEVEL_FILES = ['),
      plugin.indexOf('];', plugin.indexOf('const TOP_LEVEL_FILES = [')),
    );
    expect(list).toContain("'AGIWindowControls.m'");
    expect(list).toContain("'AGIWindowControls.swift'");
  });

  it('declares the same selector in the bridge and the Swift class', () => {
    const bridge = readNative('AGIWindowControls.m');
    const swift = readNative('AGIWindowControls.swift');
    expect(bridge).toContain('RCT_EXTERN_MODULE(AGIWindowControls, NSObject)');
    expect(bridge).toMatch(
      /RCT_EXTERN_METHOD\(getInsets:\(RCTPromiseResolveBlock\)resolve\s+reject:/,
    );
    expect(swift).toContain('@objc(AGIWindowControls)');
    expect(swift).toContain('@objc(getInsets:reject:)');
  });

  it('reads the corner-adapted safe area on the main thread, only on iOS 26 and later', () => {
    const swift = readNative('AGIWindowControls.swift');
    expect(swift).toContain('#available(iOS 26.0, *)');
    expect(swift).toContain('.safeArea(cornerAdaptation: .horizontal)');
    expect(swift).toContain('view.safeAreaInsets');
    expect(swift).toContain('DispatchQueue.main.async');
  });

  it('reports no inset on anything but an iPad', () => {
    expect(readNative('AGIWindowControls.swift')).toContain(
      'guard view.traitCollection.userInterfaceIdiom == .pad else { return zero }',
    );
  });
});

describe('readWindowControlsInset', () => {
  const original = NativeModules.AGIWindowControls;
  const originalOS = Platform.OS;

  afterEach(() => {
    NativeModules.AGIWindowControls = original;
    Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
  });

  it('returns the native answer on iOS', async () => {
    NativeModules.AGIWindowControls = {
      getInsets: jest.fn().mockResolvedValue({ top: 0, leading: 74, trailing: 0 }),
    };
    await expect(readWindowControlsInset()).resolves.toEqual({ top: 0, leading: 74, trailing: 0 });
  });

  it('draws headers as before when the build has no module', async () => {
    NativeModules.AGIWindowControls = undefined;
    await expect(readWindowControlsInset()).resolves.toBe(NO_WINDOW_CONTROLS_INSET);
  });

  it('never asks on Android, which has no window controls', async () => {
    const getInsets = jest.fn().mockResolvedValue({ top: 0, leading: 74, trailing: 0 });
    NativeModules.AGIWindowControls = { getInsets };
    Object.defineProperty(Platform, 'OS', { get: () => 'android', configurable: true });

    await expect(readWindowControlsInset()).resolves.toBe(NO_WINDOW_CONTROLS_INSET);
    expect(getInsets).not.toHaveBeenCalled();
  });

  it('treats a malformed or negative answer as no inset', async () => {
    NativeModules.AGIWindowControls = {
      getInsets: jest.fn().mockResolvedValue({ top: -3, leading: 'wide', trailing: Number.NaN }),
    };
    await expect(readWindowControlsInset()).resolves.toEqual(NO_WINDOW_CONTROLS_INSET);
  });

  it('falls back to no inset when the module fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    NativeModules.AGIWindowControls = {
      getInsets: jest.fn().mockRejectedValue(new Error('no window')),
    };
    await expect(readWindowControlsInset()).resolves.toEqual(NO_WINDOW_CONTROLS_INSET);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('headerWindowInsets', () => {
  const inset = { top: 0, leading: 74, trailing: 12 };

  it('moves a header that starts at the window edge', () => {
    expect(headerWindowInsets(inset, false)).toEqual({ leading: 74, trailing: 12 });
  });

  it('leaves the leading side to the pinned sidebar', () => {
    expect(headerWindowInsets(inset, true)).toEqual({ leading: 0, trailing: 12 });
  });
});

describe('useWindowControlsInset', () => {
  const original = NativeModules.AGIWindowControls;
  const startingWindow = Dimensions.get('window');
  const startingScreen = Dimensions.get('screen');

  function Probe() {
    const { leading } = useWindowControlsInset();
    return <Text testID="leading">{String(leading)}</Text>;
  }

  beforeEach(() => resetWindowControlsInsetForTests());

  afterEach(() => {
    NativeModules.AGIWindowControls = original;
    act(() => Dimensions.set({ window: startingWindow, screen: startingScreen }));
    resetWindowControlsInsetForTests();
  });

  it('returns zeros when the module is missing', () => {
    NativeModules.AGIWindowControls = undefined;
    const screen = render(<Probe />);
    expect(screen.getByTestId('leading')).toHaveTextContent('0');
  });

  it('asks again when the window is resized and keeps the newest answer', async () => {
    const getInsets = jest
      .fn()
      .mockResolvedValueOnce({ top: 0, leading: 0, trailing: 0 })
      .mockResolvedValueOnce({ top: 0, leading: 74, trailing: 0 });
    NativeModules.AGIWindowControls = { getInsets };
    const screen = render(<Probe />);
    await waitFor(() => expect(getInsets).toHaveBeenCalledTimes(1));

    const windowed = { ...startingWindow, width: 900, height: 700 };
    act(() => Dimensions.set({ window: windowed, screen: startingScreen }));

    await waitFor(() => expect(screen.getByTestId('leading')).toHaveTextContent('74'));
    expect(getInsets).toHaveBeenCalledTimes(2);
  });

  it('asks once per window size however many headers are mounted', async () => {
    const getInsets = jest.fn().mockResolvedValue({ top: 0, leading: 74, trailing: 0 });
    NativeModules.AGIWindowControls = { getInsets };
    const screen = render(
      <>
        <Probe />
        <Probe />
        <Probe />
      </>,
    );

    await waitFor(() => expect(screen.getAllByText('74')).toHaveLength(3));
    expect(getInsets).toHaveBeenCalledTimes(1);
  });

  it('asks again at the same size after a failed read', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const getInsets = jest
      .fn()
      .mockRejectedValueOnce(new Error('no window yet'))
      .mockResolvedValueOnce({ top: 0, leading: 74, trailing: 0 });
    NativeModules.AGIWindowControls = { getInsets };
    const first = render(<Probe />);
    await waitFor(() => expect(getInsets).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(first.getByTestId('leading')).toHaveTextContent('0');
    first.unmount();

    const second = render(<Probe />);

    await waitFor(() => expect(second.getByTestId('leading')).toHaveTextContent('74'));
    expect(getInsets).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('asks again when the app returns to the foreground', async () => {
    const listeners: ((state: string) => void)[] = [];
    const addListener = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, handler) => {
        listeners.push(handler as (state: string) => void);
        return { remove: jest.fn() } as never;
      });
    const getInsets = jest
      .fn()
      .mockResolvedValueOnce({ top: 0, leading: 0, trailing: 0 })
      .mockResolvedValueOnce({ top: 0, leading: 74, trailing: 0 });
    NativeModules.AGIWindowControls = { getInsets };
    const screen = render(<Probe />);
    await waitFor(() => expect(getInsets).toHaveBeenCalledTimes(1));

    act(() => listeners.forEach((listener) => listener('active')));

    await waitFor(() => expect(screen.getByTestId('leading')).toHaveTextContent('74'));
    addListener.mockRestore();
  });
});
