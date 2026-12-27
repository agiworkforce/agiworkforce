import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Keyboard, Platform, type View, type ViewInstance } from 'react-native';

export type ComposerSurfaceKind = 'screen' | 'modal';

export interface KeyboardSafeComposer {
  behavior: 'padding' | 'height';
  keyboardVerticalOffset: number;
  keyboardVisible: boolean;
  /** Pass as ref and onLayout of the view that contains the KeyboardAvoidingView. */
  screenRef: RefObject<ViewInstance | null>;
  onScreenLayout: () => void;
}

/**
 * The Android build is edge-to-edge, so adjustResize never resizes the window
 * and a screen has to pad itself. A Modal renders into its own native window,
 * where shrinking the view's height is what keeps it on screen.
 */
export function keyboardAvoidingBehavior(kind: ComposerSurfaceKind): 'padding' | 'height' {
  if (Platform.OS === 'ios') return 'padding';
  return kind === 'modal' ? 'height' : 'padding';
}

export function useKeyboardVisible(): boolean {
  // A composer mounted while the keyboard is already up (a screen replaced
  // under it) would otherwise lay out for a closed keyboard until the next
  // keyboard event, leaving the safe-area gap above the keyboard.
  const [visible, setVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  return visible;
}

/**
 * KeyboardAvoidingView measures the keyboard overlap from its frame within its
 * parent, so anything that pushes the whole screen down in the window (the
 * offline banner above every route) leaves the composer that much under the
 * keyboard. The offset is that parent's distance from the top of the window.
 */
export function useKeyboardSafeComposer(
  kind: ComposerSurfaceKind = 'screen',
): KeyboardSafeComposer {
  const keyboardVisible = useKeyboardVisible();
  const screenRef = useRef<ViewInstance>(null);
  const [keyboardVerticalOffset, setKeyboardVerticalOffset] = useState(0);
  const onScreenLayout = useCallback(() => {
    screenRef.current?.measureInWindow((_x, windowTop) => {
      const next = Math.max(0, Math.round(windowTop));
      setKeyboardVerticalOffset((current) => (current === next ? current : next));
    });
  }, []);
  return {
    behavior: keyboardAvoidingBehavior(kind),
    keyboardVerticalOffset,
    keyboardVisible,
    screenRef,
    onScreenLayout,
  };
}
