import * as vscode from 'vscode';
import { type AgentMode } from '@agiworkforce/types';
import { DEVELOPER_AGENT_MODE_LABELS } from '@agiworkforce/local-runtime-contract';

import type { AccountIdentity } from '../../utils/api';

export function scheduledCancellationDate(
  identity: AccountIdentity | null | undefined,
): string | undefined {
  if (identity?.cancelAtPeriodEnd !== true) return undefined;
  return formatDate(identity.currentPeriodEnd);
}

function formatDate(iso: string | undefined): string | undefined {
  if (iso === undefined) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Who bills the plan, in the person's words. "Organization-managed" only when
 * the server says an organization owns the plan (a Team or Enterprise seat); a
 * personal plan granted by hand (`manual`) has no billing surface to name.
 */
function billingOwnerLabel(identity: AccountIdentity): string | undefined {
  if (identity.billingOwner === 'organization') return 'Organization-managed';
  switch (identity.subscriptionSource) {
    case 'stripe':
      return 'Web billing';
    case 'apple':
      return 'Apple App Store';
    case 'google':
      return 'Google Play';
    case 'manual':
    case 'none':
    case undefined:
      return undefined;
  }
}

export function describeAccountPlan(identity: AccountIdentity): string {
  const endsOn = scheduledCancellationDate(identity);
  if (endsOn !== undefined) {
    return `${identity.planName} plan · ends ${endsOn}`;
  }
  const owner = billingOwnerLabel(identity);
  return owner === undefined ? `${identity.planName} plan` : `${identity.planName} plan · ${owner}`;
}

export function buildAccountIdentityItems(
  isSignedIn: boolean,
  identity: AccountIdentity | undefined,
): vscode.QuickPickItem[] {
  if (!isSignedIn) return [];
  const endsOn = scheduledCancellationDate(identity);

  return [
    { label: 'AGI Cloud account', kind: vscode.QuickPickItemKind.Separator },
    identity
      ? {
          label: `$(account) ${identity.displayName}`,
          description: identity.email ?? 'Signed-in account',
          detail: 'Signs you in from this editor',
        }
      : {
          label: '$(account) Account identity unavailable',
          description: 'Reconnect or try again',
        },
    identity
      ? {
          label: `$(organization) ${identity.accountType}`,
          description: describeAccountPlan(identity),
          detail:
            endsOn === undefined
              ? 'Who owns this plan'
              : `Access remains active through ${endsOn}, then the plan ends`,
        }
      : {
          label: '$(organization) Plan owner unavailable',
          description: 'Managed Cloud plan could not be verified',
        },
  ];
}

export type TrustReviewAction = 'permission-docs' | 'privacy-settings';
export type TrustReviewItem = vscode.QuickPickItem & { action?: TrustReviewAction };

export function buildTrustReviewItems(
  mode: AgentMode,
  identity: AccountIdentity | undefined,
): TrustReviewItem[] {
  const boundaryDescription = identity
    ? `Each chat labels whether ${identity.displayName}'s plan, a provider key, or a local model owns the request`
    : 'Each chat labels Local, provider BYOK, or Managed Cloud before a request is sent';

  return [
    { label: 'Trust & review', kind: vscode.QuickPickItemKind.Separator },
    {
      label: `$(shield) Autonomy: ${DEVELOPER_AGENT_MODE_LABELS[mode]}`,
      description: 'Review permission behavior and autonomy docs',
      action: 'permission-docs',
    },
    {
      label: '$(warning) Review generated code and commands',
      description: 'AI output can be wrong; inspect changes before accepting them',
    },
    {
      label: '$(lock) Where each chat runs: shown in chat',
      description: boundaryDescription,
    },
    {
      label: '$(eye) Privacy & data controls',
      description: 'Open AGI Cloud privacy settings on Web: telemetry, export, deletion',
      action: 'privacy-settings',
    },
  ];
}
