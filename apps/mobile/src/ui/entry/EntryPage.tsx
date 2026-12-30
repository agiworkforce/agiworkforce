import type { ReactNode, Ref } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
  type ScrollViewProps,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { ChevronLeft, X } from 'lucide-react-native';
import { agiEntryRadii } from '@agiworkforce/design-tokens';
import { PRODUCT_BRAND } from '@agiworkforce/types';
import { AgiMark } from '@/components/ui/AgiMark';
import { PressableBox } from '@/components/ui/PressableBox';
import { keyboardAvoidingBehavior } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { FORM_COLUMN_MAX_WIDTH } from '@/src/shared/layout/contentColumn';
import { EntryPaper } from './EntryPaper';
import { useEntryColors } from './useEntryColors';

const MARK_SIZE = 32;
const TOUCH_TARGET = 44;
const PAGE_GUTTER = 16;
const PAGE_FOOT = 32;
// The page runs to the bottom edge and pads its own foot, so a long card is never cut off above it.
const PAGE_EDGES: readonly Edge[] = ['top', 'left', 'right'];
// Past this window width the site gives its card the wider padding.
const ROOMY_WINDOW = 480;

interface EntryHeaderAction {
  testID: string;
  label: string;
  hint?: string;
  onPress: () => void;
}

/** One page of the way into the app: the website's paper, the mark, and one card. */
export function EntryPage({
  testID,
  headerTestID,
  back,
  close,
  children,
}: {
  testID?: string;
  headerTestID?: string;
  back?: EntryHeaderAction;
  close?: EntryHeaderAction;
  children: ReactNode;
}) {
  const colors = useEntryColors();
  return (
    <View testID={testID} style={[styles.page, { backgroundColor: colors.ground }]}>
      <EntryPaper />
      <SafeAreaView edges={PAGE_EDGES} style={styles.page}>
        <View testID={headerTestID} style={styles.header}>
          {back ? (
            <HeaderButton action={back}>
              <ChevronLeft size={24} color={colors.ink} />
            </HeaderButton>
          ) : null}
          <View accessible accessibilityRole="image" accessibilityLabel={PRODUCT_BRAND}>
            <AgiMark size={MARK_SIZE} testID="entry-brand-mark" />
          </View>
          <View style={styles.page} />
          {close ? (
            <HeaderButton action={close}>
              <X size={22} color={colors.ink} />
            </HeaderButton>
          ) : null}
        </View>
        {children}
      </SafeAreaView>
    </View>
  );
}

function HeaderButton({ action, children }: { action: EntryHeaderAction; children: ReactNode }) {
  return (
    <PressableBox
      testID={action.testID}
      accessibilityRole="button"
      accessibilityLabel={action.label}
      accessibilityHint={action.hint}
      onPress={action.onPress}
      style={({ pressed }) => [styles.headerButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      {children}
    </PressableBox>
  );
}

/** The card itself. It scrolls with its page, so large text and an open keyboard never hide it. */
export function EntryCard({
  testID,
  scrollTestID,
  cardTestID,
  scrollRef,
  scrollProps,
  notice,
  children,
}: {
  testID?: string;
  scrollTestID?: string;
  cardTestID?: string;
  scrollRef?: Ref<ScrollViewInstance>;
  scrollProps?: ScrollViewProps;
  /** Something that happened before this page and belongs above its heading. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const colors = useEntryColors();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const roomy = width >= ROOMY_WINDOW;
  return (
    <KeyboardAvoidingView
      testID={testID}
      style={styles.page}
      behavior={keyboardAvoidingBehavior('screen')}
    >
      <ScrollView
        ref={scrollRef}
        testID={scrollTestID}
        style={styles.page}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: PAGE_FOOT + bottom }]}
        {...scrollProps}
      >
        {notice}
        <View
          testID={cardTestID}
          style={[
            styles.card,
            roomy ? styles.cardRoomy : null,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardEdge,
              boxShadow: colors.cardShadow,
            },
          ]}
        >
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: {
    minHeight: 56,
    paddingHorizontal: PAGE_GUTTER,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingTop: 8,
  },
  card: {
    width: '100%',
    maxWidth: FORM_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
    borderRadius: agiEntryRadii.box,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 20,
  },
  cardRoomy: {
    paddingHorizontal: 36,
    paddingTop: 36,
    paddingBottom: 24,
  },
});
