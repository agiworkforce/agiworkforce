import { readFile } from 'node:fs/promises';

import { readInvestigation } from './answers.ts';
import { pathInside, recordChange } from './change.ts';
import { askModel } from './context.ts';
import type { TaskContext } from './context.ts';
import type { InvestigationResult } from './contract.ts';
import { messageOf, TaskFailed } from './errors.ts';
import { INVESTIGATION_SCHEMA, investigatePrompt } from './prompts.ts';

const PLACE = /^`?([^\s:`]+)(?::(\d+))?/;

/** A cause counts only when it was read in files that exist and are as long as it says. */
async function placesThatExist(context: TaskContext, evidence: readonly string[]): Promise<number> {
  let found = 0;
  for (const entry of evidence) {
    const [, named = '', line] = PLACE.exec(entry) ?? [];
    const path = pathInside(context.workspace, named);
    const text = path === null ? null : await readFile(path, 'utf8').catch(() => null);
    if (text !== null && Number(line ?? 1) <= text.split('\n').length) found += 1;
  }
  return found;
}

export async function investigate(context: TaskContext): Promise<InvestigationResult> {
  const { task, report } = context;
  const answered = await askModel(context, {
    mode: 'read',
    prompt: investigatePrompt(task),
    schema: INVESTIGATION_SCHEMA,
  });
  const cost = {
    command: answered.result.command,
    exitCode: answered.result.run.exitCode,
    durationMs: answered.result.run.durationMs,
    costMicrousd: answered.costMicrousd,
  };
  try {
    if (answered.output === null) throw new TaskFailed(answered.result.failure ?? 'No answer');
    const result = readInvestigation(answered.output);
    const places = await placesThatExist(context, result.evidence);
    if (places === 0) {
      throw new TaskFailed('The investigation named no place in the repository that exists');
    }
    // It had no tool that writes. This is what would notice if that ever stopped being true.
    const change = await recordChange(context.workspace, context.signal);
    if (change.files.length > 0) {
      throw new TaskFailed('The investigation changed files, which it may not');
    }
    await report('investigate', 'passed', {
      summary: `${result.outcome.replaceAll('_', ' ')}, read in ${places} places`,
      ...cost,
    });
    return result;
  } catch (error) {
    if (error instanceof TaskFailed) {
      const output = answered.result.run.tail;
      await report('investigate', 'failed', { summary: messageOf(error), output, ...cost });
    }
    throw error;
  }
}
