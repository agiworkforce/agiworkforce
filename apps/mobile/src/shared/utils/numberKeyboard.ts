import { Platform, type KeyboardTypeOptions } from 'react-native';

/**
 * The keyboard for a field that takes digits. An iPad shows the number pads as a bubble that
 * swallows the first touch beside it, so the button under the field looks dead. Its full keyboard,
 * opened on the digits, lets that touch through and has a Return key.
 */
export function numberKeyboard(pad: 'number-pad' | 'decimal-pad' | 'numeric'): KeyboardTypeOptions {
  return Platform.OS === 'ios' && Platform.isPad ? 'numbers-and-punctuation' : pad;
}
