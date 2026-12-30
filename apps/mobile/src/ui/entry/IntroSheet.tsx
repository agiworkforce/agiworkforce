import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import Reanimated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, type LucideIcon } from 'lucide-react-native';
import { agiEntryRadii } from '@agiworkforce/design-tokens';
import { PressableBox } from '@/components/ui/PressableBox';
import { pickerSheetLayout, useSheetPresentation } from '@/src/shared/layout/sheetPresentation';
import { useThemeColors } from '@/src/ui/theme';
import { motion } from '@/src/ui/theme/tokens';
import { useReduceMotion } from '@/src/ui/theme/useReduceMotion';
import { EntryBody, EntryHeading, EntryNote } from './EntryText';
import { entryType } from './entryType';
import { useEntryColors } from './useEntryColors';

const ROW_ICON_SIZE = 22;
const SHEET_MAX_HEIGHT = '88%';

/**
 * The one shape of everything the app introduces by itself: a sheet over the screen the person is
 * on, a card on an iPad. It never takes the whole screen, so nobody loses their place to it.
 */
export function IntroSheet({
  visible,
  onClose,
  testID,
  title,
  body,
  closeLabel = 'Close',
  closesOutside = true,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  testID: string;
  title: string;
  body: string;
  closeLabel?: string;
  /** False where closing is an answer that is kept: a stray touch must not give it. */
  closesOutside?: boolean;
  children?: ReactNode;
  footer: ReactNode;
}) {
  const colors = useEntryColors();
  const { scrim } = useThemeColors();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const presentation = useSheetPresentation();
  const layout = pickerSheetLayout(presentation, {
    radius: agiEntryRadii.box,
    card: 'form',
    bottomMaxHeight: SHEET_MAX_HEIGHT,
  });
  const card = presentation.kind === 'form';

  return (
    <Modal
      animationType="fade"
      supportedOrientations={layout.supportedOrientations}
      transparent
      statusBarTranslucent
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={layout.backdrop}>
        {closesOutside ? (
          <PressableBox
            testID={`${testID}-scrim`}
            accessible={false}
            importantForAccessibility="no"
            onPress={onClose}
            style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]}
          />
        ) : (
          <View
            testID={`${testID}-scrim`}
            style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]}
          />
        )}
        <Reanimated.View
          testID={`${testID}-sheet`}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          entering={
            card || reduceMotion
              ? FadeIn.duration(motion.quick)
              : SlideInDown.duration(motion.moved)
          }
          style={[
            layout.panel,
            layout.surface,
            styles.sheet,
            { backgroundColor: colors.card, borderColor: colors.line },
            card ? null : styles.bottomSheet,
          ]}
        >
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: 24 + (card ? 0 : insets.bottom) },
            ]}
          >
            <View style={styles.titleRow}>
              <EntryHeading style={[entryType.sheetHeading, styles.title]}>{title}</EntryHeading>
              <PressableBox
                testID={`${testID}-close`}
                accessibilityRole="button"
                accessibilityLabel={closeLabel}
                onPress={onClose}
                style={({ pressed }) => [styles.close, { opacity: pressed ? 0.6 : 1 }]}
              >
                <X size={22} color={colors.ink} />
              </PressableBox>
            </View>
            <EntryBody>{body}</EntryBody>
            {children ? <View style={styles.rows}>{children}</View> : null}
            <View style={styles.footer}>{footer}</View>
          </ScrollView>
        </Reanimated.View>
      </View>
    </Modal>
  );
}

export function IntroRow({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  const colors = useEntryColors();
  return (
    <View accessible accessibilityLabel={`${title}. ${text}`} style={styles.row}>
      <View style={styles.rowIcon}>
        <Icon size={ROW_ICON_SIZE} color={colors.ink} />
      </View>
      <View style={styles.rowText}>
        <EntryBody style={[entryType.title, { color: colors.ink }]}>{title}</EntryBody>
        <EntryNote>{text}</EntryNote>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  bottomSheet: { borderBottomWidth: 0 },
  content: { paddingHorizontal: 24, paddingTop: 20 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { flex: 1, paddingTop: 7, paddingBottom: 8 },
  // The glyph lines up with the text's right edge while its touch area stays 44 points.
  close: {
    width: 44,
    height: 44,
    marginRight: -11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rows: { gap: 20, marginTop: 24 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  rowIcon: { height: entryType.title.lineHeight, justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  footer: { marginTop: 28, gap: 4 },
});
