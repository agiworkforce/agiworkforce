// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { EMPTY_SUPPORT_ASSISTANT_PAYLOAD } from '@agiworkforce/cloud-contracts/support';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type AgentModule = typeof import('@/lib/support/agent');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type TurnModule = typeof import('@/lib/support/agent/turn');

/**
 * The customer orchestration (service.ts), the assistant runner and the access
 * link against PostgreSQL, through desk's real case service: escalation, sends
 * into a human-held or finished case, close, feedback, a customer send racing a
 * specialist reply, an assistant escalation with and without a way to reach the
 * customer, and the link's limits. Same database rules as the store fixture.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;
const turnResult = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));
vi.mock('@/lib/support/agent/turn', async (importOriginal) => ({
  ...(await importOriginal<TurnModule>()),
  runSupportAssistantTurn: vi.fn(async () => turnResult.current),
}));
vi.mock('@/lib/support/agent', async (importOriginal) => ({
  ...(await importOriginal<AgentModule>()),
  isSupportAgentEnabled: vi.fn(async () => true),
}));
vi.mock('@/lib/support/conversation/model-call-gate', () => ({
  supportModelCallGate: () => async () => true,
}));

const RUN = randomUUID().slice(0, 8);
const owners: string[] = [];
const STAFF = `support_live_staff_${RUN}`;

beforeAll(async () => {
  if (!connectionString) return;
  process.env['CSRF_SECRET'] = 'x'.repeat(48);
  db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 6 });
  await db.query(`insert into public.profiles (id) values ($1) on conflict do nothing`, [STAFF]);
});

afterAll(async () => {
  if (!db) return;
  await db.execute(
    `delete from public.support_tickets where handoff_session_id in (
       select id from public.support_handoff_sessions where owner_session_key = any($1::text[]))`,
    [owners],
  );
  await db.execute(
    `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
    [owners],
  );
  // A signed-in customer in these cases has a profile, and so does the specialist.
  await db.execute(`delete from public.profiles where id = any($1::text[])`, [[STAFF, ...owners]]);
  await db.dispose();
});

async function modules() {
  return {
    store: await import('../store'),
    service: await import('../service'),
    turn: await import('../assistant-turn'),
    token: await import('../access-token'),
    cases: await import('@/lib/support/tickets/case-service'),
  };
}

function clientId(prefix = 'id'): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function start(input: { signedIn: boolean }): Promise<{ id: string; owner: string }> {
  const { store } = await modules();
  const owner = input.signedIn ? `user_live_${randomUUID().slice(0, 10)}` : `anon-${randomUUID()}`;
  owners.push(owner);
  if (input.signedIn) {
    await db.query(`insert into public.profiles (id) values ($1) on conflict do nothing`, [owner]);
  }
  const created = await store.createConversation(db, {
    ownerSessionKey: owner,
    ownerUserId: input.signedIn ? owner : null,
    clientConversationId: clientId('conv'),
    surface: 'app',
    productSurface: 'web',
    pagePath: '/help',
  });
  return { id: created.conversationId, owner };
}

async function send(id: string, owner: string, body: string, viaAccessLink = false) {
  const { service } = await modules();
  return service.sendCustomerMessage({
    conversationId: id,
    ownerSessionKey: owner,
    clientMessageId: clientId('msg'),
    body,
    viaAccessLink,
  });
}

async function thread(id: string) {
  const { store } = await modules();
  return store.listMessageRows(db, id, { after: 0, limit: 200 });
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'support conversation service (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    it('asks a signed-out customer for an email, then opens the case with it', async () => {
      const { service } = await modules();
      const { id, owner } = await start({ signedIn: false });
      await send(id, owner, 'I cannot sign in.');

      const base = {
        conversationId: id,
        ownerSessionKey: owner,
        userId: null,
        reason: 'user_requested' as const,
        details: 'Locked out after changing phones',
        category: 'account_access' as const,
        diagnostics: null,
      };
      await expect(
        service.escalateConversation({ ...base, contactEmail: null }),
      ).rejects.toMatchObject({
        reason: 'contact_email_required',
      });

      const opened = await service.escalateConversation({
        ...base,
        contactEmail: 'me@example.test',
      });
      expect(opened.alreadyOpen).toBe(false);
      expect(opened.conversation.handler).toBe('human_requested');
      expect(opened.conversation.ticket_id).not.toBeNull();
      expect(opened.events.map((event) => event.eventType)).toContain('case_opened');

      const again = await service.escalateConversation({ ...base, contactEmail: null });
      expect(again.alreadyOpen).toBe(true);
    });

    describe('what a customer types when they ask for a person', () => {
      const secrets = [
        'AKIAABCDEFGHIJ123456',
        `ghp_${'a1B2'.repeat(9)}`,
        'postgres://user:password@db.example.com:5432/x',
        `sk-proj-${'a1'.repeat(20)}`,
      ];
      const details = `My keys ${secrets.join(' and ')} fail`;
      const request = async (
        id: string,
        owner: string,
        words: string | null,
        clientMessageId?: string,
      ) => {
        const { service } = await modules();
        return service.escalateConversation({
          conversationId: id,
          ownerSessionKey: owner,
          userId: owner,
          reason: 'user_requested',
          details: words,
          clientMessageId: clientMessageId ?? null,
          contactEmail: null,
          category: 'technical',
          diagnostics: null,
        });
      };
      const ask = async (id: string, owner: string, words: string) =>
        (await request(id, owner, words)).conversation.ticket_id!;
      const stored = async (ticketId: string) => {
        const { readDeskCase } = await import('@/lib/support/tickets/desk-store');
        const [row] = await db.query<{ message: string; handover: { issue: string } }>(
          'select message, handover from public.support_tickets where id = $1',
          [ticketId],
        );
        return { row: row!, shown: (await readDeskCase(db, ticketId, true))!.handover.issue };
      };

      it('is stored and shown to staff without its secrets, on a new case and an open one', async () => {
        const { id, owner } = await start({ signedIn: true });
        await send(id, owner, 'It fails.');
        const ticketId = await ask(id, owner, details);
        await ask(id, owner, `Again: ${details}`);
        const { row, shown } = await stored(ticketId);
        for (const secret of secrets) {
          expect(JSON.stringify([row, shown])).not.toContain(secret);
        }
        expect(JSON.stringify(row)).not.toContain('user:password');
        expect(shown).toMatch(/^Again: My keys .+ fail$/);
      });

      it('is a message of theirs in the conversation, once, and names the case', async () => {
        const { id, owner } = await start({ signedIn: true });
        const ticketId = await ask(id, owner, 'The export is empty.');
        // The same request sent again after its answer was lost.
        await ask(id, owner, 'The export is empty.');
        const said = async () =>
          (await thread(id)).filter((row) => row.author === 'user').map((row) => row.body);
        expect(await said()).toEqual(['The export is empty.']);
        expect((await thread(id))[0]).toMatchObject({ author: 'user', kind: 'message' });

        const { readDeskCase } = await import('@/lib/support/tickets/desk-store');
        const opened = (await readDeskCase(db, ticketId, true))!;
        expect(opened).toMatchObject({
          title: 'The export is empty.',
          lastCustomerMessagePreview: 'The export is empty.',
        });
        expect(opened.lastCustomerMessageAt).not.toBeNull();

        // On a case support already has, the desk learns of new words as of any message.
        await ask(id, owner, 'And the second one too.');
        expect(await said()).toEqual(['The export is empty.', 'And the second one too.']);
        const later = (await readDeskCase(db, ticketId, true))!;
        expect(later.version).toBeGreaterThan(opened.version);
        expect(Date.parse(later.lastCustomerMessageAt!)).toBeGreaterThan(
          Date.parse(opened.lastCustomerMessageAt!),
        );
      });

      it('is said once however late the same request is sent again', async () => {
        const { cases } = await modules();
        const { id, owner } = await start({ signedIn: true });
        const name = clientId('ask');
        const first = await request(id, owner, 'The export is empty.', name);
        expect(first.message).toMatchObject({
          author: 'user',
          body: 'The export is empty.',
          clientMessageId: name,
        });
        // The answer to the request was lost, a specialist replied, and the button is pressed again.
        await db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId: first.conversation.ticket_id!,
            staffUserId: STAFF,
            clientMessageId: clientId('staff'),
            body: 'We are looking at it.',
            then: 'awaiting_customer',
          }),
        );
        const again = await request(id, owner, 'The export is empty.', name);
        expect(again.message).toEqual(first.message);
        const said = async () =>
          (await thread(id)).filter((row) => row.author === 'user').map((row) => row.body);
        expect(await said()).toEqual(['The export is empty.']);

        // Said again on purpose it is new, and a request without words adds no message.
        await request(id, owner, 'The export is empty.', clientId('ask'));
        expect(await said()).toHaveLength(2);
        expect((await request(id, owner, null)).message).toBeNull();
        expect(await said()).toHaveLength(2);
      });

      it('is cleared when staff read a case stored before it was', async () => {
        const { id, owner } = await start({ signedIn: true });
        await send(id, owner, 'It fails.');
        const ticketId = await ask(id, owner, 'It fails.');
        await db.execute(
          `update public.support_tickets
              set handover = jsonb_set(handover, '{issue}', to_jsonb($2::text)) where id = $1`,
          [ticketId, details],
        );
        const { shown } = await stored(ticketId);
        expect(shown).toMatch(/^My keys .+ fail$/);
        for (const secret of secrets) expect(shown).not.toContain(secret);
      });

      it('opens the case whatever characters it or the assistant’s last answer holds', async () => {
        const { id, owner } = await start({ signedIn: true });
        await send(id, owner, 'It fails.');
        // The handover keeps the start of each answer, and this one is cut inside the emoji.
        await db.execute(
          `with s as (update public.support_handoff_sessions set message_seq = message_seq + 1
                       where id = $1 returning id, message_seq)
           insert into public.support_handoff_messages (session_id, seq, author, kind, body)
           select id, message_seq, 'ai', 'message', $2 from s`,
          [id, `${'a'.repeat(299)}\u{1F600} done`],
        );
        const ticketId = await ask(id, owner, `Half a pair \uD83D and a zero \u0000 here`);
        expect((await stored(ticketId)).shown).toBe('Half a pair \uFFFD and a zero  here');
      });
    });

    it('a customer message into a person-held case starts no assistant turn', async () => {
      const { service } = await modules();
      const { id, owner } = await start({ signedIn: true });
      await send(id, owner, 'Charged twice.');
      await service.escalateConversation({
        conversationId: id,
        ownerSessionKey: owner,
        userId: owner,
        reason: 'user_requested',
        details: null,
        contactEmail: null,
        category: 'billing',
        diagnostics: null,
      });
      const sent = await send(id, owner, 'Any update?');
      expect(sent.lease).toBeNull();
      expect(sent.conversation.assistant_pending).toBe(false);
    });

    it('closing resolves the case, and a later message reopens both', async () => {
      const { service } = await modules();
      const { id, owner } = await start({ signedIn: true });
      await send(id, owner, 'Refund please.');
      await service.escalateConversation({
        conversationId: id,
        ownerSessionKey: owner,
        userId: owner,
        reason: 'user_requested',
        details: null,
        contactEmail: null,
        category: 'refund',
        diagnostics: null,
      });

      const closed = await service.closeCustomerConversation({
        conversationId: id,
        ownerSessionKey: owner,
        outcome: 'resolved',
      });
      expect(closed.conversation.status).toBe('closed');
      expect(closed.conversation.ticket_status).toBe('resolved');
      expect(closed.events.at(-1)?.eventType).toBe('conversation_closed');

      const reopened = await send(id, owner, 'Actually it came back.');
      expect(reopened.stored.reopened).toBe(true);
      expect(reopened.conversation.status).toBe('active');
      expect(reopened.events.map((event) => event.eventType)).toContain('conversation_reopened');
      expect(reopened.conversation.ticket_status).not.toBe('resolved');
    });

    it('records feedback in the shape the table requires and refuses what does not fit', async () => {
      const { store } = await modules();
      const { id, owner } = await start({ signedIn: false });
      const { lease } = await send(id, owner, 'How do I export?');
      const answer = await db.transaction((tx) =>
        store.appendAssistantMessage(tx, {
          conversationId: id,
          lease: lease!,
          body: 'Settings, Data, Export.',
          payload: EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        }),
      );
      const seq = Number(answer!.seq);

      const record = (feedback: Parameters<typeof store.recordFeedback>[1]['feedback']) =>
        db.transaction((tx) => store.recordFeedback(tx, { conversationId: id, feedback }));

      await record({ kind: 'answer', messageSeq: seq, helpful: false, comment: null });
      await record({ kind: 'answer', messageSeq: seq, helpful: true, comment: 'found it' });
      await expect(
        record({ kind: 'answer', messageSeq: 1, helpful: true, comment: null }),
      ).rejects.toMatchObject({ reason: 'invalid_transition' });
      await expect(record({ kind: 'csat', rating: 5, comment: null })).rejects.toMatchObject({
        reason: 'invalid_transition',
      });
      await record({ kind: 'resolution', helpful: true, comment: null });

      const rows = await db.query<{
        kind: string;
        helpful: boolean | null;
        comment: string | null;
      }>(
        `select kind, helpful, comment from public.support_feedback where session_id = $1 order by kind`,
        [id],
      );
      expect(rows).toEqual([
        { kind: 'answer', helpful: true, comment: 'found it' },
        { kind: 'resolution', helpful: true, comment: null },
      ]);
      const [conversation] = await db.query<{ resolution: string | null }>(
        `select resolution from public.support_handoff_sessions where id = $1`,
        [id],
      );
      expect(conversation?.resolution).toBe('ai_confirmed');
    });

    it('a customer send racing a specialist reply on the same case neither deadlocks nor loses a row', async () => {
      const { service, cases } = await modules();
      const { id, owner } = await start({ signedIn: true });
      await send(id, owner, 'Help with my plan.');
      const opened = await service.escalateConversation({
        conversationId: id,
        ownerSessionKey: owner,
        userId: owner,
        reason: 'user_requested',
        details: null,
        contactEmail: null,
        category: 'subscription',
        diagnostics: null,
      });
      const ticketId = opened.conversation.ticket_id!;

      const races = Array.from({ length: 5 }, (_, i) => [
        send(id, owner, `customer ${i}`),
        db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: clientId('reply'),
            body: `specialist ${i}`,
            then: 'awaiting_customer',
          }),
        ),
      ]).flat();
      const settled = await Promise.allSettled(races);
      expect(settled.filter((result) => result.status === 'rejected')).toEqual([]);

      const rows = await thread(id);
      const seqs = rows.map((row) => Number(row.seq));
      expect(new Set(seqs).size).toBe(seqs.length);
      expect(rows.filter((row) => row.author === 'agent')).toHaveLength(5);
      expect(rows.filter((row) => row.author === 'user')).toHaveLength(6);
    });

    it('an assistant hand-over opens a case only when someone can be answered', async () => {
      const { turn, store } = await modules();
      const handover = {
        kind: 'escalate_now',
        reason: 'user_requested',
        category: 'billing',
        priority: 'normal',
        handover: { issue: 'Customer wants a person' },
      };
      turnResult.current = {
        body: "I've asked the support team to take over this conversation.",
        payload: EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        toolRuns: [],
        recommendation: handover,
        trace: {
          intent: 'human_request',
          path: 'escalate',
          frustrated: false,
          route: null,
          rejectedBy: null,
        },
      };

      for (const signedIn of [false, true]) {
        const { id, owner } = await start({ signedIn });
        const sent = await send(id, owner, 'I want a person.');
        await turn.runAssistantTurns({
          request: new Request('https://support.invalid/') as never,
          conversation: sent.conversation,
          ownerSessionKey: owner,
          userId: signedIn ? owner : null,
          viewer: {
            isSignedIn: signedIn,
            userId: signedIn ? owner : null,
            organizationId: null,
          },
          lease: sent.lease!,
        });
        const after = await store.getOwnedConversation(db, owner, id);
        const rows = await thread(id);
        const reply = rows.find((row) => row.author === 'ai');
        if (signedIn) {
          expect(after?.ticket_id).not.toBeNull();
          expect(after?.handler).toBe('human_requested');
          expect(reply?.body).toContain('take over');
        } else {
          expect(after?.ticket_id).toBeNull();
          expect(after?.handler).toBe('ai');
          expect(reply?.body).toContain('leave an email');
          expect((reply?.payload as { humanOffered?: boolean }).humanOffered).toBe(true);
        }
        expect(after?.assistant_pending).toBe(false);
      }
    });

    it('never starts the assistant for a link holder on an account-owned conversation', async () => {
      const { id, owner } = await start({ signedIn: true });
      const sent = await send(id, owner, 'From the email link.', true);
      expect(sent.lease).toBeNull();
      const anonymous = await start({ signedIn: false });
      const fromLink = await send(anonymous.id, anonymous.owner, 'From my link.', true);
      expect(fromLink.lease).not.toBeNull();
    });

    it('an access link opens one conversation, for its owner, until it expires or the owner changes', async () => {
      const { token, store } = await modules();
      const { id, owner } = await start({ signedIn: false });
      const other = await start({ signedIn: false });
      const minted = await token.mintConversationAccessToken(db, id);
      expect(minted).toBeTruthy();

      expect(await token.ownerKeyFromAccessToken(db, id, minted)).toBe(owner);
      expect(await token.ownerKeyFromAccessToken(db, other.id, minted)).toBeNull();
      expect(await token.ownerKeyFromAccessToken(db, id, `${minted}x`)).toBeNull();
      const [payload, signature] = minted!.split('.');
      const forged = Buffer.from(
        JSON.stringify({
          ...JSON.parse(Buffer.from(payload!, 'base64url').toString()),
          conversationId: other.id,
        }),
      ).toString('base64url');
      expect(
        await token.ownerKeyFromAccessToken(db, other.id, `${forged}.${signature}`),
      ).toBeNull();
      const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
      expect(await token.ownerKeyFromAccessToken(db, id, minted, later)).toBeNull();

      // Claimed into an account: the link no longer opens it.
      const account = `user_live_${randomUUID().slice(0, 10)}`;
      owners.push(account);
      expect(
        await store.claimAnonymousConversation(db, {
          conversationId: id,
          anonymousSessionKey: owner,
          userId: account,
        }),
      ).toBe('claimed');
      expect(await token.ownerKeyFromAccessToken(db, id, minted)).toBeNull();
      // And an account-owned conversation gets no link unless it is a recovery or appeal case.
      expect(await token.mintConversationAccessToken(db, id)).toBeNull();
    });

    it('revokes a link when the case finishes or the contact address changes', async () => {
      const { token, service, store } = await modules();
      const { id, owner } = await start({ signedIn: false });
      await send(id, owner, 'Need help.');
      await service.escalateConversation({
        conversationId: id,
        ownerSessionKey: owner,
        userId: null,
        reason: 'user_requested',
        details: null,
        contactEmail: 'first@example.test',
        category: 'other',
        diagnostics: null,
      });
      const beforeChange = await token.mintConversationAccessToken(db, id);
      expect(await token.ownerKeyFromAccessToken(db, id, beforeChange)).toBe(owner);

      // The same address again changes nothing; a new address revokes the old link.
      await db.transaction((tx) =>
        store.setContactEmail(tx, { conversationId: id, email: 'first@example.test' }),
      );
      expect(await token.ownerKeyFromAccessToken(db, id, beforeChange)).toBe(owner);
      await db.transaction((tx) =>
        store.setContactEmail(tx, { conversationId: id, email: 'attacker@example.test' }),
      );
      expect(await token.ownerKeyFromAccessToken(db, id, beforeChange)).toBeNull();

      const beforeClose = await token.mintConversationAccessToken(db, id);
      expect(await token.ownerKeyFromAccessToken(db, id, beforeClose)).toBe(owner);
      await service.closeCustomerConversation({
        conversationId: id,
        ownerSessionKey: owner,
        outcome: 'resolved',
      });
      expect(await token.ownerKeyFromAccessToken(db, id, beforeClose)).toBeNull();

      // A finished case gets no new link; reopening it starts a new epoch, so a
      // link minted while it was finished could not outlive the reopen either.
      expect(await token.mintConversationAccessToken(db, id)).toBeNull();
      const epochOf = async () =>
        Number(
          (
            await db.query<{ access_epoch: number }>(
              `select access_epoch from public.support_handoff_sessions where id = $1`,
              [id],
            )
          )[0]?.access_epoch,
        );
      const finishedEpoch = await epochOf();
      const reopened = await service.escalateConversation({
        conversationId: id,
        ownerSessionKey: owner,
        userId: null,
        reason: 'user_requested',
        details: null,
        contactEmail: 'attacker@example.test',
        category: 'other',
        diagnostics: null,
      });
      expect(reopened.alreadyOpen).toBe(false);
      expect(await epochOf()).toBe(finishedEpoch + 1);
      const afterReopen = await token.mintConversationAccessToken(db, id);
      expect(await token.ownerKeyFromAccessToken(db, id, afterReopen)).toBe(owner);
    });

    it('records a message sent through a link as such', async () => {
      const { id, owner } = await start({ signedIn: false });
      const sent = await send(id, owner, 'From the link.', true);
      expect(sent.stored.message.payload).toEqual({ via: 'access_link' });
      const plain = await send(id, owner, 'From my browser.');
      expect(plain.stored.message.payload).toEqual({});
    });
  },
);
