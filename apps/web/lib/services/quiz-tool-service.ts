import 'server-only';

import { parseInteractiveCardDelta, QuizCardBodySchema } from '@agiworkforce/cloud-contracts';
import {
  INTERACTIVE_CARD_SCHEMA_VERSION,
  QUIZ_EXPLANATION_MAX_LENGTH,
  QUIZ_HINT_MAX_LENGTH,
  QUIZ_MAX_OPTIONS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_OPTIONS,
  QUIZ_OPTION_MAX_LENGTH,
  QUIZ_PROMPT_MAX_LENGTH,
  QUIZ_TITLE_MAX_LENGTH,
  type InteractiveCard,
  type QuizCardBody,
} from '@agiworkforce/types';

export const QUIZ_TOOL_NAME = 'create_quiz';
export const QUIZ_CARD_KIND = 'quiz.v1';

export function isQuizTool(name: string): boolean {
  return name === QUIZ_TOOL_NAME;
}

const QUIZ_INTENT_RE =
  /\b(?:quiz(?:zes)?|flash\s?cards?|test\s+(?:me|my\s+knowledge|myself)|practice\s+(?:questions?|test|exam)|multiple[- ]choice|mcqs?)\b/i;

export function hasQuizIntent(userMessage: string): boolean {
  return QUIZ_INTENT_RE.test(userMessage);
}

export function createQuizToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: QUIZ_TOOL_NAME,
      description:
        'Show an interactive multiple-choice quiz the user answers one question at a time, ' +
        'with feedback, an explanation and a score; the same questions also work as ' +
        'flashcards. Call it whenever the user asks for a quiz, practice questions, ' +
        'flashcards or to be tested, instead of writing the questions and answers as text. ' +
        'Every question has exactly one correct option and plausible wrong ones. Default to 5 ' +
        'questions unless the user asks for another number.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', maxLength: QUIZ_TITLE_MAX_LENGTH },
          description: {
            type: 'string',
            maxLength: QUIZ_PROMPT_MAX_LENGTH,
            description: 'Optional one-line summary of what the quiz covers.',
          },
          initial_mode: {
            type: 'string',
            enum: ['quiz', 'flashcards'],
            description: 'flashcards when the user asked to study or review, otherwise quiz.',
          },
          questions: {
            type: 'array',
            minItems: 1,
            maxItems: QUIZ_MAX_QUESTIONS,
            items: {
              type: 'object',
              properties: {
                prompt: { type: 'string', maxLength: QUIZ_PROMPT_MAX_LENGTH },
                options: {
                  type: 'array',
                  minItems: QUIZ_MIN_OPTIONS,
                  maxItems: QUIZ_MAX_OPTIONS,
                  items: { type: 'string', maxLength: QUIZ_OPTION_MAX_LENGTH },
                },
                correct_option: {
                  type: 'integer',
                  minimum: 0,
                  maximum: QUIZ_MAX_OPTIONS - 1,
                  description: 'Index of the correct option, counting from 0.',
                },
                explanation: {
                  type: 'string',
                  maxLength: QUIZ_EXPLANATION_MAX_LENGTH,
                  description: 'Why the correct answer is right, shown after the user answers.',
                },
                hint: { type: 'string', maxLength: QUIZ_HINT_MAX_LENGTH },
              },
              required: ['prompt', 'options', 'correct_option', 'explanation'],
              additionalProperties: false,
            },
          },
        },
        required: ['title', 'questions'],
        additionalProperties: false,
      },
    },
  };
}

interface QuizToolArgs {
  title?: unknown;
  description?: unknown;
  initial_mode?: unknown;
  questions?: unknown;
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

/** The model's arguments as a card body, or the reason they cannot be one. */
export function quizBodyFromArgs(args: unknown): { body: QuizCardBody } | { error: string } {
  const input = (args && typeof args === 'object' ? args : {}) as QuizToolArgs;
  const title = text(input.title, QUIZ_TITLE_MAX_LENGTH);
  if (!title) return { error: 'create_quiz needs a title.' };
  if (!Array.isArray(input.questions) || input.questions.length === 0) {
    return { error: 'create_quiz needs at least one question.' };
  }
  const questions = input.questions.slice(0, QUIZ_MAX_QUESTIONS).map((raw, index) => {
    const q = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const options = (Array.isArray(q['options']) ? q['options'] : [])
      .map((option) => text(option, QUIZ_OPTION_MAX_LENGTH))
      .filter((option): option is string => Boolean(option))
      .slice(0, QUIZ_MAX_OPTIONS);
    const correct = typeof q['correct_option'] === 'number' ? q['correct_option'] : -1;
    const hint = text(q['hint'], QUIZ_HINT_MAX_LENGTH);
    return {
      id: `q${index + 1}`,
      prompt: text(q['prompt'], QUIZ_PROMPT_MAX_LENGTH) ?? '',
      options: options.map((option, i) => ({ id: `q${index + 1}o${i + 1}`, text: option })),
      correctOptionId: `q${index + 1}o${correct + 1}`,
      explanation: text(q['explanation'], QUIZ_EXPLANATION_MAX_LENGTH) ?? '',
      ...(hint ? { hint } : {}),
    };
  });
  const description = text(input.description, QUIZ_PROMPT_MAX_LENGTH);
  const candidate = {
    title,
    ...(description ? { description } : {}),
    initialMode: input.initial_mode === 'flashcards' ? ('flashcards' as const) : ('quiz' as const),
    questions,
  };
  const parsed = QuizCardBodySchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join('.') ?? 'quiz';
    return {
      error:
        `The quiz was not valid (${where}: ${issue?.message ?? 'invalid'}). Every question needs ` +
        'a prompt, 2 to 6 options, a correct_option index within them and an explanation. Call ' +
        'create_quiz again with that fixed.',
    };
  }
  return { body: parsed.data };
}

export type QuizToolOutcome =
  | { ok: true; content: string; card: InteractiveCard; body: QuizCardBody }
  | { ok: false; content: string };

export function executeQuizTool(
  args: unknown,
  context: { toolCallId: string; now?: () => Date },
): QuizToolOutcome {
  const result = quizBodyFromArgs(args);
  if ('error' in result) return { ok: false, content: result.error };
  const body = result.body;
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: QUIZ_CARD_KIND,
      createdAt: (context.now ?? (() => new Date()))().toISOString(),
      fallback: {
        headline: body.title,
        text: body.questions
          .map(
            (q, i) => `${i + 1}. ${q.prompt}\n${q.options.map((o) => `   - ${o.text}`).join('\n')}`,
          )
          .join('\n'),
      },
      producedBy: { toolCallId: context.toolCallId, toolName: QUIZ_TOOL_NAME },
      body,
    },
  });
  if (!card?.recognized || card.kind !== QUIZ_CARD_KIND) {
    return {
      ok: false,
      content:
        'The quiz was too long to show. Call create_quiz again with fewer or shorter questions.',
    };
  }
  return {
    ok: true,
    content:
      `The user now sees an interactive quiz, "${body.title}", with ${body.questions.length} ` +
      'questions. Do not repeat the questions or reveal the answers. Reply with one short ' +
      'sentence inviting them to start.',
    card,
    body,
  };
}
