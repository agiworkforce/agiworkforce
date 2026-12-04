import { View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { Check, Palette } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useLocalSettingsStore } from '@/stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import type { AccentColor } from '@/stores/settingsStore';
import { accentTokenFrom, getAccentSwatch, useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { SettingsGroup, SettingsInfo, SettingsScreenShell } from '@/src/features/settings/Common';
import { ACCENT_COLOR_SCREEN_TITLE } from '@/src/features/settings/screenTitles';

const ACCENTS: Array<{ value: AccentColor; label: string }> = [
  { value: 'neutral', label: 'Neutral' },
  { value: 'blue', label: 'Blue' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'green', label: 'Green' },
  { value: 'lime', label: 'Lime' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'orange', label: 'Orange' },
  { value: 'rose', label: 'Rose' },
  { value: 'magenta', label: 'Magenta' },
  { value: 'violet', label: 'Violet' },
];

export default function AccentColorScreen() {
  const { colors, isDark } = useTheme();
  const isCloud = useChatAppModeStore((s) => s.appMode) === 'cloud';

  const localAccentColor = useLocalSettingsStore((s) => s.accentColor);
  const localSetAccentColor = useLocalSettingsStore((s) => s.setAccentColor);
  const cloudAccentColor = useCloudSettingsStore((s) => s.accentColor);
  const cloudSetAccentColor = useCloudSettingsStore((s) => s.setAccentColor);

  const accentColor = accentTokenFrom(isCloud ? cloudAccentColor : localAccentColor);
  const setAccentColor = isCloud ? cloudSetAccentColor : localSetAccentColor;

  return (
    <SettingsScreenShell title={ACCENT_COLOR_SCREEN_TITLE}>
      <SettingsInfo
        title="Accent"
        body="Colors selected controls and highlights. Neutral is the default."
        icon={Palette}
      />
      <SettingsGroup>
        {ACCENTS.map((accent, index) => {
          const selected = accentColor === accent.value;
          return (
            <PressableBox
              key={accent.value}
              onPress={() => setAccentColor(accent.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Set accent color to ${accent.label}`}
              style={{
                minHeight: 54,
                paddingHorizontal: 14,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                borderBottomWidth: index === ACCENTS.length - 1 ? 0 : 1,
                borderBottomColor: colors.border,
              }}
            >
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: getAccentSwatch(accent.value, isDark),
                  borderWidth: accent.value === 'neutral' ? 1 : 0,
                  borderColor: colors.border,
                }}
              />
              <Text style={{ flex: 1, color: colors.textPrimary, fontSize: typeScale.body }}>
                {accent.label}
              </Text>
              {selected ? <Check size={18} color={colors.teal} /> : null}
            </PressableBox>
          );
        })}
      </SettingsGroup>
    </SettingsScreenShell>
  );
}
