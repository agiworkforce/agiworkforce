import { useRef } from 'react';
import {
  Platform,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { useFocusedFieldReveal } from '@/src/features/settings/personalization/personalizationFieldReveal';

// The Android build is edge-to-edge, so the screen pads itself for the keyboard
// but nothing scrolls the focused field into the padded viewport. iOS keeps its
// own behaviour and is left alone.
export function useAuthEmailFieldReveal() {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const blockRef = useRef<ViewInstance>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const { reveal, scrollProps } = useFocusedFieldReveal(scrollRef);
  const android = Platform.OS === 'android';

  return {
    scrollRef,
    scrollProps: android ? scrollProps : undefined,
    blockProps: { ref: blockRef, collapsable: false },
    inputProps: {
      ref: inputRef,
      onFocus: android ? () => reveal.focusField(blockRef, inputRef) : undefined,
      onBlur: android ? () => reveal.blurField(blockRef) : undefined,
    },
  };
}
