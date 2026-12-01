/**
 * Whether a message asks for a multi-step task rather than an answer.
 *
 * A Work turn holds a far larger budget than a chat turn, so this detector is
 * deliberately narrow: a miss costs nothing (the chat turn still has tools),
 * a false positive costs the person usage they did not ask to spend.
 */
export type WorkTaskReason = 'explicit_request' | 'multi_step_deliverable';

const RE_EXPLICIT_TASK_REQUEST =
  /\b(?:run|do|handle|treat|take|start)\s+(?:this|it|that)\s+as\s+an?\s+(?:background\s+)?task\b|\bas\s+a\s+background\s+task\b|\bwork\s+on\s+(?:this|it)\s+in\s+the\s+background\b/i;

const RE_NEGATED_LEAD = /\b(?:do\s+not|don['’]t|never|no\s+need\s+to|without)\s+$/i;

const RE_QUESTION_LEAD =
  /^\s*(?:what|why|how|when|where|who|whom|whose|which|is|are|was|were|does|do|did|should|explain|tell\s+me\s+about)\b/i;

const RE_CLAUSE_PUNCTUATION = /\r?\n|[.;:!?]\s|,\s*(?:and\s+)?(?:then\s+)?/iy;
const RE_CLAUSE_CONJUNCTION = /(?:and\s+then\s+|then\s+|and\s+(?=[a-z]+\b))/iy;
const RE_PUNCTUATION_CHARACTER = /[\r\n.;:!?,]/;
const RE_SPACE = /\s/;

const RE_CLAUSE_LEAD =
  /^\s*(?:(?:\d{1,2}[.)]|[-*•])\s*)?(?:(?:first|firstly|second|secondly|third|next|then|after\s+that|afterwards|finally|lastly|also|and|please|can\s+you|could\s+you|would\s+you)\b[,\s]*)*/i;

const TASK_ACTION_VERBS = new Set([
  'research',
  'investigate',
  'find',
  'gather',
  'collect',
  'compare',
  'analyze',
  'analyse',
  'evaluate',
  'review',
  'audit',
  'build',
  'create',
  'draft',
  'write',
  'compile',
  'prepare',
  'summarize',
  'summarise',
  'design',
  'plan',
  'test',
  'outline',
  'update',
]);

const RE_DELIVERABLE =
  /\b(?:report|spreadsheet|workbook|document|deck|presentation|slides|csv|xlsx|docx|pptx|pdf|dashboard|website|web\s+page|landing\s+page|brief|memo)s?\b/i;

const MIN_TASK_WORDS = 12;
const MIN_TASK_ACTIONS = 3;

function hasExplicitTaskRequest(message: string): boolean {
  const match = RE_EXPLICIT_TASK_REQUEST.exec(message);
  if (!match) return false;
  return !RE_NEGATED_LEAD.test(message.slice(0, match.index));
}

function clauseActionVerb(clause: string): string | null {
  const rest = clause.replace(RE_CLAUSE_LEAD, '');
  const word = /^([a-z]+)\b/i.exec(rest)?.[1]?.toLowerCase();
  return word && TASK_ACTION_VERBS.has(word) ? word : null;
}

/**
 * Splits a message into clauses at a line break, sentence or comma, or at "and then",
 * "then" or "and" between words. A run of spaces that is not followed by one of those
 * words is passed once, not once from each of its characters.
 */
function splitClauses(message: string): string[] {
  const clauses: string[] = [];
  let start = 0;
  let at = 0;
  let conjunctionsRuledOutBefore = 0;
  while (at < message.length) {
    let end = -1;
    if (RE_PUNCTUATION_CHARACTER.test(message[at]!)) {
      RE_CLAUSE_PUNCTUATION.lastIndex = at;
      const punctuation = RE_CLAUSE_PUNCTUATION.exec(message);
      if (punctuation) end = at + punctuation[0].length;
    }
    if (end === -1 && at >= conjunctionsRuledOutBefore && RE_SPACE.test(message[at]!)) {
      let wordStart = at + 1;
      while (wordStart < message.length && RE_SPACE.test(message[wordStart]!)) wordStart += 1;
      RE_CLAUSE_CONJUNCTION.lastIndex = wordStart;
      const conjunction = RE_CLAUSE_CONJUNCTION.exec(message);
      if (conjunction) end = wordStart + conjunction[0].length;
      else conjunctionsRuledOutBefore = wordStart;
    }
    if (end === -1) {
      at += 1;
    } else {
      clauses.push(message.slice(start, at));
      start = end;
      at = end;
    }
  }
  clauses.push(message.slice(start));
  return clauses;
}

function isMultiStepDeliverable(message: string): boolean {
  if (RE_QUESTION_LEAD.test(message)) return false;
  if (message.includes('```')) return false;
  if (!RE_DELIVERABLE.test(message)) return false;
  if (message.trim().split(/\s+/).length < MIN_TASK_WORDS) return false;
  const actions = new Set<string>();
  for (const clause of splitClauses(message)) {
    const verb = clauseActionVerb(clause);
    if (verb) actions.add(verb);
  }
  return actions.size >= MIN_TASK_ACTIONS;
}

export function detectWorkTask(message: string): WorkTaskReason | null {
  const text = message.trim();
  if (text.length === 0) return null;
  if (hasExplicitTaskRequest(text)) return 'explicit_request';
  if (isMultiStepDeliverable(text)) return 'multi_step_deliverable';
  return null;
}
