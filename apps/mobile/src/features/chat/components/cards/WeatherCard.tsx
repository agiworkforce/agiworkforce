import { View } from 'react-native';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  type LucideIcon,
} from 'lucide-react-native';
import {
  weatherSourceSegments,
  weatherTemperatureLine,
  type WeatherCardView,
  type WeatherIconKey,
} from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { openUntrustedUrlInAppBrowser } from '@/lib/safeOpenURL';
import { useThemeColors } from '@/src/ui/theme';
import { radii, spacing, typeScale } from '@/src/ui/theme/tokens';

export const WEATHER_ICONS: Readonly<Record<WeatherIconKey, LucideIcon>> = {
  clear: Sun,
  'clear-night': Moon,
  'partly-cloudy': CloudSun,
  'partly-cloudy-night': CloudMoon,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  thunderstorm: CloudLightning,
  hail: CloudHail,
};

export const WEATHER_HOURLY_LABEL = 'Hourly forecast';
export const WEATHER_DAYS_LABEL = 'Other days';

const HERO_ICON_SIZE = 44;
const HOUR_ICON_SIZE = 24;
const DAY_ICON_SIZE = 20;
const DAY_LABEL_WIDTH = 96;
const ICON_STROKE = 1.75;

function WeatherIcon({ icon, size }: { icon: WeatherIconKey; size: number }) {
  const colors = useThemeColors();
  const Icon = WEATHER_ICONS[icon];
  return (
    <View testID={`weather-icon-${icon}`} accessible={false} importantForAccessibility="no">
      <Icon size={size} color={colors.textPrimary} strokeWidth={ICON_STROKE} />
    </View>
  );
}

export function WeatherCard({ view }: { view: WeatherCardView }) {
  const colors = useThemeColors();
  const temperatures = weatherTemperatureLine(view);
  const body = { fontSize: typeScale.callout, color: colors.textPrimary };
  const secondary = { fontSize: typeScale.callout, color: colors.textSecondary };
  const label = { fontSize: typeScale.subhead, color: colors.textSecondary };
  const divider = {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.lg,
  };
  return (
    <View
      testID="weather-card"
      accessibilityLabel={view.title}
      style={{ gap: spacing.md, marginVertical: spacing.sm }}
    >
      <Text
        accessibilityRole="header"
        style={{ fontSize: typeScale.headline, fontWeight: '600', color: colors.textPrimary }}
      >
        {view.title}
      </Text>
      <View
        style={{
          gap: spacing.lg,
          padding: spacing.lg,
          borderRadius: radii.xl,
          borderCurve: 'continuous',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceElevated,
        }}
      >
        <Text style={secondary}>{view.placeLine}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <WeatherIcon icon={view.icon} size={HERO_ICON_SIZE} />
          <View style={{ flex: 1, minWidth: 0 }}>
            {temperatures.primary ? (
              <Text
                testID="weather-temperatures"
                style={{
                  fontSize: typeScale.title1,
                  fontWeight: '600',
                  fontVariant: ['tabular-nums'],
                  color: colors.textPrimary,
                }}
              >
                {temperatures.primary}
              </Text>
            ) : null}
            <Text style={body}>{view.conditions}</Text>
            {temperatures.secondary ? (
              <Text style={{ ...secondary, fontVariant: ['tabular-nums'] }}>
                {temperatures.secondary}
              </Text>
            ) : null}
          </View>
        </View>
        {view.now ? (
          <Text testID="weather-now" style={body}>
            <Text style={{ fontWeight: '600' }}>Now</Text>{' '}
            <Text style={{ color: colors.textSecondary }}>{view.now}</Text>
          </Text>
        ) : null}
        {view.grid.length > 0 ? (
          <View
            testID="weather-facts"
            style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md }}
          >
            {view.grid.map((fact) => (
              <View key={fact.label} style={{ width: '50%', paddingRight: spacing.md }}>
                <Text style={label}>{fact.label}</Text>
                <Text style={{ ...body, fontWeight: '500', fontVariant: ['tabular-nums'] }}>
                  {fact.value}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {view.hours.length > 0 ? (
          <View
            testID="weather-hours"
            accessibilityLabel={WEATHER_HOURLY_LABEL}
            style={{ ...divider, flexDirection: 'row' }}
          >
            {view.hours.map((hour, index) => (
              <View
                key={`${index}-${hour.time}`}
                accessible
                accessibilityLabel={`${hour.time}, ${hour.conditions}, ${hour.temperature}`}
                style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: spacing.xs }}
              >
                <Text style={label} numberOfLines={1}>
                  {hour.time}
                </Text>
                <WeatherIcon icon={hour.icon} size={HOUR_ICON_SIZE} />
                <Text style={{ ...body, fontWeight: '500', fontVariant: ['tabular-nums'] }}>
                  {hour.temperature}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {view.days.length > 0 ? (
          <View
            testID="weather-days"
            accessibilityLabel={WEATHER_DAYS_LABEL}
            style={{ ...divider, paddingTop: spacing.xs }}
          >
            {view.days.map((day, index) => (
              <View
                key={`${index}-${day.label}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  paddingVertical: spacing.sm,
                }}
              >
                <Text style={{ ...body, fontWeight: '500', width: DAY_LABEL_WIDTH }}>
                  {day.label}
                </Text>
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.sm,
                  }}
                >
                  <WeatherIcon icon={day.icon} size={DAY_ICON_SIZE} />
                  <Text style={{ ...secondary, flexShrink: 1 }}>{day.conditions}</Text>
                </View>
                <Text style={{ ...body, fontVariant: ['tabular-nums'] }}>
                  {day.high} <Text style={{ color: colors.textSecondary }}>/ {day.low}</Text>
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <Text style={label}>
        {weatherSourceSegments(view.source).map((segment, index) =>
          segment.url ? (
            <Text
              key={`${index}-${segment.url}`}
              accessibilityRole="link"
              style={{ ...label, textDecorationLine: 'underline' }}
              onPress={() => void openUntrustedUrlInAppBrowser(segment.url ?? '')}
            >
              {segment.text}
            </Text>
          ) : (
            segment.text
          ),
        )}
      </Text>
    </View>
  );
}
