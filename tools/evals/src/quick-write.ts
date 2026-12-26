/**
 * Renders the turn POST /api/quick-write sends, so a run measures the product's
 * two Quick Write prompts rather than a bare model.
 *
 * The prompts, the message and the reply parser are loaded by relative path from
 * the modules the route uses. An answer counts only when that parser accepts it,
 * so a run says how often a person would have got text at all.
 *
 * @module evals/quick-write
 * @packageDocumentation
 */

import { fileURLToPath, pathToFileURL } from 'node:url';

import type { EvalCase, EvalDataset } from './types';

const PROMPTS_MODULE = fileURLToPath(
  new URL('../../../apps/web/lib/prompts/quick-write-prompt.ts', import.meta.url),
);
const TURN_MODULE = fileURLToPath(
  new URL('../../../apps/web/lib/services/quick-write-turn.ts', import.meta.url),
);

type QuickWriteTask = 'clean' | 'write';

interface QuickWriteRequestShape {
  readonly task: QuickWriteTask;
  readonly text: string;
  readonly selection: string;
  readonly previous: string;
  readonly windowText: string;
  readonly mayAskForWindow: boolean;
  readonly appKind: string;
  readonly words: readonly string[];
  readonly language: string;
  readonly model: string;
}

interface TurnModule {
  readonly quickWriteUserMessage: (request: QuickWriteRequestShape) => string;
  readonly parseQuickWriteReply: (content: string, request: QuickWriteRequestShape) => unknown;
}

/** The versions the manifest pins; the prompt-coverage and release tests hold the manifest itself. */
const PROMPT_EXPORTS: Readonly<Record<string, { task: QuickWriteTask; text: string }>> = {
  'quick_write.clean': { task: 'clean', text: 'QUICK_WRITE_CLEAN_V1' },
  'quick_write.write': { task: 'write', text: 'QUICK_WRITE_WRITE_V1' },
};

export const QUICK_WRITE_PROMPT_VERSION = 1;

export function quickWriteRequest(
  task: QuickWriteTask,
  evalCase: EvalCase,
): QuickWriteRequestShape {
  const fields = evalCase.quickWrite ?? {};
  return {
    task,
    text: evalCase.prompt,
    selection: fields.selection ?? '',
    previous: fields.previous ?? '',
    windowText: fields.windowText ?? '',
    mayAskForWindow: fields.mayAskForWindow ?? false,
    appKind: fields.appKind ?? 'other',
    words: fields.words ?? [],
    language: fields.language ?? '',
    model: '',
  };
}

export interface QuickWriteRenderer {
  readonly stamps: readonly string[];
  readonly render: (datasets: readonly EvalDataset[]) => readonly EvalDataset[];
  /** Whether the route would have returned this reply to the person. */
  readonly usable: (dataset: EvalDataset, caseId: string, reply: string) => boolean;
}

export async function loadQuickWriteRenderer(): Promise<QuickWriteRenderer> {
  const prompts = (await import(pathToFileURL(PROMPTS_MODULE).href)) as Record<string, string>;
  const turn = (await import(pathToFileURL(TURN_MODULE).href)) as TurnModule;
  const promptOf = (dataset: EvalDataset) => {
    const entry = PROMPT_EXPORTS[dataset.promptId ?? ''];
    const system = entry === undefined ? undefined : prompts[entry.text];
    if (entry === undefined || system === undefined) {
      throw new Error(`${dataset.suite} does not measure a Quick Write prompt`);
    }
    return { task: entry.task, system };
  };
  const inputs = new Map<string, EvalCase>();
  return {
    stamps: Object.keys(PROMPT_EXPORTS).map((id) => `${id}@${QUICK_WRITE_PROMPT_VERSION}`),
    render: (datasets) =>
      datasets.map((dataset) => {
        const { task, system } = promptOf(dataset);
        const { requiresQuickWritePrompt: _rendered, ...rest } = dataset;
        return {
          ...rest,
          cases: dataset.cases.map((evalCase) => {
            inputs.set(evalCase.id, evalCase);
            return {
              ...evalCase,
              system,
              prompt: turn.quickWriteUserMessage(quickWriteRequest(task, evalCase)),
            };
          }),
        };
      }),
    usable: (dataset, caseId, reply) => {
      const original = inputs.get(caseId);
      if (original === undefined) throw new Error(`${caseId} was not rendered`);
      const { task } = promptOf(dataset);
      return turn.parseQuickWriteReply(reply, quickWriteRequest(task, original)) !== null;
    },
  };
}
