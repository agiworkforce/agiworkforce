import { useContext, useRef, useState, type ReactNode } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
  type ViewInstance,
} from 'react-native';
import { agiEntryRadii } from '@agiworkforce/design-tokens';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { ENTRY_CONTROL_HEIGHT } from './EntryButton';
import { EntryRevealContext, useEntryFieldGroup } from './EntryFieldGroup';
import { entryType } from './entryType';
import { useEntryColors } from './useEntryColors';

interface EntryFieldProps extends Omit<TextInputProps, 'style' | 'onSubmitEditing'> {
  label: string;
  invalid?: boolean;
  trailing?: ReactNode;
  /**
   * Return can arrive before the last keystroke has been drawn, so it hands over what the field
   * holds. The value a page keeps may still be one character short.
   */
  onSubmitText?: (text: string) => void;
}

export function EntryField({
  label,
  invalid = false,
  trailing,
  accessibilityLabel,
  onFocus,
  onBlur,
  onSubmitText,
  ...input
}: EntryFieldProps) {
  const colors = useEntryColors();
  const [focused, setFocused] = useState(false);
  const reveal = useContext(EntryRevealContext);
  const group = useEntryFieldGroup();
  const ownRef = useRef<ViewInstance>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const block = group ?? ownRef;
  return (
    <View ref={ownRef} collapsable={false}>
      <Text style={[entryType.label, styles.label, { color: colors.ink }]}>{label}</Text>
      <View
        testID={input.testID ? `${input.testID}-box` : undefined}
        style={[
          styles.box,
          {
            backgroundColor: colors.ground,
            borderColor: invalid ? colors.danger : focused ? colors.blue : colors.control,
          },
        ]}
      >
        <TextInput
          {...input}
          ref={inputRef}
          accessibilityLabel={accessibilityLabel ?? label}
          placeholderTextColor={colors.control}
          onFocus={(event) => {
            setFocused(true);
            reveal?.focusField(block, inputRef);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            reveal?.blurField(block);
            onBlur?.(event);
          }}
          onSubmitEditing={
            onSubmitText ? (event) => onSubmitText(event.nativeEvent.text) : undefined
          }
          style={[styles.input, { color: colors.ink }]}
        />
        {trailing}
      </View>
    </View>
  );
}

export function EntryPasswordReveal({
  testID,
  shown,
  onToggle,
}: {
  testID: string;
  shown: boolean;
  onToggle: () => void;
}) {
  const colors = useEntryColors();
  return (
    <PressableBox
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={shown ? 'Hide password' : 'Show password'}
      onPress={onToggle}
      style={styles.reveal}
    >
      <Text style={[entryType.label, { color: colors.text }]}>{shown ? 'Hide' : 'Show'}</Text>
    </PressableBox>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: 8 },
  box: {
    minHeight: ENTRY_CONTROL_HEIGHT,
    borderWidth: 1,
    borderRadius: agiEntryRadii.control,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minHeight: ENTRY_CONTROL_HEIGHT - 2,
    paddingHorizontal: 14,
    fontSize: entryType.body.fontSize,
    textAlign: 'left',
  },
  reveal: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
