import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Scale, X } from 'lucide-react-native';
import { interactionMode } from '@agiworkforce/types';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { radii, useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useCouncilComposerStore, type ArmedCouncil } from '../composerStore';

/** Says that the next message goes to a council, and takes it back in one press. */
export function CouncilChip({ draftKey, council }: { draftKey: string; council: ArmedCouncil }) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const { openSetup, disarm } = useCouncilComposerStore.getState();
  const label = council.name ?? interactionMode('council').label;
  return (
    <View
      testID="chat.composer.council"
      style={{
        minHeight: 32,
        maxWidth: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: radii.full,
        borderWidth: 1,
        borderColor: colors.accentBorder,
        backgroundColor: colors.accentSurface,
      }}
    >
      <PressableBox
        onPress={() => openSetup(draftKey)}
        accessibilityRole="button"
        accessibilityLabel={`${t('council.composer.setUp')}, ${label}`}
        hitSlop={{ top: 6, bottom: 6 }}
        style={{
          flexShrink: 1,
          minHeight: 32,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingStart: 10,
        }}
      >
        <Scale size={14} color={colors.teal} strokeWidth={1.8} />
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            color: colors.textSecondary,
            fontSize: typeScale.caption,
            fontWeight: '500',
          }}
        >
          {label}
        </Text>
      </PressableBox>
      <PressableBox
        onPress={() => disarm(draftKey)}
        accessibilityRole="button"
        accessibilityLabel={t('council.setup.turnOff')}
        hitSlop={{ top: 6, bottom: 6, right: 6 }}
        style={{ width: 38, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
      >
        <X size={14} color={colors.textMuted} />
      </PressableBox>
    </View>
  );
}
