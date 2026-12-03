import { View } from 'react-native';
import { Check, Copy, TriangleAlert } from 'lucide-react-native';
import type { TranslationCardBody, TranslationCardRow } from '@agiworkforce/types';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { copyControlLabel, useCopyAction } from '@/src/shared/hooks/useCopyAction';
import { useThemeColors } from '@/src/ui/theme';
import { chatTypography, spacing } from '@/src/ui/theme/tokens';

const TOUCH_TARGET = 44;

export function translationCardLabel(body: TranslationCardBody): string {
  return `Translations from ${body.sourceLanguage}`;
}

export function translationCopyLabel(row: TranslationCardRow): string {
  return `Copy ${row.language} translation`;
}

function CopyTranslationButton({ row }: { row: TranslationCardRow }) {
  const colors = useThemeColors();
  const { status, copy } = useCopyAction();
  const Icon = status === 'copied' ? Check : status === 'failed' ? TriangleAlert : Copy;
  const iconColor =
    status === 'copied'
      ? colors.agentSuccess
      : status === 'failed'
        ? colors.agentError
        : colors.textMuted;
  return (
    <PressableBox
      onPress={() => void copy(row.text)}
      style={{
        minWidth: TOUCH_TARGET,
        minHeight: TOUCH_TARGET,
        marginVertical: -spacing.sm,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessibilityRole="button"
      accessibilityLabel={copyControlLabel(status, translationCopyLabel(row))}
      accessibilityLiveRegion="polite"
    >
      <Icon size={16} color={iconColor} />
    </PressableBox>
  );
}

export function TranslationCard({ body }: { body: TranslationCardBody }) {
  const colors = useThemeColors();
  return (
    <View
      testID="translation-card"
      accessibilityLabel={translationCardLabel(body)}
      style={{ gap: spacing.md, marginVertical: spacing.sm }}
    >
      {body.translations.map((row, index) => (
        <View
          key={`${index}-${row.language}`}
          testID="translation-row"
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text selectable style={{ ...chatTypography.body, color: colors.textPrimary }}>
              <Text style={{ fontWeight: '600' }}>{row.language}</Text>
              {row.register ? (
                <Text style={{ color: colors.textSecondary }}> ({row.register})</Text>
              ) : null}
              <Text style={{ fontWeight: '600' }}>:</Text> {row.text}
            </Text>
            {row.pronunciation ? (
              <Text
                selectable
                style={{
                  ...chatTypography.body,
                  fontStyle: 'italic',
                  color: colors.textSecondary,
                }}
              >
                {row.pronunciation}
              </Text>
            ) : null}
          </View>
          <CopyTranslationButton row={row} />
        </View>
      ))}
    </View>
  );
}
