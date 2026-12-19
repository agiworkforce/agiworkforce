import { useCallback, useRef, useState, type RefObject } from 'react';
import {
  Platform,
  useWindowDimensions,
  type LayoutChangeEvent,
  type TextInput,
} from 'react-native';

/**
 * An iOS page sheet sits below the top of the screen and reports its frame in its own
 * coordinates, while the keyboard reports screen coordinates. KeyboardAvoidingView then
 * pads by the sheet's top gap too little and leaves the footer under the keyboard. The
 * sheet is anchored to the bottom of the screen, so the gap is the height it lacks.
 */
export function pageSheetKeyboardOffset(windowHeight: number, sheetHeight: number | null): number {
  if (Platform.OS !== 'ios' || sheetHeight === null) return 0;
  return Math.max(0, Math.round(windowHeight - sheetHeight));
}

export interface PageSheetKeyboard<T extends TextInput> {
  /** The input to focus once the sheet is on screen; use instead of autoFocus. */
  inputRef: RefObject<T | null>;
  /** Pass to the Modal. */
  onShow: () => void;
  /** Pass to the view that fills the sheet. */
  onSheetLayout: (event: LayoutChangeEvent) => void;
  keyboardVerticalOffset: number;
}

/**
 * The sheet first lays out at the full window height and only then at its presented
 * height, and KeyboardAvoidingView never re-reads a changed offset. An autoFocus keyboard
 * would arrive in between and keep the wrong padding, so focus waits for onShow.
 */
export function usePageSheetKeyboard<T extends TextInput>(): PageSheetKeyboard<T> {
  const { height: windowHeight } = useWindowDimensions();
  const [sheetHeight, setSheetHeight] = useState<number | null>(null);
  const inputRef = useRef<T>(null);
  const onShow = useCallback(() => inputRef.current?.focus(), []);
  const onSheetLayout = useCallback((event: LayoutChangeEvent) => {
    setSheetHeight(event.nativeEvent.layout.height);
  }, []);
  return {
    inputRef,
    onShow,
    onSheetLayout,
    keyboardVerticalOffset: pageSheetKeyboardOffset(windowHeight, sheetHeight),
  };
}
