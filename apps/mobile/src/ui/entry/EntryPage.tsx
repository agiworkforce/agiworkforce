import { useRef, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { ChevronLeft, X } from 'lucide-react-native';
import { agiEntryRadii } from '@agiworkforce/design-tokens';
import { PRODUCT_BRAND } from '@agiworkforce/types';
import { AgiMark } from '@/components/ui/AgiMark';
import { PressableBox } from '@/components/ui/PressableBox';
import { useKeyboardSafeComposer } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { useWindowControlsInset } from '@/src/platform/windowControls';
import { FORM_COLUMN_MAX_WIDTH, contentColumn } from '@/src/shared/layout/contentColumn';
import { useFocusedFieldReveal } from '@/src/features/settings/personalization/personalizationFieldReveal';
import { EntryRevealContext } from './EntryFieldGroup';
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
// The tallest step of the sign-in service's own form; past it the card would only hold empty space.
const FRAME_HEIGHT = 560;
const ANDROID_FRAME_HEIGHT = 660;
// How much of the form's height is text, which grows with the text size set on the device.
const ANDROID_FRAME_TEXT_SHARE = 0.3;
const FRAME_FOOT = 12;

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
  // A resized iPad window draws its own buttons over this corner, and they take the touch.
  const windowControls = useWindowControlsInset();
  return (
    <View testID={testID} style={[styles.page, { backgroundColor: colors.ground }]}>
      <EntryPaper />
      <SafeAreaView edges={PAGE_EDGES} style={styles.page}>
        <View
          testID={headerTestID}
          style={[
            styles.header,
            {
              paddingStart: Math.max(PAGE_GUTTER, windowControls.leading),
              paddingEnd: Math.max(PAGE_GUTTER, windowControls.trailing),
            },
          ]}
        >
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

/**
 * The part of a page above the keyboard. It is measured from the top of the window, because the
 * page's header and the offline banner stand over it: without them the last rows of a form, its
 * button among them, stay behind the keyboard.
 */
function AboveKeyboard({ testID, children }: { testID?: string; children: ReactNode }) {
  const keyboard = useKeyboardSafeComposer('screen');
  return (
    <View ref={keyboard.screenRef} onLayout={keyboard.onScreenLayout} style={styles.page}>
      <KeyboardAvoidingView
        testID={testID}
        style={styles.page}
        behavior={keyboard.behavior}
        keyboardVerticalOffset={keyboard.keyboardVerticalOffset}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

/** The card itself. It scrolls with its page, so large text and an open keyboard never hide it. */
export function EntryCard({
  testID,
  scrollTestID,
  cardTestID,
  notice,
  children,
}: {
  testID?: string;
  scrollTestID?: string;
  cardTestID?: string;
  /** Something that happened before this page and belongs above its heading. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const colors = useEntryColors();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { reveal, scrollProps } = useFocusedFieldReveal(scrollRef);
  const roomy = width >= ROOMY_WINDOW;
  return (
    <AboveKeyboard testID={testID}>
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
          <EntryRevealContext.Provider value={reveal}>{children}</EntryRevealContext.Provider>
        </View>
      </ScrollView>
    </AboveKeyboard>
  );
}

// Android squashes the form's last rows when the card is lower than they need, so the card keeps
// its height and the page scrolls.
function useFrameHeight(): number {
  const { fontScale } = useWindowDimensions();
  if (Platform.OS !== 'android') return FRAME_HEIGHT;
  return ANDROID_FRAME_HEIGHT * (1 + Math.max(0, fontScale - 1) * ANDROID_FRAME_TEXT_SHARE);
}

/** The card around a form this app does not draw. */
export function EntryFrame({
  testID,
  foot,
  children,
}: {
  testID?: string;
  /** What belongs under the card, such as the way to the other form. */
  foot?: ReactNode;
  children: ReactNode;
}) {
  const colors = useEntryColors();
  const { bottom } = useSafeAreaInsets();
  const height = useFrameHeight();
  return (
    <AboveKeyboard>
      <ScrollView
        style={styles.page}
        contentContainerStyle={[styles.framePage, { paddingBottom: FRAME_FOOT + bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View
          testID={testID}
          style={[
            styles.frame,
            {
              height,
              backgroundColor: colors.card,
              borderColor: colors.line,
              boxShadow: colors.cardShadow,
            },
          ]}
        >
          {children}
        </View>
        {foot ? <View style={styles.frameFoot}>{foot}</View> : null}
      </ScrollView>
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  framePage: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingTop: 8,
  },
  frameFoot: { ...contentColumn('form'), paddingTop: 12, paddingHorizontal: 20 },
  frame: {
    ...contentColumn('form'),
    borderWidth: 1,
    borderRadius: agiEntryRadii.box,
    overflow: 'hidden',
  },
  page: { flex: 1 },
  header: {
    minHeight: 56,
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
