// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClaimedUserScopedDb } from '../claimed-user-scope-db';
import { upsertVideoMediaAsset } from '../media-assets';
import { readAdCapState } from '@/lib/ads/caps';
import { findActiveCloudAgentRunForConversation } from '@/lib/services/cloud-agent-run-service';
import { setUsageCreditsEnabled } from '@/lib/services/prepaid-credit-service';

vi.mock('server-only', () => ({}));

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = URL.canParse(liveDatabaseUrl) && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it removes its own rows.
describe.skipIf(!live)('statements that bind their owner', () => {
  const run = randomUUID().slice(0, 8);
  const owner = `user_owner_${run}`;
  const other = `user_other_${run}`;
  const organizationId = randomUUID();
  const chats = { hidden: randomUUID(), own: randomUUID(), workspace: randomUUID() };
  let service: PostgresDatabaseAdapter;

  const video = (userId: string, conversationId: string) => {
    const id = randomUUID();
    return upsertVideoMediaAsset(
      {
        id,
        userId,
        organizationId: null,
        mimeType: 'video/mp4',
        storageUrl: `https://files.example.com/${id}`,
        storagePathname: `videos/${id}.mp4`,
        byteSize: 1,
        prompt: 'A quiet street',
        provider: 'test',
        model: 'test-video',
        sourceSurface: 'web',
        conversationId,
        metadata: {},
      },
      service,
    );
  };
  const isTemporary = async (id: string) =>
    (
      await service.query<{ temporary_chat: boolean }>(
        'select temporary_chat from public.media_assets where id = $1',
        [id],
      )
    )[0]?.temporary_chat;

  beforeAll(async () => {
    service = new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl });
    await service.execute('insert into public.profiles (id) values ($1), ($2)', [owner, other]);
    await service.execute(
      'insert into public.organizations (id, name, slug, licensed_seats) values ($1, $2, $2, 1)',
      [organizationId, `org-${run}`],
    );
    await service.execute(
      `insert into public.organization_members (organization_id, user_id, role, status)
       values ($1, $2, 'owner', 'active') on conflict do nothing`,
      [organizationId, owner],
    );
    await service.execute(
      `insert into public.web_conversations (id, user_id, organization_id, title, is_temporary)
       values ($1, $4, null, 'Hidden', true), ($2, $5, null, 'Own', true),
              ($3, $5, $6, 'Work', false)`,
      [chats.hidden, chats.own, chats.workspace, other, owner, organizationId],
    );
  });

  afterAll(async () => {
    for (const table of ['media_assets', 'cloud_agent_runs', 'web_conversations']) {
      await service.execute(`delete from public.${table} where user_id = any($1)`, [
        [owner, other],
      ]);
    }
    await service.execute('delete from public.organizations where id = $1', [organizationId]);
    await service.execute('delete from public.profiles where id = any($1)', [[owner, other]]);
    await service.dispose();
  });

  it("never reads whether another account's chat is temporary", async () => {
    expect(await isTemporary(await video(owner, chats.own))).toBe(true);
    expect(await isTemporary(await video(owner, chats.hidden))).toBe(false);
  });

  it('finds a running answer only in the workspace the caller works in', async () => {
    await service.execute(
      `insert into public.cloud_agent_runs
         (user_id, organization_id, conversation_id, request_id, origin_surface, work_mode,
          provider, model, state)
       values ($1, $2, $3, $4, 'web', 'chat', 'test', 'test-model', 'running')`,
      [owner, organizationId, chats.workspace, `request-${run}`],
    );
    const lookup = (workspace: string | null) =>
      findActiveCloudAgentRunForConversation(
        createClaimedUserScopedDb(service, { userId: owner, organizationId: workspace }),
        { userId: owner, conversationId: chats.workspace },
      );
    expect((await lookup(organizationId))?.conversationId).toBe(chats.workspace);
    expect(await lookup(null)).toBeNull();
    // The owner connection skips row security, so the statement alone decides here.
    expect(
      await findActiveCloudAgentRunForConversation(service, {
        userId: owner,
        conversationId: chats.workspace,
      }),
    ).toBeNull();
  });

  it('counts ads and switches usage credits for the caller alone', async () => {
    await service.execute(
      `insert into public.ad_decisions
         (user_id, conversation_id, message_id, arm, outcome, reason, topic, provider, ad_id,
          ad_advertiser, ad_title)
       values ($1, $2, $3, 'ads', 'ad', 'test', 'travel', 'test', 'test-ad', 'Test', 'Test')`,
      [other, chats.own, randomUUID()],
    );
    expect(await readAdCapState(service, { userId: owner, conversationId: chats.own })).toEqual({
      adsToday: 0,
      adsInConversation: 0,
      answersSinceLastAd: null,
    });
    expect(await setUsageCreditsEnabled(service, owner, true)).toBe(true);
    const rows = await service.query<{ id: string; usage_credits_enabled: boolean }>(
      'select id, usage_credits_enabled from public.profiles where id = any($1) order by id',
      [[owner, other]],
    );
    expect(rows.find((row) => row.id === owner)?.usage_credits_enabled).toBe(true);
    expect(rows.find((row) => row.id === other)?.usage_credits_enabled).toBe(false);
  });
});
