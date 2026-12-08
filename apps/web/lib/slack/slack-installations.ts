import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { decryptConnectorToken, encryptConnectorToken } from '@/lib/custom-connector-crypto';
import { logger } from '@/lib/logger';

import { isSlackTokenRevoked, revokeSlackToken } from './slack-api';
import { parkedSlackTasks, stopParkedSlackTasks } from './slack-runs';

const BOT_TOKEN_PURPOSE = 'slack-bot-token';

export interface SlackInstallation {
  id: string;
  teamId: string;
  teamName: string;
  appId: string;
  botUserId: string;
}

export interface SlackInstallationWithToken extends SlackInstallation {
  botToken: string;
}

export interface SavedSlackInstallation extends SlackInstallation {
  /** Who holds the installer role after the save: the first installer is kept. */
  installedByUserId: string | null;
}

export interface InstalledSlackWorkspace {
  id: string;
  teamId: string;
  teamName: string;
  installedAt: string;
}

interface InstallationRow {
  id: string;
  team_id: string;
  team_name: string;
  app_id: string;
  bot_user_id: string;
}

function toIso(value: string | Date): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function mapInstallation(row: InstallationRow): SlackInstallation {
  return {
    id: row.id,
    teamId: row.team_id,
    teamName: row.team_name,
    appId: row.app_id,
    botUserId: row.bot_user_id,
  };
}

export async function saveSlackInstallation(
  db: DatabaseAdapter,
  input: {
    teamId: string;
    teamName: string;
    enterpriseId: string | null;
    appId: string;
    botUserId: string;
    scopes: readonly string[];
    botToken: string;
    installedByUserId: string;
  },
): Promise<SavedSlackInstallation> {
  const [row] = await db.query<InstallationRow & { installed_by_user_id: string | null }>(
    `insert into slack_installations (
       team_id, team_name, enterprise_id, app_id, bot_user_id, bot_scopes, bot_token_enc,
       installed_by_user_id
     ) values ($1, $2, $3, $4, $5, $6::text[], $7, $8)
     on conflict (team_id) do update
        set team_name = excluded.team_name,
            enterprise_id = excluded.enterprise_id,
            app_id = excluded.app_id,
            bot_user_id = excluded.bot_user_id,
            bot_scopes = excluded.bot_scopes,
            bot_token_enc = excluded.bot_token_enc,
            installed_by_user_id = coalesce(
              slack_installations.installed_by_user_id,
              excluded.installed_by_user_id
            )
     returning id, team_id, team_name, app_id, bot_user_id, installed_by_user_id`,
    [
      input.teamId,
      input.teamName.slice(0, 200),
      input.enterpriseId,
      input.appId,
      input.botUserId,
      [...input.scopes],
      encryptConnectorToken(input.botToken, BOT_TOKEN_PURPOSE),
      input.installedByUserId,
    ],
  );
  if (!row) throw new Error('The Slack installation was not saved');
  return { ...mapInstallation(row), installedByUserId: row.installed_by_user_id };
}

export async function findSlackInstallation(
  db: DatabaseAdapter,
  teamId: string,
): Promise<SlackInstallationWithToken | null> {
  const [row] = await db.query<InstallationRow & { bot_token_enc: string }>(
    `select id, team_id, team_name, app_id, bot_user_id, bot_token_enc
       from slack_installations
      where team_id = $1
      limit 1`,
    [teamId],
  );
  if (!row) return null;
  return {
    ...mapInstallation(row),
    botToken: decryptConnectorToken(row.bot_token_enc, BOT_TOKEN_PURPOSE),
  };
}

export async function findSlackInstallationById(
  db: DatabaseAdapter,
  installationId: string,
): Promise<SlackInstallationWithToken | null> {
  const [row] = await db.query<InstallationRow & { bot_token_enc: string }>(
    `select id, team_id, team_name, app_id, bot_user_id, bot_token_enc
       from slack_installations
      where id = $1
      limit 1`,
    [installationId],
  );
  if (!row) return null;
  return {
    ...mapInstallation(row),
    botToken: decryptConnectorToken(row.bot_token_enc, BOT_TOKEN_PURPOSE),
  };
}

export interface SlackWorkspaceHolding {
  installation: SlackInstallationWithToken;
  isInstaller: boolean;
  /** The owner's linked Slack users in this workspace, oldest first. */
  linkedSlackUserIds: string[];
}

/** How one account holds a Slack workspace: as its installer, through linked Slack users, or not. */
export async function readSlackWorkspaceHolding(
  db: DatabaseAdapter,
  input: { teamId: string; userId: string },
): Promise<SlackWorkspaceHolding | null> {
  const [row] = await db.query<
    InstallationRow & { bot_token_enc: string; is_installer: boolean; linked: unknown }
  >(
    `select installation.id, installation.team_id, installation.team_name, installation.app_id,
            installation.bot_user_id, installation.bot_token_enc,
            coalesce(installation.installed_by_user_id = $2, false) as is_installer,
            coalesce(
              (select json_agg(link.slack_user_id order by link.created_at)
                 from slack_account_links as link
                where link.installation_id = installation.id
                  and link.user_id = $2),
              '[]'::json
            ) as linked
       from slack_installations as installation
      where installation.team_id = $1
      limit 1`,
    [input.teamId, input.userId],
  );
  if (!row) return null;
  const linked = Array.isArray(row.linked)
    ? row.linked.filter((value): value is string => typeof value === 'string')
    : [];
  return {
    installation: {
      ...mapInstallation(row),
      botToken: decryptConnectorToken(row.bot_token_enc, BOT_TOKEN_PURPOSE),
    },
    isInstaller: row.is_installer === true,
    linkedSlackUserIds: linked,
  };
}

const PARKED_RUNS_OF_REMOVED = `
  select run.user_id, run.agent_run_id
    from removed
    left join slack_assistant_runs as run
      on run.installation_id = removed.id
     and run.status = 'awaiting_approval'
     and run.agent_run_id is not null`;

export async function deleteSlackInstallationForTeam(
  db: DatabaseAdapter,
  teamId: string,
): Promise<boolean> {
  const rows = await db.query<{ user_id: string | null; agent_run_id: string | null }>(
    `with removed as (
       delete from slack_installations where team_id = $1 returning id
     )
     ${PARKED_RUNS_OF_REMOVED}`,
    [teamId],
  );
  await stopParkedSlackTasks(db, parkedSlackTasks(rows), 'cancelled');
  return rows.length > 0;
}

export async function listSlackWorkspacesInstalledBy(
  scopedDb: DatabaseAdapter,
  userId: string,
): Promise<InstalledSlackWorkspace[]> {
  const rows = await scopedDb.query<{
    id: string;
    team_id: string;
    team_name: string;
    created_at: string | Date;
  }>(
    `select id, team_id, team_name, created_at
       from slack_installations
      where installed_by_user_id = $1
      order by created_at desc`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    teamId: row.team_id,
    teamName: row.team_name,
    installedAt: toIso(row.created_at),
  }));
}

export async function uninstallSlackWorkspace(
  db: DatabaseAdapter,
  input: { installationId: string; userId: string },
): Promise<SlackInstallation | null> {
  const [row] = await db.query<InstallationRow & { bot_token_enc: string }>(
    `select id, team_id, team_name, app_id, bot_user_id, bot_token_enc
       from slack_installations
      where id = $1 and installed_by_user_id = $2
      limit 1`,
    [input.installationId, input.userId],
  );
  if (!row) return null;
  try {
    await revokeSlackToken(decryptConnectorToken(row.bot_token_enc, BOT_TOKEN_PURPOSE));
  } catch (error) {
    if (!isSlackTokenRevoked(error)) throw error;
    logger.info(
      { installationId: row.id, teamId: row.team_id },
      'Slack bot token was already revoked; removing the installation',
    );
  }
  const parked = await db.query<{ user_id: string | null; agent_run_id: string | null }>(
    `with removed as (
       delete from slack_installations
        where id = $1 and installed_by_user_id = $2
        returning id
     )
     ${PARKED_RUNS_OF_REMOVED}`,
    [input.installationId, input.userId],
  );
  await stopParkedSlackTasks(db, parkedSlackTasks(parked), 'cancelled');
  return mapInstallation(row);
}
