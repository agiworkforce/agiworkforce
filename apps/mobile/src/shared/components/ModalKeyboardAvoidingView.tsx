import { useEffect, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

/**
 * Height of the software keyboard above the navigation bar, from React
 * Native's keyboard events, or 0 while it is hidden.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(() =>
    Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0,
  );
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

interface ModalKeyboardAvoidingViewProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** iOS only: the part of the window above the sheet (a page sheet's top gap). */
  iosKeyboardVerticalOffset?: number;
  testID?: string;
}

/**
 * Keeps the bottom of a Modal's content above the keyboard. Android draws
 * every Modal edge to edge, where the window is never resized for the
 * keyboard and KeyboardAvoidingView's height behaviour leaves the content
 * where it was, so the content is padded by the keyboard height instead.
 * The content must already sit above the navigation bar (ModalSafeArea).
 */
export function ModalKeyboardAvoidingView({
  children,
  style,
  iosKeyboardVerticalOffset = 0,
  testID,
}: ModalKeyboardAvoidingViewProps) {
  const keyboardHeight = useKeyboardHeight();
  if (Platform.OS === 'ios') {
    return (
      <KeyboardAvoidingView
        testID={testID}
        behavior="padding"
        keyboardVerticalOffset={iosKeyboardVerticalOffset}
        style={style}
      >
        {children}
      </KeyboardAvoidingView>
    );
  }
  return (
    <View testID={testID} style={[style, { paddingBottom: keyboardHeight }]}>
      {children}
    </View>
  );
}
