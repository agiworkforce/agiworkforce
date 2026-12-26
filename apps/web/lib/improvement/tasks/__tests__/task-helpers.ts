import type { ImprovementTaskKind, RunnerTask } from '@agiworkforce/cloud-contracts/improvement';

import { claimTask, finishTask, queueTask } from '../index';

import { ENGINEER, seedIssue, type Engine } from './engine-fixtures';

export const RUNNER = {
  runnerId: 'runner-one',
  engine: 'claude',
  kinds: ['investigate', 'fix'] as ImprovementTaskKind[],
};
export const OTHER = { ...RUNNER, runnerId: 'runner-two' };

export const investigation = {
  outcome: 'cause_found' as const,
  rootCause: 'The route is read before the picker stores the choice.',
  evidence: ['apps/web/features/chat/components/composer/ModelPicker.tsx:41'],
  proposedChange: 'Read the route after the choice is stored.',
  files: ['apps/web/features/chat/components/composer/ModelPicker.tsx'],
  testPlan: 'Pick a model, send, and read the route of the reply.',
  confidence: 0.8,
};

/** Work on the engine's database, the way staff and runners start it. */
export function taskHelpers(engine: Engine) {
  const claim = (runner = RUNNER) => claimTask(engine.db, runner);

  async function queue(issueId: string, kind: ImprovementTaskKind): Promise<string> {
    const { taskId } = await engine.db.transaction((tx) =>
      queueTask(tx, { issueId, kind, actor: ENGINEER }),
    );
    return taskId;
  }

  async function claimed(
    kind: ImprovementTaskKind = 'investigate',
  ): Promise<{ issueId: string; task: RunnerTask }> {
    const issueId = await seedIssue(engine.db, {
      status: kind === 'fix' ? 'ready_for_engineering' : 'awaiting_investigation',
    });
    await queue(issueId, kind);
    const task = await claim();
    if (!task) throw new Error('The queued task was not handed out');
    return { issueId, task };
  }

  /** What a runner answers once it was told to stop. */
  const stopped = (task: RunnerTask, over: { spentMicrousd?: number; reason?: string } = {}) =>
    finishTask(engine.db, task.id, {
      outcome: 'failed',
      leaseToken: task.leaseToken,
      spentMicrousd: 0,
      reason: 'The server stopped the task.',
      ...over,
    });

  return { claim, queue, claimed, stopped };
}
