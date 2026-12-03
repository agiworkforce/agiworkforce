import { View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Sparkles, ArrowLeft, Lock, CreditCard, ShieldOff } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';

export type UnavailableReason =
  'unsupported' | 'coming_soon' | 'permission' | 'entitlement' | 'policy';

interface FeatureUnavailableProps {
  feature?: string;
  reason?: UnavailableReason;
}

const REASON_ICONS = {
  unsupported: Sparkles,
  coming_soon: Sparkles,
  permission: Lock,
  entitlement: CreditCard,
  policy: ShieldOff,
} as const;

function headingFor(reason: UnavailableReason, feature?: string): string {
  const named = feature ?? 'This';
  if (reason === 'coming_soon') return `${named} is coming soon`;
  if (reason === 'permission') return `${named} needs permission you do not have`;
  if (reason === 'entitlement') return `${named} is not on your plan`;
  if (reason === 'policy') return `${named} is turned off for this workspace`;
  return feature ? `${feature} isn’t available in this build` : 'Not available in this version';
}

function bodyFor(reason: UnavailableReason): string {
  if (reason === 'coming_soon')
    return 'It will turn on here when it launches. There is nothing to change.';
  if (reason === 'permission') {
    return 'Your role in this workspace does not include it. A workspace admin can grant it.';
  }
  if (reason === 'entitlement') {
    return `${NATIVE_PURCHASES_AVAILABLE ? 'It is available on a higher plan.' : 'It isn’t included in your plan.'} Nothing you have already made is affected.`;
  }
  if (reason === 'policy') {
    return 'An administrator turned it off for everyone here. Nothing you have already made is affected.';
  }
  return 'It isn’t enabled in this build of the app.';
}

export function FeatureUnavailable({ feature, reason = 'unsupported' }: FeatureUnavailableProps) {
  const c = useThemeColors();
  const router = useRouter();
  const Icon = REASON_ICONS[reason];
  const blocked = reason !== 'unsupported' && reason !== 'coming_soon';

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/(tabs)/chat' as Parameters<typeof router.replace>[0]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.surfaceBase }}>
      <View
        accessibilityLabel={`unavailable-${reason}`}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 }}
      >
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: blocked ? c.warningSurface : c.neutralSurface,
            borderWidth: blocked ? 1 : 0,
            borderColor: blocked ? c.warningBorder : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon size={28} color={c.textMuted} />
        </View>
        <Text
          style={{
            color: c.textPrimary,
            fontSize: typeScale.headline,
            fontWeight: '700',
            textAlign: 'center',
          }}
        >
          {headingFor(reason, feature)}
        </Text>
        <Text
          style={{
            color: c.textMuted,
            fontSize: typeScale.subhead,
            textAlign: 'center',
            lineHeight: 20,
          }}
        >
          {bodyFor(reason)}
        </Text>
        <PressableBox
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            marginTop: 8,
          }}
        >
          <ArrowLeft size={15} color={c.teal} />
          <Text style={{ color: c.teal, fontSize: typeScale.body, fontWeight: '600' }}>
            Go back
          </Text>
        </PressableBox>
      </View>
    </SafeAreaView>
  );
}

export default FeatureUnavailable;
