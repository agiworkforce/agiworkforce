import type { ReactNode } from 'react';
import { StyleSheet, View, type TextProps } from 'react-native';
import { Text } from '@/components/ui/Text';
import { entryType } from './entryType';
import { useEntryColors } from './useEntryColors';

export function EntryHeading({ style, ...props }: TextProps) {
  const colors = useEntryColors();
  return (
    <Text
      accessibilityRole="header"
      {...props}
      style={[entryType.heading, { color: colors.ink }, style]}
    />
  );
}

export function EntryBody({ style, ...props }: TextProps) {
  const colors = useEntryColors();
  return <Text {...props} style={[entryType.body, { color: colors.text }, style]} />;
}

export function EntryNote({ style, ...props }: TextProps) {
  const colors = useEntryColors();
  return <Text {...props} style={[entryType.note, { color: colors.text }, style]} />;
}

export function EntryError({ style, ...props }: TextProps) {
  const colors = useEntryColors();
  return (
    <Text
      accessibilityRole="alert"
      {...props}
      style={[entryType.label, styles.error, { color: colors.danger }, style]}
    />
  );
}

/** A link inside a sentence. It takes the sentence's size, so it never sits off the line. */
export function EntryInlineLink({
  label,
  onPress,
  testID,
  children,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  children: ReactNode;
}) {
  const colors = useEntryColors();
  return (
    <Text
      testID={testID}
      variant="inline"
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={[entryType.note, styles.link, { color: colors.ink }]}
    >
      {children}
    </Text>
  );
}

export function EntryRule({ label }: { label?: string }) {
  const colors = useEntryColors();
  const line = <View style={[styles.line, { backgroundColor: colors.line }]} />;
  if (label === undefined) return <View style={styles.rule}>{line}</View>;
  return (
    <View style={styles.rule}>
      {line}
      <EntryNote>{label}</EntryNote>
      {line}
    </View>
  );
}

const styles = StyleSheet.create({
  error: { fontWeight: '400', marginTop: 8 },
  link: { textDecorationLine: 'underline' },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 16, marginVertical: 20 },
  line: { flex: 1, height: 1 },
});
