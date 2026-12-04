import { View } from 'react-native';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  SELF_SERVE_PAID_PLAN_TIERS,
  billingPlanCapabilities,
  billingPlanCapabilitiesAddedOver,
  getBillingPlanPricing,
  getPlanContextWindowTokens,
  isContractPricedPlan,
  isFreeBillingPlanTier,
  managedUsageComparisonLines,
  type BillingPlanCapability,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { useThemeColors, cardRadius } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useTierStore } from '@/src/features/billing/store';
import { planCheckOf } from '@/src/features/billing/planCheck';
import { SettingsInfo, SettingsScreenShell } from '@/src/features/settings/Common';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { usageResetLine } from './usageResetLine';

const COMPARED_PLANS: readonly BillingPlanTier[] = [
  'free',
  ...SELF_SERVE_PAID_PLAN_TIERS,
  'enterprise',
];

const CONTEXT_WINDOW_FORMAT = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 2,
});

const IN_APP_CAPABILITIES: Readonly<Record<BillingPlanCapability, boolean>> = {
  managed_chat: FEATURES.cloudChat,
  chat_tools: FEATURES.cloudChat,
  projects: FEATURES.projects,
  memory_personalization: FEATURES.cloudChat,
  skills: FEATURES.skills,
  connectors: FEATURES.connectors,
  remote_control: FEATURES.companion,
  cloud_sync: FEATURES.cloudChat,
  agi_work: FEATURES.cloudChat,
  deep_research: FEATURES.research,
  image_generation: FEATURES.imageGen,
  video_generation: FEATURES.videoGen,
  managed_api: false,
  developer_surfaces: false,
  slack_app: false,
  artifact_connectors: false,
  team_admin: false,
  enterprise_controls: false,
};

function shownCapabilities(capabilities: BillingPlanCapability[]): BillingPlanCapability[] {
  return NATIVE_PURCHASES_AVAILABLE
    ? capabilities
    : capabilities.filter((capability) => IN_APP_CAPABILITIES[capability]);
}

function usageLine(plan: BillingPlanTier): string | null {
  if (isContractPricedPlan(plan)) return 'Usage set by your contract';
  if (isFreeBillingPlanTier(plan)) return 'A usage allowance on everyday models';
  if (!NATIVE_PURCHASES_AVAILABLE) return null;
  const lines = managedUsageComparisonLines(plan);
  return lines.length > 0 ? lines.join(', ') : 'Included';
}

function contextLine(plan: BillingPlanTier): string {
  const tokens = getPlanContextWindowTokens(plan);
  return tokens === null
    ? 'Context window depends on the model'
    : `Context window up to ${CONTEXT_WINDOW_FORMAT.format(tokens)} tokens`;
}

function featureLines(
  plan: BillingPlanTier,
  current: BillingPlanTier | null,
): { heading: string; items: string[] } {
  const label = (capability: BillingPlanCapability) => BILLING_PLAN_CAPABILITY_LABELS[capability];
  if (current === null || plan === current) {
    return {
      heading: 'Includes',
      items: shownCapabilities(billingPlanCapabilities(plan)).map(label),
    };
  }
  const added = billingPlanCapabilitiesAddedOver(plan, current);
  const currentLabel = getBillingPlanPricing(current).label;
  return added.length === 0
    ? { heading: `No features beyond ${currentLabel}`, items: [] }
    : { heading: `Adds over ${currentLabel}`, items: added.map(label) };
}

export default function PlansScreen() {
  const colors = useThemeColors();
  const tier = useTierStore((s) => s.tier);
  const planConfirmed = useTierStore(planCheckOf) === 'confirmed';
  const current = planConfirmed && COMPARED_PLANS.includes(tier) ? tier : null;
  const shownPlans = NATIVE_PURCHASES_AVAILABLE ? COMPARED_PLANS : planConfirmed ? [tier] : [];

  return (
    <SettingsScreenShell
      title={NATIVE_PURCHASES_AVAILABLE ? 'Compare plans' : 'Your plan'}
      backHref="/(app)/settings/cloud-billing"
    >
      <SettingsInfo
        title={NATIVE_PURCHASES_AVAILABLE ? 'What each plan includes' : 'What your plan includes'}
        body={
          NATIVE_PURCHASES_AVAILABLE || planConfirmed
            ? usageResetLine(shownPlans.length === 1 ? (shownPlans[0] ?? null) : null)
            : 'We couldn’t read your plan just now. Your subscription has not changed. Go back to Plan to try again.'
        }
      />
      {shownPlans.map((plan) => {
        const isCurrent = NATIVE_PURCHASES_AVAILABLE && plan === current;
        const features = featureLines(plan, current);
        const label = getBillingPlanPricing(plan).label;
        const usage = usageLine(plan);
        return (
          <View
            key={plan}
            accessible
            accessibilityLabel={[
              isCurrent ? `${label}, your plan` : label,
              ...(usage ? [usage] : []),
              contextLine(plan),
              features.items.length > 0
                ? `${features.heading}: ${features.items.join(', ')}`
                : features.heading,
            ].join('. ')}
            style={{
              borderRadius: cardRadius,
              backgroundColor: colors.surfaceElevated,
              borderWidth: isCurrent ? 1 : 0,
              borderColor: colors.textSecondary,
              padding: 14,
              marginBottom: 12,
              gap: 6,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text
                style={{
                  color: colors.textPrimary,
                  fontSize: typeScale.callout,
                  fontWeight: '700',
                }}
              >
                {label}
              </Text>
              {isCurrent ? (
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.footnote,
                    fontWeight: '600',
                  }}
                >
                  Your plan
                </Text>
              ) : null}
            </View>
            {usage ? (
              <Text
                style={{ color: colors.textSecondary, fontSize: typeScale.subhead, lineHeight: 20 }}
              >
                {usage}
              </Text>
            ) : null}
            <Text
              style={{ color: colors.textSecondary, fontSize: typeScale.subhead, lineHeight: 20 }}
            >
              {contextLine(plan)}
            </Text>
            <Text
              style={{
                color: colors.textPrimary,
                fontSize: typeScale.subhead,
                fontWeight: '600',
                marginTop: 4,
              }}
            >
              {features.heading}
            </Text>
            {features.items.map((item) => (
              <Text
                key={item}
                style={{ color: colors.textSecondary, fontSize: typeScale.subhead, lineHeight: 20 }}
              >
                {`• ${item}`}
              </Text>
            ))}
          </View>
        );
      })}
    </SettingsScreenShell>
  );
}
