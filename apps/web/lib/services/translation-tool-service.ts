import 'server-only';

import { z } from 'zod';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { INTERACTIVE_CARD_SCHEMA_VERSION, type InteractiveCard } from '@agiworkforce/types';

export const TRANSLATION_TOOL_NAME = 'show_translation';

export function isTranslationTool(name: string): boolean {
  return name === TRANSLATION_TOOL_NAME;
}

const TRANSLATION_INTENT_RE =
  /\b(?:translate|translation|how\s+(?:do|would|can)\s+(?:you|i|we)\s+say|how\s+to\s+say|say\s+[^.?!]{1,80}\s+in\s+[A-Z][a-z]+)\b/i;

export function hasTranslationIntent(userMessage: string): boolean {
  return TRANSLATION_INTENT_RE.test(userMessage);
}

export function createTranslationToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: TRANSLATION_TOOL_NAME,
      description:
        'Show a translation you wrote as a card: the original, the translation with a copy ' +
        'button, and a romanization for non-Latin scripts. Call it when the user asks to ' +
        'translate, or how to say, a short passage (a sentence, message or a few lines). Not for ' +
        'single-word dictionary lookups, long documents or grammar explanations.',
      parameters: {
        type: 'object',
        properties: {
          source_language: { type: 'string', description: 'Display name, such as English.' },
          target_language: {
            type: 'string',
            description: 'Display name with the variety when it matters, such as Spanish (Mexico).',
          },
          source_text: { type: 'string', maxLength: 1500 },
          translation: { type: 'string', maxLength: 1500, description: 'Plain text only.' },
          pronunciation: {
            type: 'string',
            maxLength: 1500,
            description:
              'Romanization for non-Latin scripts (romaji, pinyin, and so on); omit for Latin scripts.',
          },
          register: {
            type: 'string',
            maxLength: 40,
            description: 'Optional short label such as Formal or Casual.',
          },
        },
        required: ['source_language', 'target_language', 'source_text', 'translation'],
        additionalProperties: false,
      },
    },
  };
}

const Text = (max: number) => z.string().trim().min(1).max(max);
const InputSchema = z
  .object({
    source_language: Text(60),
    target_language: Text(60),
    source_text: Text(1500),
    translation: Text(1500),
    pronunciation: Text(1500).optional(),
    register: Text(40).optional(),
  })
  .strict();

function quote(text: string): string {
  return text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

export type TranslationToolOutcome =
  { ok: true; content: string; card: InteractiveCard } | { ok: false; content: string };

export function executeTranslationTool(
  args: unknown,
  context: { toolCallId: string; now?: () => Date },
): TranslationToolOutcome {
  const input = InputSchema.safeParse(args);
  if (!input.success) {
    return {
      ok: false,
      content:
        'show_translation needs the two language names, the source text and the translation.',
    };
  }
  const t = input.data;
  const blocks: unknown[] = [
    { type: 'text', id: 'source', markdown: `**${t.source_language}**\n\n${quote(t.source_text)}` },
    {
      type: 'copy',
      id: 'translation',
      title: t.target_language,
      ...(t.register ? { badge: t.register } : {}),
      text: t.translation,
      buttonLabel: 'Copy',
    },
    ...(t.pronunciation
      ? [{ type: 'text', id: 'pronunciation', markdown: `*Pronunciation:* ${t.pronunciation}` }]
      : []),
  ];
  const title = `${t.source_language} to ${t.target_language}`;
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: 'answer-ui.v1',
      createdAt: (context.now ?? (() => new Date()))().toISOString(),
      fallback: { headline: title, text: `${t.target_language}: ${t.translation}` },
      producedBy: { toolCallId: context.toolCallId, toolName: TRANSLATION_TOOL_NAME },
      body: { title, blocks },
    },
  });
  if (!card?.recognized || card.kind !== 'answer-ui.v1') {
    return {
      ok: false,
      content: 'The translation card could not be shown; give the translation in text.',
    };
  }
  return {
    ok: true,
    content:
      'The user sees the translation in a card with a copy button. Do not repeat it. Add at most ' +
      'one or two sentences of nuance: the register you chose, a regional note, or what to change ' +
      'for a different tone.',
    card,
  };
}
