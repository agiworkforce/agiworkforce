import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Scale } from 'lucide-react-native';
import { interactionMode } from '@agiworkforce/types';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useCouncilComposerStore } from '../composerStore';

/** Council in the composer's plus sheet. It opens the setup and never arms by itself. */
export function CouncilMenuRow({
  draftKey,
  blockedReason,
  onPress,
}: {
  draftKey: string;
  blockedReason: string | null;
  onPress: () => void;
}) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const armed = useCouncilComposerStore((state) => state.armed[draftKey]);
  const label = interactionMode('council').label;
  const detail = blockedReason ?? t('council.menu.about');
  const value = armed ? (armed.name ?? t('council.setup.default')) : null;
  const blocked = blockedReason !== null;
  return (
    <PressableBox
      onPress={onPress}
      disabled={blocked}
      testID="add-to-chat-council"
      accessible
      accessibilityRole="button"
      accessibilityLabel={[label, detail, value].filter(Boolean).join(', ')}
      accessibilityState={{ disabled: blocked, selected: Boolean(armed) }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 48,
        paddingVertical: 8,
        paddingHorizontal: 4,
      }}
    >
      <Scale size={18} color={armed ? colors.teal : colors.textMuted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: typeScale.body,
            color: blocked ? colors.textMuted : armed ? colors.teal : colors.textPrimary,
          }}
        >
          {label}
        </Text>
        <Text style={{ fontSize: typeScale.caption, color: colors.textMuted }}>{detail}</Text>
      </View>
      {value ? (
        <Text
          numberOfLines={1}
          style={{ flexShrink: 1, fontSize: typeScale.footnote, color: colors.textMuted }}
        >
          {value}
        </Text>
      ) : null}
      {blocked ? null : <ChevronRight size={16} color={colors.textMuted} />}
    </PressableBox>
  );
}
