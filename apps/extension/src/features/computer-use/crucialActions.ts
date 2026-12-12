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
 * What Auto, the default, still stops for (owner direction 2026-12-12: AGI acts on its own and pauses
 * only when a step looks unsafe, as Claude's Auto does). It submits, sends, posts, uploads, ticks
 * terms, downloads ordinary files and closes tabs without asking, except on a sensitive-class site. It
 * asks before money moves, before a secret, a sign-in, a grant of access, a permission change or a
 * sensitive site, before it deletes
 * or cancels something of the person's, before a download that can run code, and for a website's own
 * tool or an input it cannot identify. A purchase and a protected field are handed to the person
 * before any question.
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
  'site_tool',
  'unidentified_input',
]);

export function asksInAutoMode(requirement: ActionApprovalRequirement): boolean {
  if (!requirement.alwaysAsk || !requirement.reason) return false;
  return (
    AUTO_ASKS.has(requirement.reason) ||
    requirement.destructive === true ||
    requirement.runsCode === true ||
    requirement.siteClass !== undefined
  );
}
