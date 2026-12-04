import { createRef } from 'react';
import { Platform } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import type BottomSheet from '@gorhom/bottom-sheet';
import { getTabletLayout, type ShellMetrics } from '../../hooks/useTabletLayout';
import {
  FORM_SHEET_MAX_HEIGHT_FRACTION,
  FORM_SHEET_MAX_WIDTH,
  FORM_SHEET_WINDOW_MARGIN,
  MENU_CARD_MAX_WIDTH,
  getSheetPresentation,
  useFormSheet,
} from '../sheetPresentation';
import { sheetRadius } from '@/src/ui/theme/tokens';

function presentationFor(window: ShellMetrics, screen: ShellMetrics = window) {
  return getSheetPresentation(getTabletLayout(window, screen));
}

describe('getSheetPresentation', () => {
  // Point sizes as the devices report them, so a wrong threshold shows up as
  // the wrong sheet on a named device.
  it.each([
    ['iPhone 15 Pro, portrait', { width: 393, height: 852 }, undefined],
    ['iPhone 15 Pro, landscape', { width: 852, height: 393 }, undefined],
    ['iPhone 15 Pro Max, landscape', { width: 932, height: 430 }, undefined],
    ['iPad mini, portrait', { width: 744, height: 1133 }, undefined],
    [
      'iPad Pro 13-inch, a third of the screen in Split View',
      { width: 375, height: 1032 },
      { width: 1376, height: 1032 },
    ],
    [
      'iPad Pro 13-inch, half the screen in Split View',
      { width: 683, height: 1032 },
      { width: 1376, height: 1032 },
    ],
  ])('keeps the bottom sheet on %s', (_name, window, screen) => {
    expect(presentationFor(window, screen)).toEqual({ kind: 'bottom' });
  });

  it.each([
    ['iPad Pro 13-inch, portrait', { width: 1032, height: 1376 }, undefined],
    ['iPad Pro 13-inch, landscape', { width: 1376, height: 1032 }, undefined],
    ['iPad Air 11-inch, landscape', { width: 1180, height: 820 }, undefined],
    [
      'iPad Pro 13-inch, Stage Manager window',
      { width: 900, height: 700 },
      { width: 1376, height: 1032 },
    ],
  ])('presents a centred form sheet on %s', (_name, window, screen) => {
    expect(presentationFor(window, screen)).toEqual({
      kind: 'form',
      width: FORM_SHEET_MAX_WIDTH,
      menuWidth: MENU_CARD_MAX_WIDTH,
      maxHeight: Math.round(window.height * FORM_SHEET_MAX_HEIGHT_FRACTION),
      margin: FORM_SHEET_WINDOW_MARGIN,
      borderRadius: sheetRadius,
    });
  });

  it('never lets the card reach the window edges of a short window', () => {
    const presentation = presentationFor(
      { width: 900, height: 120 },
      { width: 1376, height: 1032 },
    );

    expect(presentation).toMatchObject({
      kind: 'form',
      maxHeight: 120 - FORM_SHEET_WINDOW_MARGIN * 2,
    });
  });

  it('keeps the menu card narrower than the form sheet', () => {
    expect(MENU_CARD_MAX_WIDTH).toBeLessThan(FORM_SHEET_MAX_WIDTH);
  });
});

describe('useFormSheet', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
    jest.useRealTimers();
  });

  function mount(enabled = true) {
    const ref = createRef<BottomSheet>();
    const forwardedRef = createRef<BottomSheet>();
    const onOpen = jest.fn();
    const onClose = jest.fn();
    const hook = renderHook(
      ({ on }: { on: boolean }) =>
        useFormSheet({ enabled: on, ref, forwardedRef, onOpen, onClose }),
      { initialProps: { on: enabled } },
    );
    return { ref, forwardedRef, onOpen, onClose, hook };
  }

  it('opens and closes through the BottomSheet handle its callers already hold', () => {
    const { ref, onOpen, onClose, hook } = mount();

    act(() => ref.current?.snapToIndex(0));
    expect(hook.result.current.visible).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);

    act(() => ref.current?.expand());
    expect(onOpen).toHaveBeenCalledTimes(1);

    act(() => ref.current?.close());
    expect(hook.result.current.visible).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => ref.current?.close());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('treats a snap to -1 as a close', () => {
    const { ref, onClose, hook } = mount();

    act(() => ref.current?.snapToIndex(0));
    act(() => ref.current?.snapToIndex(-1));

    expect(hook.result.current.visible).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves the ref to the bottom sheet when it is not a form sheet', () => {
    const { ref, forwardedRef, onClose, hook } = mount(false);

    expect(ref.current).toBeNull();
    expect(forwardedRef.current).toBeNull();
    expect(hook.result.current.visible).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens from the ref its callers hold while it is the card, and leaves it after', () => {
    const { forwardedRef, onOpen, hook } = mount();

    act(() => forwardedRef.current?.snapToIndex(0));
    expect(hook.result.current.visible).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);

    hook.rerender({ on: false });
    expect(forwardedRef.current).toBeNull();
  });

  it('resets the open state a bottom sheet left behind when the window widens to the card', () => {
    const { ref, onClose, hook } = mount(false);

    hook.rerender({ on: true });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(hook.result.current.visible).toBe(false);

    hook.rerender({ on: true });
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => ref.current?.snapToIndex(0));
    expect(hook.result.current.visible).toBe(true);
  });

  it('does not report a close when it first mounts as the card', () => {
    const { onClose } = mount();

    expect(onClose).not.toHaveBeenCalled();
  });

  it('runs what waited for the dismissal when the card leaves the tree before it', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    const { ref, hook } = mount();
    const launch = jest.fn();
    const later = jest.fn();

    act(() => ref.current?.snapToIndex(0));
    act(() => hook.result.current.closeThen(launch));
    hook.rerender({ on: false });
    expect(launch).toHaveBeenCalledTimes(1);

    hook.rerender({ on: true });
    act(() => hook.result.current.closeThen(later));
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('closes when the window narrows to compact while the card is up', () => {
    const { ref, onClose, hook } = mount();

    act(() => ref.current?.snapToIndex(0));
    hook.rerender({ on: false });

    expect(hook.result.current.visible).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(ref.current).toBeNull();
  });

  it('on iOS starts a system screen only once the modal has been dismissed', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    const { ref, hook } = mount();
    const launch = jest.fn();

    act(() => ref.current?.snapToIndex(0));
    act(() => hook.result.current.closeThen(launch));

    expect(hook.result.current.visible).toBe(false);
    expect(launch).not.toHaveBeenCalled();

    act(() => hook.result.current.onDismiss());
    expect(launch).toHaveBeenCalledTimes(1);

    act(() => hook.result.current.onDismiss());
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it('on Android starts a system screen once the hide has committed', () => {
    jest.useFakeTimers();
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    const { ref, hook } = mount();
    const launch = jest.fn();

    act(() => ref.current?.snapToIndex(0));
    act(() => hook.result.current.closeThen(launch));
    expect(launch).not.toHaveBeenCalled();

    act(() => jest.runOnlyPendingTimers());
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it('starts a system screen at once when the card is already closed', () => {
    const { hook } = mount();
    const launch = jest.fn();

    act(() => hook.result.current.closeThen(launch));

    expect(launch).toHaveBeenCalledTimes(1);
  });
});
