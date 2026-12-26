import {
  readChallenge,
  readDecision,
  readPlan,
  readReplan,
  readReview,
  readVerification,
  readWorkReport,
  splitReport,
  storable,
  type WorkReport,
} from './parse';
import type { CouncilTaskState } from './state';

/**
 * What is kept of a model's reply: the text others read, and the facts the
 * council acts on. The block of facts never stays in the text, so nothing in it
 * can reach a reader it was not meant for.
 */
export function readReply(
  task: Pick<CouncilTaskState, 'kind' | 'structured'>,
  written: string,
): { output: string; structured: unknown } {
  const text = storable(written);
  switch (task.kind) {
    case 'plan':
    case 'finalize_plan':
      return { output: text.trim(), structured: readPlan(text) };
    case 'challenge':
      return { output: text.trim(), structured: readChallenge(text) };
    case 'review':
      return { output: text.trim(), structured: readReview(text) };
    case 'replan':
      return { output: text.trim(), structured: { ...replanScope(task), reply: readReplan(text) } };
    case 'verify':
      return { output: text.trim(), structured: readVerification(text) };
    case 'decide':
    case 'correct': {
      const { body, report } = splitReport(text, true);
      return { output: body, structured: readDecision(report) };
    }
    case 'work':
    case 'lead': {
      const { body, report } = splitReport(text);
      const asked = task.structured as { web?: boolean; code?: boolean } | null;
      return {
        output: body,
        structured: {
          web: asked?.web === true,
          code: asked?.code === true,
          report: readWorkReport(report),
        },
      };
    }
    default:
      return { output: splitReport(text).body, structured: null };
  }
}

/** What a replan was made for: the messages and blocked tasks put to the architect in it. */
export interface ReplanScope {
  messages: string[];
  tasks: string[];
}

export function replanScope(task: Pick<CouncilTaskState, 'structured'>): ReplanScope {
  const stored = task.structured as Partial<ReplanScope> | null;
  return { messages: stored?.messages ?? [], tasks: stored?.tasks ?? [] };
}

/** What a specialist says is missing from a result it did deliver. */
export function missingPart(task: Pick<CouncilTaskState, 'output' | 'structured'>): string | null {
  const report = (task.structured as { report?: WorkReport } | null)?.report;
  return task.output === '' ? null : (report?.blocked ?? null);
}

/**
 * Whether a reply can be used at all. A critic or a fact checker whose findings
 * cannot be read has found nothing the council can act on, so the call counts as
 * one that failed and never as an examination that was made. A decision that is
 * only its block of facts gives the person nothing to read. Work without a result
 * has to say what stopped it, or what its lead wants done first.
 */
export function isUsable(task: Pick<CouncilTaskState, 'kind' | 'structured'>, text: string) {
  const { output, structured } = readReply(task, text);
  switch (task.kind) {
    case 'plan':
    case 'finalize_plan':
    case 'challenge':
    case 'review':
    case 'verify':
      return structured !== null;
    case 'replan':
      return (structured as { reply: unknown }).reply !== null;
    case 'decide':
    case 'correct':
      return output !== '';
    case 'work':
    case 'lead': {
      const { report } = structured as { report: WorkReport };
      const asksForWork = report.send_back.length > 0 || report.delegate.length > 0;
      return output !== '' || Boolean(report.blocked) || (task.kind === 'lead' && asksForWork);
    }
    default:
      return true;
  }
}
