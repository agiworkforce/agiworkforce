import { evaluatePluginAccess } from '../connectors/policy';
import type { ConnectorAccessDecision, ConnectorAccessPolicy } from '../connectors/types';

const UNGOVERNED: ConnectorAccessDecision = {
  allowed: true,
  code: 'ungoverned',
  reason: 'No workspace plugin policy applies.',
};

const NO_ALIAS: ConnectorAccessDecision = {
  allowed: false,
  code: 'plugin_not_allowed',
  reason: 'This plugin has no name the workspace plugin policy can check.',
};

/**
 * One plugin known by several names, such as a directory id and its slug.
 * A block on any name refuses; an allowlist admits when any name is on it.
 * Judging only the name a caller typed let a slug pass a block on the id.
 */
export function evaluatePluginAliasesAccess(
  policy: ConnectorAccessPolicy | null,
  aliases: readonly string[],
): ConnectorAccessDecision {
  if (!policy) return UNGOVERNED;
  const names = [...new Set(aliases.map((alias) => alias.trim()).filter(Boolean))];
  if (names.length === 0) return NO_ALIAS;
  const decisions = names.map((name) => evaluatePluginAccess(policy, name));
  return (
    decisions.find((decision) => decision.code === 'plugin_blocked') ??
    decisions.find((decision) => decision.allowed) ??
    decisions[0]!
  );
}
