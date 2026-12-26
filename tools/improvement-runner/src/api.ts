import { randomUUID } from 'node:crypto';

import type { RunnerConfig } from './config.ts';
import type {
  RunnerDeployment,
  RunnerDeploymentResult,
  RunnerFinishRequest,
  RunnerHeartbeatResponse,
  RunnerHistoryEntry,
  RunnerObservationsRequest,
  RunnerStepRequest,
  RunnerTask,
  RunnerWatchResponse,
} from './contract.ts';
import { TaskStopped } from './errors.ts';
import { HttpError, requestJson } from './http.ts';
import type { HttpAnswer } from './http.ts';

const RUNNER_PATH = '/api/improvement/runner';

/** The lease is over, the task is gone or it belongs to somebody else. */
const LOST = new Set([404, 409, 410]);

/** The server's side of the work. It owns every decision; this only asks and reports. */
export class RunnerApi {
  readonly #config: RunnerConfig;
  /** The key of a deployment that was asked for and whose answer has not arrived yet. */
  #deployLease: string | null = null;

  constructor(config: RunnerConfig) {
    this.#config = config;
  }

  async #post(path: string, body: unknown, retries: number, signal?: AbortSignal) {
    return requestJson({
      method: 'POST',
      url: `${this.#config.apiUrl}${RUNNER_PATH}${path}`,
      headers: { authorization: `Bearer ${this.#config.runnerToken}` },
      body,
      retries,
      signal,
    });
  }

  #require(answer: HttpAnswer, what: string): HttpAnswer {
    if (answer.status < 300) return answer;
    // The server answers a wrong credential as it answers an address that does not exist.
    if (answer.status === 404) {
      const why = 'nothing is there, or IMPROVEMENT_RUNNER_TOKEN is not the one it knows';
      throw new HttpError(404, `${what}: ${why}`);
    }
    throw new HttpError(answer.status, `${what}: ${errorText(answer)}`);
  }

  /** Not asked again when the answer is lost: the lease the server gave then runs out by itself. */
  async claim(signal?: AbortSignal): Promise<RunnerTask | null> {
    const { runnerId, engine } = this.#config;
    const answer = this.#require(
      await this.#post('/claim', { runnerId, engine, kinds: ['investigate', 'fix'] }, 0, signal),
      'The server gave no task',
    );
    return (answer.body as { task?: RunnerTask | null } | null)?.task ?? null;
  }

  async heartbeat(task: RunnerTask, spentMicrousd: number): Promise<RunnerHeartbeatResponse> {
    const answer = await this.#post(
      `/tasks/${task.id}/heartbeat`,
      { leaseToken: task.leaseToken, spentMicrousd },
      0,
    );
    if (LOST.has(answer.status)) {
      return { stop: true, reason: 'The task is no longer this runner’s' };
    }
    return this.#require(answer, 'The heartbeat was refused').body as RunnerHeartbeatResponse;
  }

  async step(task: RunnerTask, step: Omit<RunnerStepRequest, 'leaseToken'>): Promise<void> {
    const answer = await this.#post(
      `/tasks/${task.id}/steps`,
      { ...step, leaseToken: task.leaseToken },
      3,
    );
    if (LOST.has(answer.status)) throw new TaskStopped('The task is no longer this runner’s');
    const said = this.#require(answer, 'The step was refused').body as {
      stop?: boolean;
      reason?: string | null;
    } | null;
    if (said?.stop) throw new TaskStopped(said.reason ?? 'The server stopped the task');
  }

  /** False when the server no longer counted this runner's result. */
  async finish(task: RunnerTask, result: RunnerFinishRequest): Promise<boolean> {
    const answer = await this.#post(`/tasks/${task.id}/finish`, result, 5);
    const said = this.#require(answer, 'The result was refused').body as {
      accepted?: boolean;
    } | null;
    return said?.accepted ?? true;
  }

  async #watch(deployLease: string | null, retries: number): Promise<RunnerWatchResponse> {
    const { runnerId, engine } = this.#config;
    const answer = this.#require(
      await this.#post('/watch', { runnerId, engine, deployLease }, retries),
      'The server gave nothing to watch',
    );
    return answer.body as RunnerWatchResponse;
  }

  /** What to look at. It takes nothing, so it may be asked at any time. */
  watch(): Promise<RunnerWatchResponse> {
    return this.#watch(null, 0);
  }

  /**
   * Takes the deployment that was allowed, if there is one. The key makes asking again safe: a
   * deployment whose answer was lost comes back under the same key, now or on the next pass.
   */
  async takeDeployment(): Promise<RunnerDeployment | null> {
    this.#deployLease ??= randomUUID();
    const { deployment } = await this.#watch(this.#deployLease, 3);
    this.#deployLease = null;
    return deployment;
  }

  async observe(body: Omit<RunnerObservationsRequest, 'runnerId'>): Promise<void> {
    const answer = await this.#post(
      '/observations',
      { runnerId: this.#config.runnerId, ...body },
      3,
    );
    this.#require(answer, 'The observations were refused');
  }

  async finishDeployment(deploymentId: string, result: RunnerDeploymentResult): Promise<void> {
    const answer = await this.#post(`/deployments/${deploymentId}`, result, 5);
    this.#require(answer, 'The deployment result was refused');
  }

  async sendHistory(entries: readonly RunnerHistoryEntry[]): Promise<void> {
    const answer = await this.#post('/history', { runnerId: this.#config.runnerId, entries }, 3);
    this.#require(answer, 'The history was refused');
  }
}

function errorText({ status, body }: HttpAnswer): string {
  const error = (body as { error?: { message?: unknown } | string } | null)?.error;
  const message = typeof error === 'string' ? error : error?.message;
  return typeof message === 'string' ? `${message} (${status})` : `status ${status}`;
}
