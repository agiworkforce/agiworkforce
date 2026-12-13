import type { ActionApprovalRequirement, AlwaysAskReason } from './approvalPolicy';

export type CrucialActionCategory =
  | 'destructive'
  | 'money'
  | 'speaking_for_user'
  | 'secrets'
  | 'leaving_workspace'
  | 'unverified_effect';

const CRUCIAL_CATEGORY: Readonly<Record<AlwaysAskReason, CrucialActionCategory | null>> = {
  purchase: 'money',
  commitment: 'money',
  payment: 'money',
  publish: 'speaking_for_user',
  upload: 'speaking_for_user',
  authorization: 'speaking_for_user',
  terms: 'speaking_for_user',
  sensitive_input: 'secrets',
  authentication: 'secrets',
  permission_change: 'secrets',
  sensitive_site: 'secrets',
  download: 'leaving_workspace',
  selection: null,
  history_navigation: null,
  reload: null,
  tab_management: 'destructive',
  window_resize: null,
  site_tool: 'unverified_effect',
  unidentified_input: null,
};

export function crucialActionCategory(
  requirement: ActionApprovalRequirement,
): CrucialActionCategory | null {
  if (!requirement.alwaysAsk || !requirement.reason) return null;
  return CRUCIAL_CATEGORY[requirement.reason];
}

export function isCrucialAction(requirement: ActionApprovalRequirement): boolean {
  return crucialActionCategory(requirement) !== null;
}

/**
 * What Auto, the default, still stops for (owner direction 2026-12-12, D-2026-12-12-04): a payment,
 * deleting or cancelling something of the person's, the final send of a form or a message, a download
 * that can run code, granting an app access or changing a permission, signing in, and any step on a
 * bank, health or other sensitive-class site. A purchase and a protected field are handed to the
 * person before any question. Everything else, a Next, a terms box, an upload, a website's own tool,
 * runs without asking; `ownWordsAllow` lets the person's own message answer a question before it is
 * asked.
 */
const AUTO_ASKS: ReadonlySet<AlwaysAskReason> = new Set<AlwaysAskReason>([
  'purchase',
  'commitment',
  'payment',
  'sensitive_input',
  'authentication',
  'authorization',
  'permission_change',
  'sensitive_site',
]);

export function asksInAutoMode(requirement: ActionApprovalRequirement): boolean {
  if (!requirement.alwaysAsk || !requirement.reason) return false;
  return (
    AUTO_ASKS.has(requirement.reason) ||
    requirement.destructive === true ||
    requirement.finalSubmit === true ||
    requirement.runsCode === true ||
    requirement.siteClass !== undefined ||
    requirement.askEveryTime === true
  );
}
