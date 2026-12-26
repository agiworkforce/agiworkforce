import {
  COUNCIL_STAGES,
  COUNCIL_TASK_STATUSES,
  isCouncilSettled,
  type CouncilAgent,
  type CouncilRun,
  type CouncilStage,
  type CouncilTask,
  type CouncilTaskStatus,
} from '@agiworkforce/cloud-contracts';

export type StageState = 'done' | 'current' | 'upcoming' | 'skipped';

export interface StageProgress {
  stage: CouncilStage;
  state: StageState;
  finished: number;
  total: number;
}

/**
 * Where a task stands on the board: what moves first, then what is stuck, what
 * waits and what is over.
 */
const TASK_PLACE: Readonly<Record<CouncilTaskStatus, { order: number; over: boolean }>> = {
  in_progress: { order: 0, over: false },
  under_review: { order: 1, over: false },
  blocked: { order: 2, over: false },
  assigned: { order: 3, over: false },
  pending: { order: 4, over: false },
  failed: { order: 5, over: true },
  completed: { order: 6, over: true },
  skipped: { order: 7, over: true },
  cancelled: { order: 8, over: true },
};

function isOver(task: CouncilTask): boolean {
  return TASK_PLACE[task.status].over;
}

export function stageProgress(run: CouncilRun): StageProgress[] {
  const current = COUNCIL_STAGES.indexOf(run.stage);
  return COUNCIL_STAGES.filter((stage) => stage !== 'done').map((stage, index) => {
    const tasks = run.tasks.filter((task) => task.stage === stage);
    const finished = tasks.filter(isOver).length;
    const progressed =
      tasks.some((task) => task.status === 'completed') ||
      // The council checks figures and links itself, without an agent.
      (stage === 'verify' && run.checks.length > 0);
    const over = isCouncilSettled(run) || index < current;
    let state: StageState = 'upcoming';
    if (over) state = progressed ? 'done' : 'skipped';
    else if (index === current) state = 'current';
    return { stage, state, finished, total: tasks.length };
  });
}

export function agentsAtWork(run: CouncilRun): CouncilAgent[] {
  return run.agents.filter((agent) => agent.status === 'working');
}

export interface TaskGroup {
  status: CouncilTaskStatus;
  tasks: CouncilTask[];
}

export function taskBoard(run: CouncilRun): TaskGroup[] {
  return [...COUNCIL_TASK_STATUSES]
    .sort((left, right) => TASK_PLACE[left].order - TASK_PLACE[right].order)
    .flatMap((status) => {
      const tasks = run.tasks.filter((task) => task.status === status);
      return tasks.length > 0 ? [{ status, tasks }] : [];
    });
}

/** The unfinished tasks this one waits for, by title. Tasks of one kind share theirs. */
export function waitsFor(run: CouncilRun, task: CouncilTask): string[] {
  if (isOver(task)) return [];
  const byId = new Map(run.tasks.map((candidate) => [candidate.id, candidate]));
  const titles = task.dependsOn.flatMap((id) => {
    const dependency = byId.get(id);
    return dependency && !isOver(dependency) ? [dependency.title] : [];
  });
  return [...new Set(titles)];
}
