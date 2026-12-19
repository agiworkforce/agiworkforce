import { z } from 'zod';

/**
 * The prompt asks for at most 180 words; the schema allows some slack so a
 * slightly long, otherwise sound reply is not discarded for its length.
 */
export const MAX_TURN_ANSWER_WORDS = 260;

const MAX_CHARS_PER_WORD = 8;

export const MAX_TURN_ANSWER_CHARS = MAX_TURN_ANSWER_WORDS * MAX_CHARS_PER_WORD;

export const MAX_VERIFIED_FACTS = 6;

const CODE_FENCE = /```|~~~/;

const verifiedFactSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    value: z.string().trim().min(1).max(200),
    runId: z.string().max(200),
  })
  .strip();

export const modelTurnSchema = z
  .object({
    kind: z.enum(['answer', 'ask', 'abstain']),
    answer: z
      .string()
      .max(MAX_TURN_ANSWER_CHARS)
      .refine((value) => !CODE_FENCE.test(value)),
    citedChunkIds: z.array(z.string().max(200)).max(12).default([]),
    citedRunIds: z.array(z.string().max(200)).max(12).default([]),
    verifiedFacts: z.array(verifiedFactSchema).max(12).default([]),
    recommendHuman: z.boolean().default(false),
    customerAskedForPerson: z.boolean().default(false),
    knowledgeConflict: z.boolean().default(false),
    abstainReason: z.string().max(200).default(''),
  })
  .strip();

export type ModelTurn = z.infer<typeof modelTurnSchema>;

/** The first balanced JSON object in a model reply, ignoring braces inside strings. */
export function extractJsonObject(raw: string): string | null {
  const text = raw.trim();
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export function parseModelTurn(raw: string): ModelTurn | null {
  const json = extractJsonObject(raw);
  if (!json) return null;
  let candidate: unknown;
  try {
    candidate = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = modelTurnSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/** Why a reply failed the schema, as field paths and issue codes only (never the text). */
export function describeTurnParseFailure(raw: string): string[] {
  const json = extractJsonObject(raw);
  if (!json) return ['no_json_object'];
  let candidate: unknown;
  try {
    candidate = JSON.parse(json);
  } catch {
    return ['invalid_json'];
  }
  const parsed = modelTurnSchema.safeParse(candidate);
  return parsed.success
    ? []
    : parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join('.')}:${issue.code}`);
}
