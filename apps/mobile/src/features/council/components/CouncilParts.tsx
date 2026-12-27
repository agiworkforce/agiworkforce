import type { ReactNode } from 'react';
import { Modal, View, type TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { PageSheetSafeArea } from '@/src/features/chat/components/ModalSafeArea';
import { ModalKeyboardAvoidingView } from '@/src/shared/components/ModalKeyboardAvoidingView';
import { usePageSheetKeyboard } from '@/src/features/projects/components/pageSheetKeyboard';
import { useThemeColors } from '@/src/ui/theme';
import { spacing, typeScale } from '@/src/ui/theme/tokens';
import { useReduceMotion } from '@/src/ui/theme/useReduceMotion';

export function CouncilSheet({
  title,
  testID,
  onClose,
  footer,
  children,
}: {
  title: string;
  testID: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const reduceMotion = useReduceMotion();
  const keyboard = usePageSheetKeyboard<TextInput>();
  return (
    <Modal
      visible
      animationType={reduceMotion ? 'fade' : 'slide'}
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      onShow={keyboard.onShow}
      accessibilityViewIsModal
    >
      <PageSheetSafeArea testID={testID} style={{ flex: 1, backgroundColor: colors.surfaceBase }}>
        <View onLayout={keyboard.onSheetLayout} style={{ flex: 1 }}>
          <ModalKeyboardAvoidingView
            style={{ flex: 1 }}
            iosKeyboardVerticalOffset={keyboard.keyboardVerticalOffset}
          >
            <View
              style={{
                minHeight: 52,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                paddingStart: spacing.xl,
                paddingEnd: spacing.sm,
              }}
            >
              <Text
                accessibilityRole="header"
                style={{
                  flex: 1,
                  fontSize: typeScale.headline,
                  fontWeight: '600',
                  color: colors.textPrimary,
                }}
              >
                {title}
              </Text>
              <PressableBox
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('council.setup.close')}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={20} color={colors.textSecondary} />
              </PressableBox>
            </View>
            <View style={{ flex: 1 }}>{children}</View>
            {footer ? (
              <View
                style={{
                  paddingHorizontal: spacing.xl,
                  paddingTop: spacing.md,
                  paddingBottom: spacing.lg,
                  gap: spacing.md,
                  borderTopWidth: 1,
                  borderTopColor: colors.borderLight,
                }}
              >
                {footer}
              </View>
            ) : null}
          </ModalKeyboardAvoidingView>
        </View>
      </PageSheetSafeArea>
    </Modal>
  );
}

export function Heading({ children }: { children: string }) {
  const colors = useThemeColors();
  return (
    <Text
      accessibilityRole="header"
      style={{ fontSize: typeScale.footnote, fontWeight: '600', color: colors.textSecondary }}
    >
      {children}
    </Text>
  );
}

export function Body({
  children,
  tone = 'primary',
  strong = false,
  lines,
}: {
  children: ReactNode;
  tone?: 'primary' | 'secondary' | 'muted' | 'warning' | 'danger';
  strong?: boolean;
  lines?: number;
}) {
  const colors = useThemeColors();
  const color = {
    primary: colors.textPrimary,
    secondary: colors.textSecondary,
    muted: colors.textMuted,
    warning: colors.agentWarning,
    danger: colors.agentError,
  }[tone];
  return (
    <Text
      selectable={lines === undefined}
      numberOfLines={lines}
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      style={{
        color,
        fontSize: typeScale.subhead,
        lineHeight: 20,
        ...(strong ? { fontWeight: '600' } : null),
      }}
    >
      {children}
    </Text>
  );
}

/** A label and its figure, read together. */
export function Fact({ label, value }: { label: string; value: string }) {
  const colors = useThemeColors();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        columnGap: spacing.lg,
      }}
    >
      <Text style={{ fontSize: typeScale.subhead, lineHeight: 20, color: colors.textSecondary }}>
        {label}
      </Text>
      <Text
        style={{
          fontSize: typeScale.subhead,
          lineHeight: 20,
          color: colors.textPrimary,
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Text>
    </View>
  );
}

export function Meter({ percent, label }: { percent: number; label: string }) {
  const colors = useThemeColors();
  const filled = Math.min(100, Math.max(0, percent));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(filled) }}
      style={{
        height: 4,
        borderRadius: 2,
        overflow: 'hidden',
        backgroundColor: colors.borderLight,
      }}
    >
      <View
        style={{
          width: `${filled}%`,
          height: '100%',
          backgroundColor: colors.textPrimary,
        }}
      />
    </View>
  );
}

export function ButtonRow({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: spacing.sm,
      }}
    >
      {children}
    </View>
  );
}

export function SmallButton(props: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'destructive';
  disabled?: boolean;
  testID?: string;
}) {
  return <Button size="sm" variant="outline" {...props} />;
}
