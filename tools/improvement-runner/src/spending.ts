import { TaskFailed } from './errors.ts';

/** Under this, a model could not finish a useful step. */
const SMALLEST_STEP_MICROUSD = 20_000;

/** One task's money. Every model call is given what is left, and what it cost is taken off. */
export class Spending {
  readonly #limit: number;
  #spent = 0;

  constructor(limitMicrousd: number) {
    this.#limit = limitMicrousd;
  }

  get spent(): number {
    return this.#spent;
  }

  /** The most the next call may cost, keeping back a share of the whole for a later step. */
  allowance(keepShare = 0): number {
    const left = this.#limit - this.#spent - Math.floor(this.#limit * keepShare);
    if (left < SMALLEST_STEP_MICROUSD) throw new TaskFailed('The budget of this task is used up');
    return left;
  }

  /** A call that ended without saying what it cost is counted at everything it was allowed. */
  record(costMicrousd: number | null, allowedMicrousd: number): number {
    const cost = costMicrousd ?? allowedMicrousd;
    this.#spent += cost;
    return cost;
  }
}
