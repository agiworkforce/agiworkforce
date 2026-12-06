import * as vscode from 'vscode';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  SELF_SERVE_PAID_PLAN_TIERS,
  billingPlanCapabilities,
  billingPlanCapabilitiesAddedOver,
  getBillingPlanPricing,
  isBillingPlanTier,
  isContractPricedPlan,
  isFreeBillingPlanTier,
  managedUsageComparisonLines,
  REMOTE_CONTROL_COMING_SOON_LABEL,
  REMOTE_CONTROL_RELEASE_STATE,
  remoteControlReleased,
  type RemoteControlReleaseState,
  type BillingPlanCapability,
  type BillingPlanTier,
  PRODUCT_NAMES,
} from '@agiworkforce/types';

export const COMPARED_PLANS: readonly BillingPlanTier[] = [
  'free',
  ...SELF_SERVE_PAID_PLAN_TIERS,
  'enterprise',
];

export interface PlanComparisonRow {
  plan: BillingPlanTier;
  label: string;
  usage: string;
  features: string;
}

export function planCapabilityLabel(
  capability: BillingPlanCapability,
  remoteControl: RemoteControlReleaseState = REMOTE_CONTROL_RELEASE_STATE,
): string {
  const label = BILLING_PLAN_CAPABILITY_LABELS[capability];
  return capability === 'remote_control' && !remoteControlReleased(remoteControl)
    ? `${label} (${REMOTE_CONTROL_COMING_SOON_LABEL})`
    : label;
}

function capabilityList(capabilities: readonly BillingPlanCapability[]): string {
  return capabilities.map((capability) => planCapabilityLabel(capability)).join(', ');
}

/** The usage line of a plan card, or an empty string when the plan states no multiple. */
export function planUsagePhrase(plan: BillingPlanTier): string {
  if (isContractPricedPlan(plan)) return 'Usage set by your contract';
  if (isFreeBillingPlanTier(plan)) return 'A usage allowance on everyday models';
  return managedUsageComparisonLines(plan).join(', ');
}

/**
 * The plans a user can move to. With a known plan that is every plan listed
 * after it, each with only what it adds, so no row repeats what the user has.
 * With no known plan, every plan lists what it includes.
 */
export function planComparisonRows(currentPlan: string | null | undefined): PlanComparisonRow[] {
  const current =
    currentPlan && isBillingPlanTier(currentPlan) && COMPARED_PLANS.includes(currentPlan)
      ? currentPlan
      : null;
  const plans =
    current === null ? COMPARED_PLANS : COMPARED_PLANS.slice(COMPARED_PLANS.indexOf(current) + 1);
  return plans.map((plan) => {
    const features =
      current === null
        ? capabilityList(billingPlanCapabilities(plan))
        : capabilityList(billingPlanCapabilitiesAddedOver(plan, current));
    return {
      plan,
      label: getBillingPlanPricing(plan).label,
      usage: planUsagePhrase(plan),
      features,
    };
  });
}

export async function showPlanComparison(
  currentPlan: string | null | undefined,
  pricingUrl: string,
): Promise<void> {
  const openPricing = 'Compare prices and upgrade on Web';
  const current =
    currentPlan && isBillingPlanTier(currentPlan) && COMPARED_PLANS.includes(currentPlan)
      ? currentPlan
      : null;
  const items: vscode.QuickPickItem[] = [
    ...planComparisonRows(currentPlan).map((row) => ({
      label: row.label,
      ...(row.usage === '' ? {} : { description: row.usage }),
      ...(row.features === '' ? {} : { detail: row.features }),
    })),
    { label: '', kind: vscode.QuickPickItemKind.Separator },
    { label: `$(link-external) ${openPricing}`, description: 'Prices, trials and checkout' },
  ];
  const pick = await vscode.window.showQuickPick(items, {
    title:
      current === null
        ? `${PRODUCT_NAMES.code}, what each plan includes`
        : `${PRODUCT_NAMES.code}, you're on ${getBillingPlanPricing(current).label}`,
    placeHolder: current === null ? 'Usage and features by plan' : 'Plans you can move to',
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (pick?.label.endsWith(openPricing)) {
    await vscode.env.openExternal(vscode.Uri.parse(pricingUrl));
  }
}
