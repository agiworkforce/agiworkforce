import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/custom-connector-crypto', async (importOriginal) => ({
  ...(await importOriginal<CustomConnectorCryptoModule>()),
  encryptConnectorToken: vi.fn((token: string) => `enc:${token}`),
  decryptConnectorToken: vi.fn((value: string) => value.replace(/^enc:/, '')),
}));
vi.mock('./slack-api', async (importOriginal) => ({
  ...(await importOriginal<SlackApiModule>()),
  isSlackTokenRevoked: vi.fn(),
  revokeSlackToken: vi.fn(),
}));
vi.mock('./slack-runs', async (importOriginal) => ({
  ...(await importOriginal<SlackRunsModule>()),
  parkedSlackTasks: vi.fn(),
  stopParkedSlackTasks: vi.fn(),
}));

import { revokeSlackToken } from './slack-api';
import { readSlackWorkspaceHolding, saveSlackInstallation } from './slack-installations';
type CustomConnectorCryptoModule = typeof import('@/lib/custom-connector-crypto');
type SlackApiModule = typeof import('./slack-api');
type SlackRunsModule = typeof import('./slack-runs');

const row = {
  id: 'inst-1',
  team_id: 'T1',
  team_name: 'Acme',
  app_id: 'A1',
  bot_user_id: 'B1',
};

function database(rows: unknown[]) {
  const query = vi.fn(async () => rows);
  return { db: { query } as unknown as DatabaseAdapter, query };
}

describe('saving a Slack installation', () => {
  it('a second install keeps the first installer', async () => {
    const { db, query } = database([{ ...row, installed_by_user_id: 'user-first' }]);

    const saved = await saveSlackInstallation(db, {
      teamId: 'T1',
      teamName: 'Acme',
      enterpriseId: null,
      appId: 'A1',
      botUserId: 'B1',
      scopes: ['chat:write'],
      botToken: 'xoxb-new',
      installedByUserId: 'user-second',
    });

    expect(saved.installedByUserId).toBe('user-first');
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).not.toMatch(/installed_by_user_id\s*=\s*excluded\.installed_by_user_id/);
    expect(sql).toMatch(
      /installed_by_user_id = coalesce\(\s*slack_installations\.installed_by_user_id,\s*excluded\.installed_by_user_id\s*\)/,
    );
    expect(sql).toMatch(/bot_token_enc = excluded\.bot_token_enc/);
    expect(params).toContain('enc:xoxb-new');
    expect(revokeSlackToken).not.toHaveBeenCalled();
  });
});

describe('how an account holds a Slack workspace', () => {
  it('names the installer and the linked Slack users with the bot token', async () => {
    const { db, query } = database([
      { ...row, bot_token_enc: 'enc:xoxb-test', is_installer: false, linked: ['U1', 'U2'] },
    ]);

    await expect(
      readSlackWorkspaceHolding(db, { teamId: 'T1', userId: 'user-1' }),
    ).resolves.toEqual({
      installation: {
        id: 'inst-1',
        teamId: 'T1',
        teamName: 'Acme',
        appId: 'A1',
        botUserId: 'B1',
        botToken: 'xoxb-test',
      },
      isInstaller: false,
      linkedSlackUserIds: ['U1', 'U2'],
    });
    expect((query.mock.calls[0] as unknown as [string, unknown[]])[1]).toEqual(['T1', 'user-1']);
  });

  it('answers nothing for a workspace without the app', async () => {
    const { db } = database([]);
    await expect(
      readSlackWorkspaceHolding(db, { teamId: 'T1', userId: 'user-1' }),
    ).resolves.toBeNull();
  });
});
