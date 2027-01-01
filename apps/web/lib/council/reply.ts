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
  visibleDraft,
  type WorkReport,
} from './parse';
import { isTaskFinished, type CouncilTaskState, type CouncilWithheldTool } from './state';

/**
 * What is kept of a model's reply: the text others read, and the facts the
 * council acts on. The block of facts never stays in the text, so nothing in it
 * can reach a reader it was not meant for. An agent with tools also writes before
 * it uses them, such as "Let me look that up": only what it wrote after the last
 * one shows whether it delivered anything.
 */
export function readReply(
  task: Pick<CouncilTaskState, 'kind' | 'structured'>,
  written: string,
  afterTools: string = written,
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
      const delivered = splitReport(storable(afterTools)).body !== '';
      const asked = task.structured as { web?: boolean; code?: boolean } | null;
      return {
        output: delivered ? body : '',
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

/** Why a specialist delivered nothing, or null when it did. */
export function whatStopped(output: string, report: WorkReport): string | null {
  return report.blocked ?? (output === '' ? report.missing : null) ?? null;
}

/** What a specialist says is missing from a result it did deliver. */
export function missingPart(task: Pick<CouncilTaskState, 'structured'>): string | null {
  return (task.structured as { report?: WorkReport } | null)?.report?.missing ?? null;
}

const WITHHELD: Readonly<Record<CouncilWithheldTool, string>> = {
  search: 'search the web',
  pages: 'open pages',
  code: 'run code',
};

export function namesOfWithheld(tools: readonly CouncilWithheldTool[]): string {
  return tools.map((tool) => WITHHELD[tool]).join(' or ');
}

/** The tools a call was meant to have and did not get, in words, or null. */
export function withheldFrom(task: Pick<CouncilTaskState, 'structured'>): string | null {
  const tools = (task.structured as { withheld?: CouncilWithheldTool[] } | null)?.withheld ?? [];
  return tools.length > 0 ? namesOfWithheld(tools) : null;
}

/**
 * Whether a reply can be used at all. A critic or a fact checker whose findings
 * cannot be read has found nothing the council can act on, so the call counts as
 * one that failed and never as an examination that was made. A decision that is
 * only its block of facts gives the person nothing to read. Work without a result
 * has to say what stopped it, or what its lead wants done first.
 */
export function isUsable(
  task: Pick<CouncilTaskState, 'kind' | 'structured'>,
  text: string,
  afterTools: string = text,
): boolean {
  const { output, structured } = readReply(task, text, afterTools);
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
      return (
        output !== '' ||
        whatStopped(output, report) !== null ||
        (task.kind === 'lead' && asksForWork)
      );
    }
    default:
      return true;
  }
}

const JSON_REPLIES: ReadonlySet<CouncilTaskState['kind']> = new Set([
  'plan',
  'finalize_plan',
  'challenge',
  'review',
  'replan',
  'verify',
]);

/** What a person can keep of a reply that was stopped. A JSON reply says nothing before it is whole. */
export function readableDraft(kind: CouncilTaskState['kind'], draft: string): string {
  return JSON_REPLIES.has(kind) || draft.trim() === '' ? '' : draft;
}

/** A reply that is one JSON object, in words. Its facts are shown in their own places as well. */
export function readableOutput(
  task: Pick<CouncilTaskState, 'kind' | 'status' | 'output' | 'structured'>,
): string {
  if (!JSON_REPLIES.has(task.kind)) {
    return isTaskFinished(task) ? task.output : visibleDraft(task.output);
  }
  const facts = task.structured as Record<string, unknown> | null;
  if (!facts) return task.structured === null && task.output.startsWith('{') ? '' : task.output;
  const source = (task.kind === 'replan' ? facts['reply'] : facts) as Record<
    string,
    unknown
  > | null;
  if (!source) return '';
  const lines: string[] = [];
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
  const list = (value: unknown): Array<Record<string, unknown>> =>
    Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
  const push = (value: string | null) => {
    if (value) lines.push(value);
  };
  switch (task.kind) {
    case 'plan':
    case 'finalize_plan':
      push(text(source['objective']));
      push(text(source['approach']));
      for (const entry of list(source['workstreams'])) push(`- ${String(entry['title'])}`);
      break;
    case 'challenge':
      push(text(source['verdict']));
      for (const entry of list(source['objections'])) {
        const instead = text(entry['instead']);
        push(
          `- ${String(entry['severity'])}: ${String(entry['objection'])}${instead ? ` Instead: ${instead}` : ''}`,
        );
      }
      break;
    case 'review':
      push(text(source['verdict']));
      for (const answer of list(source['answers'])) {
        const score = answer['score'];
        push(
          `**Answer ${String(answer['label'])}**${typeof score === 'number' ? `, ${score} of 10` : ''}`,
        );
        for (const entry of list(answer['objections'])) {
          push(`- ${String(entry['severity'])}: ${String(entry['objection'])}`);
        }
      }
      break;
    case 'verify':
      for (const entry of list(source['checks'])) {
        push(`- ${String(entry['claim'])}: ${String(entry['detail'])}`);
      }
      break;
    default:
      push(text(source['note']));
  }
  return lines.join('\n\n').replace(/\n\n- /gu, '\n- ');
}
