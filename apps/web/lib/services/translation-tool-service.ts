import 'server-only';

import { z } from 'zod';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import {
  INTERACTIVE_CARD_SCHEMA_VERSION,
  TRANSLATION_CARD_KIND,
  TRANSLATION_CARD_LIMITS,
  TRANSLATION_TOOL_NAME,
  translationCardFallbackText,
  type InteractiveCard,
  type TranslationCardBody,
} from '@agiworkforce/types';

export { TRANSLATION_CARD_KIND, TRANSLATION_TOOL_NAME };

export function isTranslationTool(name: string): boolean {
  return name === TRANSLATION_TOOL_NAME;
}

const TRANSLATION_INTENT_RE =
  /\b(?:translate|translation|how\s+(?:do|would|can)\s+(?:you|i|we)\s+say|how\s+to\s+say|say\s+[^.?!]{1,80}\s+in\s+[A-Z][a-z]+)\b/i;

export function hasTranslationIntent(userMessage: string): boolean {
  return TRANSLATION_INTENT_RE.test(userMessage);
}

const LIMITS = TRANSLATION_CARD_LIMITS;

export function createTranslationToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: TRANSLATION_TOOL_NAME,
      description:
        'Show translations you wrote as one compact card: one row per target language with a ' +
        'copy button, and a romanization for non-Latin scripts. Call it once per request: when ' +
        'the user asks for several languages, put every language in this one call, in the order ' +
        'asked. Call it when the user asks to translate, or how to say, a short passage (a ' +
        'sentence, message or a few lines). The card holds about 5,000 characters of ' +
        'translations and romanizations in all; past that, answer in text. Not for single-word ' +
        'dictionary lookups, long documents or grammar explanations.',
      parameters: {
        type: 'object',
        properties: {
          source_language: {
            type: 'string',
            maxLength: LIMITS.languageLength,
            description: 'Display name, such as English.',
          },
          translations: {
            type: 'array',
            minItems: 1,
            maxItems: LIMITS.maxTranslations,
            description: 'One entry per target language, in the order the user asked for them.',
            items: {
              type: 'object',
              properties: {
                target_language: {
                  type: 'string',
                  maxLength: LIMITS.languageLength,
                  description:
                    'Display name with the variety when it matters, such as Spanish (Mexico).',
                },
                translation: {
                  type: 'string',
                  maxLength: LIMITS.textLength,
                  description: 'Plain text only.',
                },
                pronunciation: {
                  type: 'string',
                  maxLength: LIMITS.textLength,
                  description:
                    'Romanization for non-Latin scripts (romaji, pinyin, and so on); omit for Latin scripts.',
                },
                register: {
                  type: 'string',
                  maxLength: LIMITS.registerLength,
                  description: 'Optional short label such as Formal or Casual.',
                },
              },
              required: ['target_language', 'translation'],
              additionalProperties: false,
            },
          },
        },
        required: ['source_language', 'translations'],
        additionalProperties: false,
      },
    },
  };
}

const Text = (max: number) => z.string().trim().min(1).max(max);

const TranslationInputSchema = z
  .object({
    target_language: Text(LIMITS.languageLength),
    translation: Text(LIMITS.textLength),
    pronunciation: Text(LIMITS.textLength).optional(),
    register: Text(LIMITS.registerLength).optional(),
  })
  .strict();

const InputSchema = z
  .object({
    source_language: Text(LIMITS.languageLength),
    translations: z.array(TranslationInputSchema).min(1).max(LIMITS.maxTranslations),
  })
  .strict();

const SingleTargetInputSchema = TranslationInputSchema.extend({
  source_language: Text(LIMITS.languageLength),
  source_text: Text(LIMITS.textLength),
}).strict();

type TranslationInput = z.infer<typeof InputSchema>;

function readInput(args: unknown): TranslationInput | null {
  const list = InputSchema.safeParse(args);
  if (list.success) return list.data;
  const single = SingleTargetInputSchema.safeParse(args);
  if (!single.success) return null;
  const { source_language, target_language, translation, pronunciation, register } = single.data;
  return {
    source_language,
    translations: [
      {
        target_language,
        translation,
        ...(pronunciation ? { pronunciation } : {}),
        ...(register ? { register } : {}),
      },
    ],
  };
}

function cardBody(input: TranslationInput): TranslationCardBody {
  return {
    sourceLanguage: input.source_language,
    translations: input.translations.map((entry) => ({
      language: entry.target_language,
      text: entry.translation,
      ...(entry.pronunciation ? { pronunciation: entry.pronunciation } : {}),
      ...(entry.register ? { register: entry.register } : {}),
    })),
  };
}

function headline(body: TranslationCardBody): string {
  const targets = body.translations.map((row) => row.language);
  const list =
    targets.length === 1
      ? targets[0]
      : `${targets.slice(0, -1).join(', ')} and ${targets[targets.length - 1]}`;
  return `${body.sourceLanguage} to ${list}`;
}

export type TranslationToolOutcome =
  { ok: true; content: string; card: InteractiveCard } | { ok: false; content: string };

export function executeTranslationTool(
  args: unknown,
  context: { toolCallId: string; now?: () => Date },
): TranslationToolOutcome {
  const input = readInput(args);
  if (!input) {
    return {
      ok: false,
      content:
        'show_translation needs the source language and a list of translations, each with a ' +
        'target language and the translated text.',
    };
  }
  const body = cardBody(input);
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: TRANSLATION_CARD_KIND,
      createdAt: (context.now ?? (() => new Date()))().toISOString(),
      fallback: { headline: headline(body), text: translationCardFallbackText(body) },
      producedBy: { toolCallId: context.toolCallId, toolName: TRANSLATION_TOOL_NAME },
      body,
    },
  });
  if (!card?.recognized || card.kind !== TRANSLATION_CARD_KIND) {
    return {
      ok: false,
      content: 'The translations are too long for a card; give them in text.',
    };
  }
  return {
    ok: true,
    content:
      'The user sees every translation in a card with copy buttons. Do not repeat them. Add at ' +
      'most one or two sentences of nuance: the register you chose, a regional note, or what to ' +
      'change for a different tone.',
    card,
  };
}
