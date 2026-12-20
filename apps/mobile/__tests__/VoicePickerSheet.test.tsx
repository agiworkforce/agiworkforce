/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { BackHandler, Dimensions, FlatList, Modal, Platform, StyleSheet, View } from 'react-native';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';

let mockWindowWidth = 750;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 1334, scale: 2, fontScale: 1 }),
}));

const mockSheetProps: { current: Record<string, unknown> | null } = { current: null };
const mockSheetCalls = { snapToIndex: jest.fn(), close: jest.fn() };
const mockSheetState = { index: -1 };

jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  const BottomSheet = React.forwardRef(
    (
      props: {
        children: React.ReactNode;
        onChange?: (index: number) => void;
        onClose?: () => void;
      },
      ref: React.Ref<unknown>,
    ) => {
      mockSheetProps.current = props as Record<string, unknown>;
      React.useImperativeHandle(ref, () => ({
        snapToIndex: (index: number) => mockSheetCalls.snapToIndex(index),
        close: () => {
          mockSheetCalls.close();
          if (mockSheetState.index !== -1) props.onChange?.(-1);
          mockSheetState.index = -1;
          props.onClose?.();
        },
      }));
      return <View testID="bottom-sheet">{props.children}</View>;
    },
  );
  BottomSheet.displayName = 'BottomSheet';
  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetBackdrop: () => null,
    BottomSheetView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});
const mockGetVoicesForLanguage = jest.fn();
jest.mock('@/src/features/voice/services/tts', () => ({
  ...jest.requireActual('@/src/features/voice/services/tts'),
  getVoicesForLanguage: (...args: unknown[]) => mockGetVoicesForLanguage(...args),
}));
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';
import {
  VoicePickerSheet,
  voicePositionLabel,
} from '@/src/features/voice/components/VoicePickerSheet';
import { useSettingsStore } from '@/stores/settingsStore';
import { VOICE_PRESETS } from '@/src/features/voice/voicePresets';
import {
  FORM_SHEET_MAX_HEIGHT_FRACTION,
  FORM_SHEET_MAX_WIDTH,
} from '@/src/shared/layout/sheetPresentation';
import { sheetRadius } from '@/src/ui/theme/tokens';

const METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function layoutPager(view: ReturnType<typeof render>, width: number) {
  fireEvent(view.getByTestId('voice-picker-pager'), 'layout', {
    nativeEvent: { layout: { width, height: 300, x: 0, y: 0 } },
  });
}

function renderSheet(props: Partial<React.ComponentProps<typeof VoicePickerSheet>> = {}) {
  const view = render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <VoicePickerSheet visible onStart={jest.fn()} onDismiss={jest.fn()} {...props} />
    </SafeAreaProvider>,
  );
  if (props.visible !== false) layoutPager(view, 750);
  return view;
}

describe('VoicePickerSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSheetProps.current = null;
    mockSheetState.index = 0;
    mockWindowWidth = 750;
    mockGetVoicesForLanguage.mockReset().mockResolvedValue([]);
    useSettingsStore.setState({
      selectedPresetId: null,
      selectedVoiceId: null,
      speechRate: 1,
      speechPitch: 1,
      hapticsEnabled: false,
    });
  });

  it('is a bottom sheet that sizes to its content and drags down to dismiss', () => {
    renderSheet();

    expect(mockSheetProps.current).toMatchObject({
      enablePanDownToClose: true,
      enableDynamicSizing: true,
    });
  });

  it('opens through its initial index when its first open mounts it, so the open is not lost', () => {
    const view = render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoicePickerSheet visible={false} onStart={jest.fn()} onDismiss={jest.fn()} />
      </SafeAreaProvider>,
    );
    expect(mockSheetProps.current).toBeNull();

    view.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoicePickerSheet visible onStart={jest.fn()} onDismiss={jest.fn()} />
      </SafeAreaProvider>,
    );

    expect(mockSheetProps.current).toMatchObject({ index: 0 });
  });

  it('mounts no backdrop once the sheet has closed, so screen readers and taps skip it', () => {
    const backdrop = () =>
      (
        mockSheetProps.current as { backdropComponent: (props: object) => unknown }
      ).backdropComponent({ animatedIndex: { value: 0 }, animatedPosition: { value: 0 } });
    const view = renderSheet();
    act(() => (mockSheetProps.current as { onChange: (i: number) => void }).onChange(0));
    expect(backdrop()).not.toBeNull();

    view.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoicePickerSheet visible={false} onStart={jest.fn()} onDismiss={jest.fn()} />
      </SafeAreaProvider>,
    );
    act(() => (mockSheetProps.current as { onChange: (i: number) => void }).onChange(-1));

    expect(backdrop()).toBeNull();
  });

  it('draws a grabber from a theme colour and reports a drag-down as a dismissal', () => {
    const onDismiss = jest.fn();
    renderSheet({ onDismiss });
    const props = mockSheetProps.current as {
      handleIndicatorStyle: { backgroundColor: string; width: number; height: number };
      onChange?: (index: number) => void;
      onClose: () => void;
    };

    expect(props.handleIndicatorStyle.backgroundColor).toBeTruthy();
    expect(props.handleIndicatorStyle.width).toBe(36);
    props.onChange?.(0);
    expect(onDismiss).not.toHaveBeenCalled();
    props.onChange?.(-1);
    props.onClose();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('tells the caller it closed when Back arrives before the opening animation settles', () => {
    mockSheetState.index = -1;
    const remove = jest.fn();
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(() => ({ remove }));
    const onDismiss = jest.fn();
    renderSheet({ onDismiss });
    const handler = add.mock.calls.at(-1)?.[1] as () => boolean;

    expect(handler()).toBe(true);
    expect(mockSheetCalls.close).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });

  it('closes the sheet when it is hidden by the caller', () => {
    const view = renderSheet({ visible: true });
    view.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoicePickerSheet visible={false} onStart={jest.fn()} onDismiss={jest.fn()} />
      </SafeAreaProvider>,
    );

    expect(mockSheetCalls.close).toHaveBeenCalled();
  });

  it('does not mount the sheet until the picker is first opened', () => {
    renderSheet({ visible: false });

    expect(mockSheetProps.current).toBeNull();
  });

  it('announces which voice is showing', () => {
    expect(voicePositionLabel(0, 9)).toBe('Voice 1 of 9');
    const { getByLabelText } = renderSheet();

    expect(getByLabelText('Voices').props.accessibilityValue).toEqual({
      text: voicePositionLabel(0, VOICE_PRESETS.length),
    });
  });

  it('moves the announced position when the list pages to the next voice', () => {
    const { getByLabelText } = renderSheet();

    fireEvent(getByLabelText('Voices'), 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 750, y: 0 } },
    });

    expect(getByLabelText('Voices').props.accessibilityValue).toEqual({
      text: voicePositionLabel(1, VOICE_PRESETS.length),
    });
  });

  it('shows the picker title and a Start Voice commit action', () => {
    const { getByText } = renderSheet();
    getByText('Choose your voice');
    getByText('Start Voice');
  });

  it('renders each preset with its name and description', () => {
    const { getByText } = renderSheet();
    for (const preset of VOICE_PRESETS) {
      getByText(preset.name);
      getByText(preset.description);
    }
  });

  it('commits the highlighted voice and starts on Start Voice', () => {
    const onStart = jest.fn();
    const { getByLabelText } = renderSheet({ onStart });
    const first = VOICE_PRESETS[0]!;

    fireEvent.press(getByLabelText(`Start voice with ${first.name}`));

    expect(useSettingsStore.getState().selectedPresetId).toBe(first.id);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('applies the preset speed, pitch and installed voice that the Voice settings apply', async () => {
    const preset = VOICE_PRESETS[1]!;
    const matchingVoice = {
      identifier: 'com.apple.voice.match',
      name: preset.voiceKeywords[0]!,
      quality: 'Default',
      language: 'en-US',
    };
    mockGetVoicesForLanguage.mockResolvedValue([matchingVoice]);
    const onStart = jest.fn();
    const { getByLabelText } = renderSheet({ onStart });
    await waitFor(() => expect(mockGetVoicesForLanguage).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent(getByLabelText('Voices'), 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 750, y: 0 } },
    });
    fireEvent.press(getByLabelText(`Start voice with ${preset.name}`));

    const settings = useSettingsStore.getState();
    expect(settings.selectedPresetId).toBe(preset.id);
    expect(settings.speechRate).toBe(preset.rate);
    expect(settings.speechPitch).toBe(preset.pitch);
    expect(settings.selectedVoiceId).toBe(matchingVoice.identifier);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('keeps the chosen system voice when the installed voices could not be read', async () => {
    mockGetVoicesForLanguage.mockRejectedValue(new Error('no voices'));
    useSettingsStore.setState({ selectedVoiceId: 'com.apple.voice.kept' });
    const first = VOICE_PRESETS[0]!;
    const { getByLabelText } = renderSheet();
    await waitFor(() => expect(mockGetVoicesForLanguage).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.press(getByLabelText(`Start voice with ${first.name}`));

    const settings = useSettingsStore.getState();
    expect(settings.selectedPresetId).toBe(first.id);
    expect(settings.speechRate).toBe(first.rate);
    expect(settings.speechPitch).toBe(first.pitch);
    expect(settings.selectedVoiceId).toBe('com.apple.voice.kept');
  });

  it('does NOT change the saved voice when dismissed', () => {
    const existing = VOICE_PRESETS[1]!;
    useSettingsStore.setState({ selectedPresetId: existing.id });
    const onStart = jest.fn();
    const onDismiss = jest.fn();
    const { getByLabelText } = renderSheet({ onStart, onDismiss });

    fireEvent.press(getByLabelText('Close voice picker'));

    expect(useSettingsStore.getState().selectedPresetId).toBe(existing.id);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('closes on the hardware back button only while it is open', () => {
    const remove = jest.fn();
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(() => ({ remove }));
    const onDismiss = jest.fn();
    const view = renderSheet({ visible: false, onDismiss });
    expect(add).not.toHaveBeenCalled();

    view.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoicePickerSheet visible onStart={jest.fn()} onDismiss={onDismiss} />
      </SafeAreaProvider>,
    );
    const handler = add.mock.calls.at(-1)?.[1] as () => boolean;

    expect(add).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    expect(handler()).toBe(true);
    expect(mockSheetCalls.close).toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    view.rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoicePickerSheet visible={false} onStart={jest.fn()} onDismiss={onDismiss} />
      </SafeAreaProvider>,
    );
    expect(remove).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });
  describe('starting a voice, which asks for the microphone the first time', () => {
    const originalOS = Platform.OS;
    function setPlatform(os: 'ios' | 'android') {
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
    }

    afterEach(() => {
      jest.useRealTimers();
      Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
    });

    it('on Android takes the sheet out of the tree before the start handler runs', () => {
      setPlatform('android');
      jest.useFakeTimers();
      const onStart = jest.fn();
      const view = renderSheet({ onStart });
      expect(view.queryByTestId('bottom-sheet')).toBeTruthy();

      fireEvent.press(view.getByLabelText(`Start voice with ${VOICE_PRESETS[0]!.name}`));

      expect(view.queryByTestId('bottom-sheet')).toBeNull();
      expect(onStart).not.toHaveBeenCalled();
      expect(mockSheetCalls.close).not.toHaveBeenCalled();

      act(() => jest.runOnlyPendingTimers());
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('on Android commits the highlighted voice and starts once on a double tap', () => {
      setPlatform('android');
      jest.useFakeTimers();
      const onStart = jest.fn();
      const view = renderSheet({ onStart });
      const start = view.getByLabelText(`Start voice with ${VOICE_PRESETS[0]!.name}`);

      act(() => {
        fireEvent.press(start);
        fireEvent.press(start);
      });
      act(() => jest.runOnlyPendingTimers());

      expect(onStart).toHaveBeenCalledTimes(1);
      expect(useSettingsStore.getState().selectedPresetId).toBe(VOICE_PRESETS[0]!.id);
    });

    it('on Android draws a fresh open sheet the next time the picker is shown', () => {
      setPlatform('android');
      jest.useFakeTimers();
      const onStart = jest.fn();
      const view = renderSheet({ onStart });
      fireEvent.press(view.getByLabelText(`Start voice with ${VOICE_PRESETS[0]!.name}`));
      act(() => jest.runOnlyPendingTimers());
      view.rerender(
        <SafeAreaProvider initialMetrics={METRICS}>
          <VoicePickerSheet visible={false} onStart={onStart} onDismiss={jest.fn()} />
        </SafeAreaProvider>,
      );
      expect(view.queryByTestId('bottom-sheet')).toBeNull();

      view.rerender(
        <SafeAreaProvider initialMetrics={METRICS}>
          <VoicePickerSheet visible onStart={onStart} onDismiss={jest.fn()} />
        </SafeAreaProvider>,
      );

      expect(view.queryByTestId('bottom-sheet')).toBeTruthy();
      expect(mockSheetProps.current).toMatchObject({ index: 0 });
    });

    it('on iOS closes the sheet and then starts, in the same tick', () => {
      setPlatform('ios');
      const order: string[] = [];
      mockSheetCalls.close.mockImplementationOnce(() => order.push('close'));
      const onStart = jest.fn(() => order.push('start'));
      const view = renderSheet({ onStart });

      fireEvent.press(view.getByLabelText(`Start voice with ${VOICE_PRESETS[0]!.name}`));

      expect(view.queryByTestId('bottom-sheet')).toBeTruthy();
      expect(order).toEqual(['close', 'start']);
    });
  });

  describe('on an iPad window beside the permanent sidebar', () => {
    const PANE = 520;
    const WINDOW = 1032;
    const originalOS = Platform.OS;
    const realDimensionsGet = Dimensions.get.bind(Dimensions);
    let screenSpy: jest.SpyInstance | null = null;

    function setScreen(width: number, height: number) {
      screenSpy?.mockRestore();
      screenSpy = jest
        .spyOn(Dimensions, 'get')
        .mockImplementation((dim) =>
          dim === 'screen' ? { width, height, scale: 2, fontScale: 1 } : realDimensionsGet(dim),
        );
    }

    beforeEach(() => {
      setScreen(1376, 1032);
      mockWindowWidth = WINDOW;
    });

    afterEach(() => {
      screenSpy?.mockRestore();
      screenSpy = null;
      Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
    });

    it('draws the pages on the first frame at the form sheet width, then follows the measured list', () => {
      const view = render(
        <SafeAreaProvider initialMetrics={METRICS}>
          <VoicePickerSheet visible onStart={jest.fn()} onDismiss={jest.fn()} />
        </SafeAreaProvider>,
      );
      const seeded = view.UNSAFE_getByType(FlatList).props.getItemLayout as (
        data: unknown,
        index: number,
      ) => { length: number };
      expect(seeded(null, 1).length).toBe(FORM_SHEET_MAX_WIDTH);

      layoutPager(view, PANE);
      const measured = view.UNSAFE_getByType(FlatList).props.getItemLayout as (
        data: unknown,
        index: number,
      ) => { length: number };
      expect(measured(null, 1).length).toBe(PANE);
    });

    it('draws the pages at the window width on a phone before the list is measured', () => {
      setScreen(402, 874);
      mockWindowWidth = 402;
      const view = render(
        <SafeAreaProvider initialMetrics={METRICS}>
          <VoicePickerSheet visible onStart={jest.fn()} onDismiss={jest.fn()} />
        </SafeAreaProvider>,
      );

      const getItemLayout = view.UNSAFE_getByType(FlatList).props.getItemLayout as (
        data: unknown,
        index: number,
      ) => { length: number; offset: number };
      expect(getItemLayout(null, 1)).toMatchObject({ length: 402, offset: 402 });
    });

    it('sizes every page and its offset to the measured list, not to the window', () => {
      const view = renderSheet();
      layoutPager(view, PANE);

      const list = view.UNSAFE_getByType(FlatList);
      const getItemLayout = list.props.getItemLayout as (
        data: unknown,
        index: number,
      ) => { length: number; offset: number; index: number };
      expect(getItemLayout(null, 1)).toEqual({ length: PANE, offset: PANE, index: 1 });

      const pageWidths = view
        .UNSAFE_getAllByType(View)
        .map((node) => StyleSheet.flatten(node.props.style)?.width)
        .filter((width) => width === PANE || width === WINDOW);
      expect(pageWidths.length).toBeGreaterThan(0);
      expect(pageWidths.every((width) => width === PANE)).toBe(true);
    });

    it('turns one swipe of the list into the next voice', () => {
      const view = renderSheet();
      layoutPager(view, PANE);

      fireEvent(view.getByLabelText('Voices'), 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { x: PANE, y: 0 } },
      });

      expect(view.getByLabelText('Voices').props.accessibilityValue).toEqual({
        text: voicePositionLabel(1, VOICE_PRESETS.length),
      });
    });

    it('opens as a centred form sheet over the whole window instead of a bottom sheet', () => {
      const view = renderSheet();

      expect(mockSheetProps.current).toBeNull();
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(true);
      expect(view.getByTestId('voice-picker-scrim', { includeHiddenElements: true })).toBeTruthy();
      const card = view.getByTestId('voice-picker-sheet');
      expect(StyleSheet.flatten(card.props.style)).toMatchObject({
        width: FORM_SHEET_MAX_WIDTH,
        maxHeight: Math.round(1334 * FORM_SHEET_MAX_HEIGHT_FRACTION),
        borderRadius: sheetRadius,
      });
      expect(card.props.accessibilityViewIsModal).toBe(true);
    });

    it('tells the caller it closed from the close button and from the dimmed window', () => {
      const onDismiss = jest.fn();
      const view = renderSheet({ onDismiss });

      fireEvent.press(view.getByLabelText('Close voice picker'));
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(false);
      expect(onDismiss).toHaveBeenCalledTimes(1);

      view.rerender(
        <SafeAreaProvider initialMetrics={METRICS}>
          <VoicePickerSheet visible={false} onStart={jest.fn()} onDismiss={onDismiss} />
        </SafeAreaProvider>,
      );
      view.rerender(
        <SafeAreaProvider initialMetrics={METRICS}>
          <VoicePickerSheet visible onStart={jest.fn()} onDismiss={onDismiss} />
        </SafeAreaProvider>,
      );
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(true);

      fireEvent.press(view.getByTestId('voice-picker-scrim', { includeHiddenElements: true }));
      expect(onDismiss).toHaveBeenCalledTimes(2);
    });

    it('on iOS starts the voice only once the form sheet has been dismissed', () => {
      Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
      const onStart = jest.fn();
      const view = renderSheet({ onStart });

      fireEvent.press(view.getByLabelText(`Start voice with ${VOICE_PRESETS[0]!.name}`));

      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(false);
      expect(onStart).not.toHaveBeenCalled();

      act(() => view.UNSAFE_getByType(Modal).props.onDismiss());
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('still starts the voice when the caller hides the picker as it is dismissed', () => {
      Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
      const onStart = jest.fn();
      function Caller() {
        const [visible, setVisible] = React.useState(true);
        return (
          <SafeAreaProvider initialMetrics={METRICS}>
            <VoicePickerSheet
              visible={visible}
              onStart={() => {
                setVisible(false);
                onStart();
              }}
              onDismiss={() => setVisible(false)}
            />
          </SafeAreaProvider>
        );
      }
      const view = render(<Caller />);
      layoutPager(view, PANE);

      fireEvent.press(view.getByLabelText(`Start voice with ${VOICE_PRESETS[0]!.name}`));
      expect(onStart).not.toHaveBeenCalled();

      act(() => view.UNSAFE_getByType(Modal).props.onDismiss());
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    function rerenderSheet(
      view: ReturnType<typeof render>,
      props: React.ComponentProps<typeof VoicePickerSheet>,
    ) {
      view.rerender(
        <SafeAreaProvider initialMetrics={METRICS}>
          <VoicePickerSheet {...props} />
        </SafeAreaProvider>,
      );
    }

    it('tells the caller it closed when the window widens to a card under an open bottom sheet', () => {
      mockWindowWidth = 744;
      const onDismiss = jest.fn();
      const view = renderSheet({ onDismiss });
      expect(view.queryByTestId('bottom-sheet')).toBeTruthy();

      mockWindowWidth = WINDOW;
      rerenderSheet(view, { visible: true, onStart: jest.fn(), onDismiss });

      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(view.UNSAFE_getByType(Modal).props.visible).toBe(false);
    });

    it('on Android opens the card after a voice started from the bottom sheet and the window widened', () => {
      Object.defineProperty(Platform, 'OS', { get: () => 'android', configurable: true });
      jest.useFakeTimers();
      try {
        mockWindowWidth = 744;
        const onStart = jest.fn();
        const onDismiss = jest.fn();
        const view = renderSheet({ onStart, onDismiss });
        fireEvent.press(view.getByLabelText(`Start voice with ${VOICE_PRESETS[0]!.name}`));
        act(() => jest.runOnlyPendingTimers());
        expect(onStart).toHaveBeenCalledTimes(1);
        rerenderSheet(view, { visible: false, onStart, onDismiss });

        mockWindowWidth = WINDOW;
        rerenderSheet(view, { visible: false, onStart, onDismiss });
        rerenderSheet(view, { visible: true, onStart, onDismiss });

        expect(view.UNSAFE_getByType(Modal).props.visible).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps the bottom sheet edge to edge on a phone window', () => {
      setScreen(402, 874);
      mockWindowWidth = 402;
      renderSheet();

      expect(mockSheetProps.current).toMatchObject({ style: { marginHorizontal: 0 } });
    });
  });
});
