// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it } from 'vitest';
import { INSERT_ASSISTANT_TURN_SQL } from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence';
import { EXECUTOR_HELD_TASK_STATES } from '@/lib/services/cloud-agent-run-service';
import { INSERT_MESSAGE_SQL } from '../message-thread';
import { CANCEL_RESEARCH_PLAN_SQL, researchPlanStartRefusal } from '../research-plan-decision';

const connectionString = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = connectionString !== '' && LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
const pool = live ? createDatabaseClient({ provider: 'postgres', connectionString }) : null;

afterAll(async () => {
  await pool?.dispose();
});

class RollBack extends Error {}

const RUN_ID = '0190a000-0000-4000-8000-00000000000a';
const proposed = {
  phase: 'awaiting_approval',
  runId: RUN_ID,
  steps: [{ id: 'plan-1', type: 'search', description: 'prices', status: 'pending' }],
};

interface PlanChat {
  tx: DatabaseAdapter;
  planId: string;
  cancel: () => Promise<boolean>;
  research: () => Promise<Record<string, unknown> | undefined>;
  /** What a page that still has the plan as it was proposed writes over it. */
  saveFromStalePage: () => Promise<void>;
  /** What the run that proposed the plan writes when it settles after the page. */
  saveFromRun: () => Promise<void>;
  answerAgain: (metadata: Record<string, unknown>) => Promise<string>;
  /** A research that was begun after the plan and is still being written. */
  researchRuns: (run?: { state?: string; answers?: 'this' | 'another' }) => Promise<void>;
  refusal: (
    ask?: Partial<Parameters<typeof researchPlanStartRefusal>[1]>,
  ) => Promise<string | null>;
}

async function inPlanChat(story: (chat: PlanChat) => Promise<void>): Promise<void> {
  await pool!
    .transaction(async (tx: DatabaseAdapter) => {
      const userId = `qa-research-plan-${randomUUID()}`;
      const [conversationId, questionId, planId] = [randomUUID(), randomUUID(), randomUUID()];
      await tx.execute(`insert into public.web_conversations (id, user_id) values ($1, $2)`, [
        conversationId,
        userId,
      ]);
      const save = (id: string, role: string, metadata: unknown, parentId: string | null) =>
        tx.query(INSERT_MESSAGE_SQL, [
          id,
          conversationId,
          role,
          'fixture',
          null,
          JSON.stringify(metadata),
          parentId,
        ]);
      await save(questionId, 'user', {}, null);
      await save(planId, 'assistant', { research: proposed }, questionId);
      await story({
        tx,
        planId,
        cancel: async () =>
          (
            await tx.query(CANCEL_RESEARCH_PLAN_SQL, [
              planId,
              conversationId,
              userId,
              null,
              [...EXECUTOR_HELD_TASK_STATES],
            ])
          ).length === 1,
        research: async () => {
          const [row] = await tx.query<{ research: Record<string, unknown> }>(
            `select metadata -> 'research' as research from web_messages
              where id = $1 and deleted_at is null`,
            [planId],
          );
          return row?.research;
        },
        saveFromStalePage: async () => {
          await save(planId, 'assistant', { research: proposed, researchOffer: false }, null);
        },
        saveFromRun: async () => {
          await tx.execute(INSERT_ASSISTANT_TURN_SQL, [
            planId,
            conversationId,
            'fixture',
            'fixture-model',
            'fixture-provider',
            1,
            1,
            JSON.stringify({ research: proposed }),
            userId,
            null,
            questionId,
            true,
          ]);
        },
        answerAgain: async (metadata) => {
          const id = randomUUID();
          await tx.execute(
            `insert into public.web_messages
               (id, conversation_id, role, content, metadata, parent_id, created_at)
             values ($1, $2, 'assistant', 'fixture', $3::jsonb, $4, now() + interval '1 minute')`,
            [id, conversationId, JSON.stringify(metadata), questionId],
          );
          return id;
        },
        researchRuns: async ({ state = 'running', answers } = {}) => {
          const runId = randomUUID();
          await tx.execute(
            `insert into public.cloud_agent_runs
               (id, user_id, request_id, conversation_id, origin_surface, work_mode, state,
                provider, model, created_at)
             values ($1, $2, $3, $4, 'web', 'research', $5, 'fixture', 'fixture',
                     now() + interval '1 minute')`,
            [runId, userId, `qa-run-${runId}`, conversationId, state],
          );
          if (!answers) return;
          const asked = answers === 'this' ? questionId : randomUUID();
          if (answers === 'another') await save(asked, 'user', {}, null);
          await tx.execute(
            `update web_messages set metadata = jsonb_build_object('answeringRunId', $2::text)
              where id = $1`,
            [asked, runId],
          );
        },
        refusal: async (ask) => {
          const refused = await researchPlanStartRefusal(tx, {
            userId,
            organizationId: null,
            conversationId,
            planMessageId: planId,
            runId: RUN_ID,
            replacesMessageIds: [],
            retriesRun: false,
            ...ask,
          });
          return refused?.code ?? null;
        },
      });
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a research plan the person cancelled', () => {
  it('is cancelled once and stays so whoever saves the proposed plan after it', async () => {
    await inPlanChat(async ({ cancel, research, saveFromStalePage, saveFromRun }) => {
      expect(await cancel()).toBe(true);
      expect(await cancel()).toBe(false);
      await saveFromStalePage();
      expect(await research()).toMatchObject({ phase: 'interrupted', steps: proposed.steps });
      await saveFromRun();
      expect(await research()).toMatchObject({ phase: 'interrupted', steps: proposed.steps });
    });
  });

  it('is not started, by its message or by its run, unless the person starts it again', async () => {
    await inPlanChat(async ({ cancel, refusal }) => {
      expect(await refusal()).toBeNull();
      await cancel();
      expect(await refusal()).toBe('research_plan_cancelled');
      expect(await refusal({ planMessageId: undefined })).toBe('research_plan_cancelled');
      expect(await refusal({ runId: undefined })).toBe('research_plan_cancelled');
      expect(await refusal({ retriesRun: true })).toBeNull();
    });
  });

  it('is unknown to the chat of another person', async () => {
    await inPlanChat(async ({ cancel, refusal }) => {
      await cancel();
      expect(await refusal({ userId: 'somebody-else', planMessageId: undefined })).toBeNull();
    });
  });

  it('is not started again once its answer took its place elsewhere', async () => {
    await inPlanChat(async ({ tx, planId, refusal }) => {
      await tx.execute('delete from web_messages where id = $1', [planId]);
      expect(await refusal()).toBe('research_plan_replaced');
      expect(await refusal({ retriesRun: true })).toBe('research_plan_replaced');
      expect(await refusal({ planMessageId: undefined })).toBeNull();
    });
  });

  it('is not started again beside the research it became, and may be beside another plan', async () => {
    await inPlanChat(async ({ answerAgain, refusal }) => {
      await answerAgain({ research: { phase: 'awaiting_approval' } });
      expect(await refusal()).toBeNull();
      await answerAgain({ research: { phase: 'complete' } });
      expect(await refusal()).toBe('research_plan_replaced');
      expect(await refusal({ planMessageId: undefined })).toBe('research_plan_replaced');
      expect(await refusal({ planMessageId: undefined, runId: undefined })).toBeNull();
    });
  });

  it.each(['interrupted', 'error', 'paused'])(
    'never stands in the way of a Retry of its research that ended as %s',
    async (phase) => {
      await inPlanChat(async ({ planId, answerAgain, refusal }) => {
        const answerId = await answerAgain({ research: { phase, runId: RUN_ID } });

        expect(await refusal({ planMessageId: undefined, retriesRun: true })).toBeNull();
        expect(await refusal({ planMessageId: undefined })).toBeNull();
        expect(
          await refusal({ planMessageId: undefined, replacesMessageIds: [answerId] }),
        ).toBeNull();
        // The Start of the kept plan, also from a tab too old to name it.
        expect(await refusal()).toBe('research_plan_replaced');
        expect(await refusal({ planMessageId: undefined, replacesMessageIds: [planId] })).toBe(
          'research_plan_replaced',
        );
      });
    },
  );

  it('never stands in the way of a Retry after it was cancelled and started again', async () => {
    await inPlanChat(async ({ planId, cancel, answerAgain, refusal }) => {
      await cancel();
      await answerAgain({ research: { phase: 'interrupted', runId: RUN_ID } });

      expect(await refusal({ planMessageId: undefined, retriesRun: true })).toBeNull();
      expect(await refusal({ planMessageId: undefined })).toBeNull();
      expect(await refusal({ retriesRun: true })).toBe('research_plan_replaced');
      expect(await refusal({ planMessageId: undefined, replacesMessageIds: [planId] })).toBe(
        'research_plan_replaced',
      );
    });
  });

  it('is not cancelled any more once its research has an answer', async () => {
    await inPlanChat(async ({ cancel, answerAgain, research }) => {
      await answerAgain({ research: { phase: 'interrupted' } });
      expect(await cancel()).toBe(false);
      expect(await research()).toMatchObject({ phase: 'awaiting_approval' });
    });
  });

  it.each([
    ['a Start that is taking its place', undefined, false],
    ['its own question', { answers: 'this' as const }, false],
    ['another question', { answers: 'another' as const }, true],
    ['nobody any more', { state: 'failed' }, true],
  ])('is cancelled only while no research runs for it: one for %s', async (_who, run, done) => {
    await inPlanChat(async ({ cancel, researchRuns }) => {
      await researchRuns(run);
      expect(await cancel()).toBe(done);
    });
  });
});
