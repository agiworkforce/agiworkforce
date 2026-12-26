export class ImprovementTaskNotFoundError extends Error {
  constructor(readonly taskId: string) {
    super('No such engineering task');
    this.name = 'ImprovementTaskNotFoundError';
  }
}

/** The work cannot be started, stopped or repeated from where it is. The message is written for staff. */
export class TaskNotPossibleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaskNotPossibleError';
  }
}
