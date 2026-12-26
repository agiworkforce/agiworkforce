import {
  readChallenge,
  readDecision,
  readPlan,
  readReplan,
  readReview,
  readVerification,
  readWorkReport,
  splitReport,
} from './parse';
import type { CouncilTaskState } from './state';

/**
 * What is kept of a model's reply: the text others read, and the facts the
 * council acts on. The block of facts never stays in the text, so nothing in it
 * can reach a reader it was not meant for.
 */
export function readReply(
  task: Pick<CouncilTaskState, 'kind' | 'structured'>,
  text: string,
): { output: string; structured: unknown } {
  switch (task.kind) {
    case 'plan':
    case 'finalize_plan':
      return { output: text.trim(), structured: readPlan(text) };
    case 'challenge':
      return { output: text.trim(), structured: readChallenge(text) };
    case 'review':
      return { output: text.trim(), structured: readReview(text) };
    case 'replan':
      return { output: text.trim(), structured: { reply: readReplan(text) } };
    case 'verify':
      return { output: text.trim(), structured: readVerification(text) };
    case 'decide':
    case 'correct': {
      const { body, report } = splitReport(text);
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
