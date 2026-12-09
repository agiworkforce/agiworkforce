import { useMemo } from 'react';
import { Modal, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useThemeColors, dialogPadding } from '@/src/ui/theme';
import { radii, typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';

export type AppMode = 'chat' | 'agent' | 'voice' | 'cloud' | 'local';

export interface ModeSwitchModalProps {
  visible: boolean;
  fromMode?: AppMode;
  toMode?: AppMode;
  currentMode?: AppMode;
  sourceSessionId?: string;
  contextItems?: unknown[];
  onConfirm?: () => void;
  onCancel?: () => void;
  onSelectMode?: (mode: AppMode) => void;
  onClose?: () => void;
}

function modeLabel(mode?: AppMode): string {
  if (mode === 'local') return 'Local Mode';
  if (mode === 'cloud') return 'AGI Cloud';
  if (mode === 'agent') return 'Agent';
  if (mode === 'voice') return 'Voice';
  return 'Chat';
}

export function ModeSwitchModal({
  visible,
  fromMode,
  toMode,
  onConfirm,
  onCancel,
  onClose,
}: ModeSwitchModalProps) {
  const colors = useThemeColors();
  const targetsCloud = toMode === 'cloud';

  const title = useMemo(() => {
    if (targetsCloud) return 'Switch to AGI Cloud?';
    return `Switch from ${modeLabel(fromMode)} to ${modeLabel(toMode)}?`;
  }, [fromMode, targetsCloud, toMode]);

  if (!visible) return null;

  const handleCancel = () => {
    onCancel?.();
    onClose?.();
  };

  const handleConfirm = () => {
    onConfirm?.();
    onClose?.();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
      accessibilityViewIsModal
    >
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          backgroundColor: colors.scrim,
          padding: 20,
        }}
      >
        <View
          testID="mode-switch-dialog"
          style={{
            ...contentColumn('form'),
            maxHeight: '86%',
            borderRadius: radii['2xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceBase,
            padding: dialogPadding,
          }}
        >
          <Text
            style={{ color: colors.textPrimary, fontSize: typeScale.headline, fontWeight: '700' }}
          >
            {title}
          </Text>
          <Text
            style={{
              marginTop: 8,
              color: colors.textSecondary,
              fontSize: typeScale.footnote,
              lineHeight: 20,
            }}
          >
            {targetsCloud
              ? 'Sign in to use AGI Cloud; your local chat stays on this device.'
              : 'This changes the active model path for the conversation.'}
          </Text>

          <View
            style={{ marginTop: 18, flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}
          >
            <PressableBox
              onPress={handleCancel}
              accessibilityRole="button"
              style={{
                minHeight: 44,
                justifyContent: 'center',
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                paddingHorizontal: 16,
              }}
            >
              <Text
                style={{
                  color: colors.textPrimary,
                  fontSize: typeScale.subhead,
                  fontWeight: '600',
                }}
              >
                Cancel
              </Text>
            </PressableBox>
            <PressableBox
              onPress={handleConfirm}
              accessibilityRole="button"
              style={{
                minHeight: 44,
                justifyContent: 'center',
                borderRadius: 12,
                backgroundColor: colors.teal,
                paddingHorizontal: 16,
              }}
            >
              <Text
                style={{ color: colors.accentText, fontSize: typeScale.subhead, fontWeight: '700' }}
              >
                {targetsCloud ? 'Continue' : 'Switch'}
              </Text>
            </PressableBox>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default ModeSwitchModal;
