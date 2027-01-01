import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { agiEntryRadii } from '@agiworkforce/design-tokens';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { EntryNote } from './EntryText';
import { entryType } from './entryType';
import { useEntryColors } from './useEntryColors';

export const ENTRY_CONTROL_HEIGHT = 48;

interface EntryButtonProps {
  label: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** Work this button started is running: it keeps its place and says so. */
  busy?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * The page's one main step. `unready` is for an answer that is still missing: it looks off, but the
 * press arrives, so the page can say what is missing. A button that swallows a touch looks broken.
 */
export function EntryButton({
  label,
  onPress,
  testID,
  accessibilityLabel,
  disabled = false,
  busy = false,
  unready = false,
  style,
}: EntryButtonProps & { unready?: boolean }) {
  const colors = useEntryColors();
  const blocked = disabled || busy;
  const off = blocked || unready;
  return (
    <PressableBox
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: blocked, busy }}
      // Announced as unavailable, a screen reader may keep the press that says what is missing.
      accessibilityHint={unready && !blocked ? 'An answer is still missing.' : undefined}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        off
          ? { backgroundColor: colors.disabled }
          : {
              backgroundColor: pressed ? colors.bluePressed : colors.blue,
              boxShadow: colors.blueEdge,
            },
        style,
      ]}
    >
      {busy ? (
        <LoadingIndicator />
      ) : (
        <Text
          style={[
            entryType.control,
            styles.mainLabel,
            { color: off ? colors.text : colors.onBlue },
          ]}
        >
          {label}
        </Text>
      )}
    </PressableBox>
  );
}

/** A step of equal standing to its neighbours: a provider, or the other way to go on. */
export function EntryOutlineButton({
  label,
  onPress,
  testID,
  accessibilityLabel,
  disabled = false,
  busy = false,
  icon,
  style,
}: EntryButtonProps) {
  const colors = useEntryColors();
  const off = disabled || busy;
  return (
    <PressableBox
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        {
          borderWidth: 1,
          borderColor: colors.lineStrong,
          backgroundColor: pressed ? colors.pressed : colors.card,
          opacity: disabled ? 0.6 : 1,
        },
        style,
      ]}
    >
      {busy ? <LoadingIndicator /> : icon}
      <Text style={[entryType.control, styles.outlineLabel, { color: colors.ink }]}>{label}</Text>
    </PressableBox>
  );
}

/** A way aside, set as a link so that it never competes with the main step. */
export function EntryLinkButton({
  label,
  onPress,
  testID,
  accessibilityLabel,
  accessibilityRole = 'button',
  disabled = false,
  lead,
  style,
}: Omit<EntryButtonProps, 'busy' | 'icon'> & {
  /** The question this link answers, in front of it on the same line. */
  lead?: string;
  accessibilityRole?: 'button' | 'link';
}) {
  const colors = useEntryColors();
  return (
    <View style={[styles.linkRow, style]}>
      {lead ? <EntryNote>{lead}</EntryNote> : null}
      <PressableBox
        testID={testID}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [styles.link, { opacity: disabled || pressed ? 0.6 : 1 }]}
      >
        <Text style={[entryType.control, styles.outlineLabel, { color: colors.link }]}>
          {label}
        </Text>
      </PressableBox>
    </View>
  );
}

const styles = StyleSheet.create({
  control: {
    minHeight: ENTRY_CONTROL_HEIGHT,
    borderRadius: agiEntryRadii.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  mainLabel: { fontWeight: '600', textAlign: 'center' },
  outlineLabel: { fontWeight: '500', textAlign: 'center', flexShrink: 1 },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6 },
  link: { minHeight: 44, justifyContent: 'center' },
});
