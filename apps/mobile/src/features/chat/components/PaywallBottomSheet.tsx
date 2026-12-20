import { useCallback, useRef, forwardRef, useImperativeHandle } from 'react';
import { StyleSheet, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { ArrowUpCircle, Lock, X } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { contentColumnInset } from '@/src/shared/layout/contentColumn';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
import { openExternalUrl } from '@/lib/safeOpenURL';
import { API_URL } from '@/lib/constants';
import { BILLING_PLAN_PRICING, PAYWALL_FEATURE_COPY, isBillingPlanTier } from '@agiworkforce/types';
import type { PaywallRecoveryAction } from '@/src/features/chat/utils/paywallRecovery';
import { useWebBillingLinksAllowed } from '@/src/features/billing/webBillingLinks';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import {
  useBottomSheetPresence,
  useHardwareBackDismiss,
} from '@/src/shared/hooks/useHardwareBackDismiss';
import { NOT_INCLUDED_IN_PLAN, purchaseNeutralRemainder } from '@/services/failureCopy';

const FEATURE_LABELS: Record<string, string> = {
  general_upgrade: 'More features',
  video_generation: 'Video generation',
  opus_5: PAYWALL_FEATURE_COPY.opus_5.upgradeLabel,
  computer_use: 'Computer use',
  deep_research: 'Deep research',
  image_quota: 'More image generation',
  image_generation: 'AI image generation',
  token_cap: 'More models and features',
  mcp: 'MCP server support',
  web_search: 'Web search',
  model_access: 'This model',
};

const UNKNOWN_FEATURE_LABEL = 'This feature';

const UNKNOWN_TIER_LABEL = 'a higher';

const PLAN_ALLOWANCE_FEATURES: ReadonlySet<string> = new Set([
  'general_upgrade',
  'token_cap',
  'image_quota',
]);

function withoutPurchasesBody(
  feature: string,
  featureLabel: string,
  recoveryAction: PaywallRecoveryAction,
): string {
  if (recoveryAction === 'manage_billing') {
    return `${featureLabel} is unavailable until your subscription is active.`;
  }
  return PLAN_ALLOWANCE_FEATURES.has(feature)
    ? 'You’ve used what your plan includes for now.'
    : `${featureLabel} isn’t included in your plan.`;
}

function comparable(text: string): string {
  return text.trim().replace(/’/g, "'").toLowerCase();
}

function reasonWithoutPurchases(reason: string | undefined, body: string): string | undefined {
  if (!reason) return undefined;
  const remainder = purchaseNeutralRemainder(reason);
  const repeatsSheet = [body, NOT_INCLUDED_IN_PLAN].some(
    (said) => comparable(said) === comparable(remainder),
  );
  return remainder.trim() && !repeatsSheet ? remainder : undefined;
}

function tierLabelFor(requiredTier: string): string {
  return isBillingPlanTier(requiredTier)
    ? BILLING_PLAN_PRICING[requiredTier].label
    : UNKNOWN_TIER_LABEL;
}

export interface PaywallSheetProps {
  feature: string;
  requiredTier: string;
  reason?: string;
  recoveryAction?: PaywallRecoveryAction;
  onPrimaryAction?: () => void | Promise<void>;
  primaryActionUnavailableMessage?: string;
  resetLabel?: string | null;
  onChooseStandardModel?: () => void;
  onDismiss: () => void;
  /**
   * Opens the sheet as it mounts. A sheet mounted only while its error exists
   * must use this: `expand()` called right after mount does nothing, because
   * the sheet has not measured its layout yet.
   */
  openOnMount?: boolean;
}

export const PaywallBottomSheet = forwardRef<BottomSheet, PaywallSheetProps>(
  function PaywallBottomSheetInner(
    {
      feature,
      requiredTier,
      reason,
      recoveryAction = 'upgrade',
      onPrimaryAction,
      primaryActionUnavailableMessage,
      resetLabel,
      onChooseStandardModel,
      onDismiss,
      openOnMount = false,
    },
    forwardedRef,
  ) {
    const colors = useThemeColors();
    const router = useRouter();
    const { contentWidth } = useResponsiveLayout();
    const sheetRef = useRef<BottomSheet>(null);
    const [presented, sheetPresence, closing] = useBottomSheetPresence();
    useHardwareBackDismiss(presented, () => sheetRef.current?.close());
    const webBillingLinksAllowed = useWebBillingLinksAllowed();

    useImperativeHandle(forwardedRef, () => sheetRef.current as BottomSheet);

    const featureLabel = FEATURE_LABELS[feature] ?? UNKNOWN_FEATURE_LABEL;
    const tierLabel = tierLabelFor(requiredTier);

    const requiresSales =
      recoveryAction === 'upgrade' && (requiredTier === 'team' || requiredTier === 'enterprise');
    const salesTier = requiresSales && webBillingLinksAllowed ? requiredTier : null;
    const salesUnavailableInApp = requiresSales && !webBillingLinksAllowed;
    const title = !NATIVE_PURCHASES_AVAILABLE
      ? 'Not included in your plan'
      : recoveryAction === 'manage_billing'
        ? 'Update billing'
        : recoveryAction === 'subscribe'
          ? 'Choose a plan'
          : `Upgrade to ${tierLabel}`;
    const body = !NATIVE_PURCHASES_AVAILABLE
      ? withoutPurchasesBody(feature, featureLabel, recoveryAction)
      : recoveryAction === 'manage_billing'
        ? `${featureLabel} is unavailable until your subscription is active.`
        : recoveryAction === 'subscribe'
          ? `${featureLabel} requires an active subscription.`
          : `${featureLabel} requires the ${tierLabel} plan.`;
    const reasonLine = NATIVE_PURCHASES_AVAILABLE ? reason : reasonWithoutPurchases(reason, body);
    const primaryActionLabel =
      recoveryAction === 'manage_billing'
        ? 'Manage billing'
        : recoveryAction === 'subscribe'
          ? 'View plans'
          : salesTier
            ? 'Contact Sales'
            : 'View upgrade options';
    const hasPrimaryAction =
      NATIVE_PURCHASES_AVAILABLE &&
      (onPrimaryAction !== undefined ||
        salesTier !== null ||
        (!salesUnavailableInApp && !primaryActionUnavailableMessage));
    const primaryActionUnavailableText = !NATIVE_PURCHASES_AVAILABLE
      ? null
      : salesUnavailableInApp
        ? `${tierLabel} isn’t available in the app.`
        : (primaryActionUnavailableMessage ?? null);

    const handleSheetChange = useCallback(
      (index: number) => {
        sheetPresence.onChange(index);
        if (index === -1) {
          onDismiss();
        }
      },
      [onDismiss, sheetPresence],
    );

    const handleDismiss = useCallback(() => {
      sheetRef.current?.close();
    }, []);

    const handlePrimaryAction = useCallback(() => {
      sheetRef.current?.close();
      if (onPrimaryAction) {
        void onPrimaryAction();
        return;
      }
      if (salesTier) {
        const salesPage = new URL('/contact-sales', API_URL);
        salesPage.searchParams.set('plan', salesTier);
        void openExternalUrl(salesPage.toString());
        return;
      }
      router.push('/(app)/settings/cloud-billing' as Parameters<typeof router.push>[0]);
    }, [onPrimaryAction, router, salesTier]);

    const handleChooseStandardModel = useCallback(() => {
      sheetRef.current?.close();
      onChooseStandardModel?.();
    }, [onChooseStandardModel]);

    const showPlanComparison =
      NATIVE_PURCHASES_AVAILABLE &&
      (recoveryAction === 'upgrade' || recoveryAction === 'subscribe');
    const handleComparePlans = useCallback(() => {
      sheetRef.current?.close();
      router.push('/(app)/settings/plans' as Parameters<typeof router.push>[0]);
    }, [router]);

    const renderBackdrop = useCallback(
      (props: BottomSheetBackdropProps) =>
        presented || closing ? (
          <View
            style={StyleSheet.absoluteFill}
            pointerEvents={presented && !closing ? 'box-none' : 'none'}
            accessibilityElementsHidden={!presented || closing}
            importantForAccessibility={presented && !closing ? 'auto' : 'no-hide-descendants'}
          >
            <BottomSheetBackdrop
              {...props}
              disappearsOnIndex={-1}
              appearsOnIndex={0}
              opacity={0.6}
              pressBehavior="close"
            />
          </View>
        ) : null,
      [closing, presented],
    );

    return (
      <BottomSheet
        ref={sheetRef}
        index={openOnMount ? 0 : -1}
        accessible={false}
        style={{ marginHorizontal: contentColumnInset('reading', contentWidth) }}
        onChange={handleSheetChange}
        onAnimate={sheetPresence.onAnimate}
        onClose={sheetPresence.onClose}
        enablePanDownToClose
        enableDynamicSizing
        backgroundStyle={{
          backgroundColor: colors.surfaceElevated,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
        }}
        handleIndicatorStyle={{
          backgroundColor: colors.neutralBorder,
          width: 36,
        }}
        backdropComponent={renderBackdrop}
      >
        <BottomSheetView
          style={{
            paddingHorizontal: 20,
            paddingTop: 8,
            paddingBottom: 36,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  backgroundColor: colors.warningSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {NATIVE_PURCHASES_AVAILABLE ? (
                  <ArrowUpCircle size={20} color={colors.agentWarning} />
                ) : (
                  <Lock size={20} color={colors.agentWarning} />
                )}
              </View>
              <Text
                style={{
                  fontSize: typeScale.headline,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  flex: 1,
                  flexWrap: 'wrap',
                }}
              >
                {title}
              </Text>
            </View>

            <PressableBox
              onPress={handleDismiss}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              accessibilityLabel="Dismiss"
              accessibilityRole="button"
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            >
              <X size={20} color={colors.textSecondary} />
            </PressableBox>
          </View>

          <Text
            style={{
              fontSize: typeScale.body,
              color: colors.textSecondary,
              lineHeight: 22,
              marginBottom: reasonLine || resetLabel ? 8 : 20,
            }}
          >
            {body}
          </Text>

          {reasonLine || resetLabel ? (
            <View style={{ gap: 4, marginBottom: 20 }}>
              {reasonLine ? (
                <Text
                  style={{ fontSize: typeScale.footnote, color: colors.textMuted, lineHeight: 20 }}
                >
                  {reasonLine}
                </Text>
              ) : null}
              {resetLabel ? (
                <Text
                  style={{
                    fontSize: typeScale.footnote,
                    color: colors.textSecondary,
                    lineHeight: 20,
                  }}
                >
                  {resetLabel}
                </Text>
              ) : null}
            </View>
          ) : null}

          {hasPrimaryAction ? (
            <Button
              title={primaryActionLabel}
              variant="primary"
              size="md"
              onPress={handlePrimaryAction}
              accessibilityLabel={salesTier ? `Contact Sales for ${tierLabel}` : primaryActionLabel}
            />
          ) : primaryActionUnavailableText ? (
            <Text
              style={{
                fontSize: typeScale.footnote,
                color: colors.textMuted,
                lineHeight: 20,
                marginBottom: 4,
              }}
            >
              {primaryActionUnavailableText}
            </Text>
          ) : null}
          {onChooseStandardModel ? (
            <PressableBox
              onPress={handleChooseStandardModel}
              style={{
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 8,
              }}
              accessibilityLabel="Choose an open model"
              accessibilityRole="button"
            >
              <Text
                style={{
                  fontSize: typeScale.subhead,
                  fontWeight: '600',
                  color: colors.textPrimary,
                }}
              >
                Choose an open model
              </Text>
            </PressableBox>
          ) : null}
          {showPlanComparison ? (
            <PressableBox
              onPress={handleComparePlans}
              style={{
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 8,
              }}
              accessibilityLabel="Compare plans"
              accessibilityRole="button"
            >
              <Text
                style={{
                  fontSize: typeScale.subhead,
                  fontWeight: '600',
                  color: colors.textPrimary,
                }}
              >
                Compare plans
              </Text>
            </PressableBox>
          ) : null}
          <PressableBox
            onPress={handleDismiss}
            style={{
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: 8,
            }}
            accessibilityLabel={NATIVE_PURCHASES_AVAILABLE ? 'Try later' : 'Close'}
            accessibilityRole="button"
          >
            <Text style={{ fontSize: typeScale.subhead, color: colors.textMuted }}>
              {NATIVE_PURCHASES_AVAILABLE ? 'Try later' : 'Close'}
            </Text>
          </PressableBox>
        </BottomSheetView>
      </BottomSheet>
    );
  },
);

PaywallBottomSheet.displayName = 'PaywallBottomSheet';

export type { BottomSheet as PaywallBottomSheetHandle };
