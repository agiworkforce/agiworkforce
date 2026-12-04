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
  current: boolean;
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

export function planUsagePhrase(plan: BillingPlanTier): string {
  if (isContractPricedPlan(plan)) return 'Usage set by your contract';
  if (isFreeBillingPlanTier(plan)) return 'A usage allowance on everyday models';
  const lines = managedUsageComparisonLines(plan);
  return lines.length > 0 ? lines.join(', ') : 'Included';
}

export function planComparisonRows(currentPlan: string | null | undefined): PlanComparisonRow[] {
  const current =
    currentPlan && isBillingPlanTier(currentPlan) && COMPARED_PLANS.includes(currentPlan)
      ? currentPlan
      : null;
  return COMPARED_PLANS.map((plan) => {
    const isCurrent = plan === current;
    const added =
      current === null || isCurrent ? null : billingPlanCapabilitiesAddedOver(plan, current);
    const features =
      added === null
        ? `Includes: ${capabilityList(billingPlanCapabilities(plan))}`
        : added.length === 0
          ? `No features beyond ${getBillingPlanPricing(current).label}`
          : `Adds over ${getBillingPlanPricing(current).label}: ${capabilityList(added)}`;
    return {
      plan,
      label: getBillingPlanPricing(plan).label,
      current: isCurrent,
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
  const items: vscode.QuickPickItem[] = [
    ...planComparisonRows(currentPlan).map((row) => ({
      label: row.current ? `$(check) ${row.label}` : row.label,
      description: row.current ? `Your plan · ${row.usage}` : row.usage,
      detail: row.features,
    })),
    { label: '', kind: vscode.QuickPickItemKind.Separator },
    { label: `$(link-external) ${openPricing}`, description: 'Prices, trials and checkout' },
  ];
  const pick = await vscode.window.showQuickPick(items, {
    title: `${PRODUCT_NAMES.code}, what each plan includes`,
    placeHolder: 'Usage and the features each plan adds',
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (pick?.label.endsWith(openPricing)) {
    await vscode.env.openExternal(vscode.Uri.parse(pricingUrl));
  }
}
