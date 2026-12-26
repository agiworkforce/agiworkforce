import { followCouncil, type CouncilApi } from '@agiworkforce/client-runtime';
import {
  isCouncilMoving,
  type CouncilAction,
  type CouncilMessageReference,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import { ChromeCouncilError, councilErrorText } from '../cloud-bridge/councilClient';
import { t } from '../../i18n';

const GONE_STATUSES: ReadonlySet<number> = new Set([403, 404, 410]);

export interface CouncilView {
  run: CouncilRun | null;
  /** Why the council cannot be read now. It keeps working on the server. */
  unreadable: 'unreachable' | 'gone' | null;
  /** The action on its way, or a stop that is still to happen, so the other controls wait. */
  busy: CouncilAction['action'] | null;
  error: string | null;
}

export interface CouncilFollowerDependencies {
  api: CouncilApi;
  /** Called whenever what a council's message shows may have changed. */
  changed: (runId: string) => void;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/**
 * What this panel knows of the councils in the open chat. It only reads and
 * asks: leaving a chat or closing the panel stops the reading, never a council.
 */
export class CouncilFollower {
  private readonly runs = new Map<string, CouncilRun>();
  private readonly reading = new Map<string, AbortController>();
  private readonly unreadable = new Map<string, 'unreachable' | 'gone'>();
  private readonly busy = new Map<string, CouncilAction['action']>();
  private readonly errors = new Map<string, string>();

  constructor(private readonly dependencies: CouncilFollowerDependencies) {}

  view(runId: string): CouncilView {
    const run = this.runs.get(runId) ?? null;
    return {
      run,
      unreadable: this.unreadable.get(runId) ?? null,
      busy: this.busy.get(runId) ?? (run?.asked === 'stop' ? 'cancel' : null),
      error: this.errors.get(runId) ?? null,
    };
  }

  /** Follows the councils on screen that may still move, and lets go of every other one. */
  show(references: readonly CouncilMessageReference[]): void {
    const shown = new Set(references.map(({ runId }) => runId));
    for (const [runId, controller] of this.reading) {
      if (shown.has(runId)) continue;
      controller.abort();
      this.reading.delete(runId);
    }
    for (const { runId, status } of references) {
      if (this.unreadable.has(runId)) continue;
      const run = this.runs.get(runId);
      const wanted = run
        ? isCouncilMoving(run) || (run.outcome === null && status !== 'paused')
        : status !== 'completed';
      if (wanted) this.read(runId);
    }
  }

  /** Reads a council whose report is asked for, or tries again after its reading failed. */
  open(runId: string): void {
    const failed = this.unreadable.delete(runId);
    if (failed || !this.runs.has(runId)) this.read(runId);
  }

  receive(run: CouncilRun): void {
    this.store(run);
    if (isCouncilMoving(run)) this.read(run.id);
  }

  async act(runId: string, action: CouncilAction): Promise<void> {
    if (this.busy.has(runId)) return;
    this.busy.set(runId, action.action);
    this.errors.delete(runId);
    this.dependencies.changed(runId);
    try {
      const run = await this.dependencies.api.act(runId, action);
      this.busy.delete(runId);
      this.receive(run);
    } catch (error) {
      this.busy.delete(runId);
      this.errors.set(runId, councilErrorText(error, t('spCouncilActionFailed')));
      this.dependencies.changed(runId);
    }
  }

  reset(): void {
    for (const controller of this.reading.values()) controller.abort();
    for (const known of [this.runs, this.reading, this.unreadable, this.busy, this.errors])
      known.clear();
  }

  private store(run: CouncilRun): void {
    const known = this.runs.get(run.id);
    if (known && known.revision > run.revision) return;
    this.runs.set(run.id, run);
    this.unreadable.delete(run.id);
    this.dependencies.changed(run.id);
  }

  private read(runId: string): void {
    if (this.reading.has(runId)) return;
    const controller = new AbortController();
    this.reading.set(runId, controller);
    const { api, wait } = this.dependencies;
    const poll: CouncilApi['poll'] = async (id, since, signal) => {
      try {
        return await api.poll(id, since, signal);
      } catch (error) {
        // Asking again cannot help here, so the reading ends with this answer.
        if (error instanceof ChromeCouncilError && GONE_STATUSES.has(error.status)) {
          this.fail(runId, controller, 'gone');
          controller.abort();
        }
        throw error;
      }
    };
    void followCouncil({ poll }, runId, {
      signal: controller.signal,
      onChange: (run) => {
        if (this.reading.get(runId) === controller) this.store(run);
      },
      ...(wait ? { wait } : {}),
    })
      .catch(() => this.fail(runId, controller, 'unreachable'))
      .finally(() => {
        if (this.reading.get(runId) === controller) this.reading.delete(runId);
      });
  }

  private fail(runId: string, controller: AbortController, reason: 'unreachable' | 'gone'): void {
    if (this.reading.get(runId) !== controller) return;
    this.unreadable.set(runId, reason);
    this.dependencies.changed(runId);
  }
}
