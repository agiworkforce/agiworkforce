import type { RunResult } from '../process.ts';

export type EngineMode = 'read' | 'edit';

export interface EngineRequest {
  /** `read` can look at files. `edit` can also change them. Neither has a shell or a network. */
  readonly mode: EngineMode;
  readonly cwd: string;
  /** Where the engine may keep the rules file. Outside the copy it works on. */
  readonly scratch: string;
  readonly rules: string;
  readonly prompt: string;
  /** JSON Schema of the answer. */
  readonly schema: Readonly<Record<string, unknown>>;
  readonly modelTier: string;
  readonly budgetMicrousd: number;
  readonly maxTurns: number;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
}

export interface EngineResult {
  /** The answer, or why there is none. */
  readonly output: unknown;
  readonly failure: string | null;
  /** Null when the engine ended without saying what it spent. */
  readonly costMicrousd: number | null;
  readonly turns: number | null;
  readonly command: string;
  readonly run: Pick<RunResult, 'exitCode' | 'durationMs' | 'tail'>;
}

export interface EngineStatus {
  readonly ok: boolean;
  readonly detail: string;
}

/** A program that reads a repository, thinks, and edits files. Everything else is the runner's. */
export interface Engine {
  readonly name: string;
  status(): Promise<EngineStatus>;
  ask(request: EngineRequest): Promise<EngineResult>;
}

export function microusdFromUsd(usd: unknown): number | null {
  return typeof usd === 'number' && Number.isFinite(usd) && usd >= 0
    ? Math.ceil(usd * 1_000_000)
    : null;
}

export function usdFromMicrousd(microusd: number): string {
  return (microusd / 1_000_000).toFixed(6);
}

/** The first complete JSON object in a text, for engines that cannot be held to a schema. */
export function jsonIn(text: string): unknown {
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    for (let end = text.lastIndexOf('}'); end > start; end = text.lastIndexOf('}', end - 1)) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // Not the end of this object.
      }
    }
  }
  return null;
}
