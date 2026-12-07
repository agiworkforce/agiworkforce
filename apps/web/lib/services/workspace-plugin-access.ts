import 'server-only';

import type { ConnectorAccessDecision, ConnectorAccessPolicy } from '@agiworkforce/client-runtime';
import { evaluatePluginAliasesAccess } from '@agiworkforce/client-runtime/plugins';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { readConnectorPolicy } from '@/lib/services/connector-policy-service';
import {
  disabledPluginSkillNames,
  withDisabledPluginSkills,
} from '@/lib/services/enabled-plugin-ids';
import { diagnoseMemberPolicy } from '@/lib/services/organization-policy-gate';
import { listEnabledPluginIds } from '@/lib/services/plugin-installation-service';

/**
 * The workspace a request runs in, as that request selected it.
 *
 * `organizationId` is required and is never re-resolved here: the stored
 * workspace can differ from the one a request picks by header, so resolving it
 * again would judge a plugin by one workspace's policy and run it in another.
 * `null` is the personal workspace.
 */
export interface PluginUseScope {
  readonly userId: string;
  readonly organizationId: string | null;
}

export interface PluginUse extends PluginUseScope {
  /** The workspace's plugins feature switch. */
  readonly pluginsAllowed: boolean;
  /** Every alias one plugin is known by: its id, and its directory slug when that differs. */
  decide(aliases: readonly string[]): ConnectorAccessDecision;
  permits(aliases: readonly string[]): boolean;
}

export type PluginUseInput = PluginUseScope | PluginUse;

const UNGOVERNED: ConnectorAccessDecision = {
  allowed: true,
  code: 'ungoverned',
  reason: 'No workspace plugin policy applies.',
};

function isResolved(input: PluginUseInput): input is PluginUse {
  return typeof (input as Partial<PluginUse>).permits === 'function';
}

function personalUse(userId: string): PluginUse {
  return {
    userId,
    organizationId: null,
    pluginsAllowed: true,
    decide: () => UNGOVERNED,
    permits: () => true,
  };
}

/**
 * Reads the selected workspace's plugin feature switch and plugin policy once.
 * An unreadable policy throws rather than answering as ungoverned.
 */
export async function resolvePluginUse(
  db: DatabaseAdapter,
  input: PluginUseInput,
): Promise<PluginUse> {
  if (isResolved(input)) return input;
  const { userId, organizationId } = input;
  if (!organizationId) return personalUse(userId);

  let pluginsAllowed: boolean;
  let policy: ConnectorAccessPolicy | null;
  try {
    const [member, connectorPolicy] = await Promise.all([
      diagnoseMemberPolicy(db, organizationId, userId, null),
      readConnectorPolicy(db, organizationId),
    ]);
    pluginsAllowed = member.effective?.controls.featureAccess.plugins !== false;
    policy = connectorPolicy;
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error), userId, organizationId },
      '[plugin-policy] workspace plugin policy unreadable; plugins withheld',
    );
    throw createError.serviceUnavailable('Workspace plugin policy is unavailable. Try again.');
  }

  const decide = (aliases: readonly string[]): ConnectorAccessDecision =>
    evaluatePluginAliasesAccess(policy, aliases);
  return {
    userId,
    organizationId,
    pluginsAllowed,
    decide,
    permits: (aliases) => decide(aliases).allowed,
  };
}

export async function workspaceAllowsPlugins(
  db: DatabaseAdapter,
  input: PluginUseInput,
): Promise<boolean> {
  return (await resolvePluginUse(db, input)).pluginsAllowed;
}

/** Narrows a set of enabled registry plugin ids to those the workspace permits. */
export function restrictToPermittedPlugins(
  enabledPluginIds: ReadonlySet<string>,
  use: PluginUse,
): Set<string> {
  if (!use.pluginsAllowed) return new Set<string>();
  return withDisabledPluginSkills(
    [...enabledPluginIds].filter((pluginId) => use.permits([pluginId])),
    [...disabledPluginSkillNames(enabledPluginIds)],
  );
}

export async function listPermittedPluginIds(
  db: DatabaseAdapter,
  input: PluginUseInput,
): Promise<Set<string>> {
  const use = await resolvePluginUse(db, input);
  if (!use.pluginsAllowed) return new Set<string>();
  return restrictToPermittedPlugins(await listEnabledPluginIds(db, use.userId), use);
}
