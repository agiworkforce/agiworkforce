import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  createTranslationToolDefinition,
  executeTranslationTool,
  hasTranslationIntent,
} from './translation-tool-service';

const TRAIN_STATION = {
  source_language: 'English',
  translations: [
    {
      target_language: 'Spanish',
      translation: '¿Dónde está la estación de tren más cercana?',
    },
    {
      target_language: 'French',
      translation: 'Où se trouve la gare la plus proche ?',
    },
    {
      target_language: 'Japanese',
      translation: '一番近い駅はどこですか？',
      pronunciation: 'Ichiban chikai eki wa doko desu ka?',
      register: 'Polite',
    },
  ],
};

describe('show_translation', () => {
  it('puts every requested language in one compact card', () => {
    const outcome = executeTranslationTool(TRAIN_STATION, { toolCallId: 'c' });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const { card } = outcome;
    expect(card.recognized && card.kind).toBe('translation.v1');
    if (!card.recognized || card.kind !== 'translation.v1') return;
    expect(card.producedBy).toEqual({ toolCallId: 'c', toolName: 'show_translation' });
    expect(card.body).toEqual({
      sourceLanguage: 'English',
      translations: [
        { language: 'Spanish', text: '¿Dónde está la estación de tren más cercana?' },
        { language: 'French', text: 'Où se trouve la gare la plus proche ?' },
        {
          language: 'Japanese',
          text: '一番近い駅はどこですか？',
          pronunciation: 'Ichiban chikai eki wa doko desu ka?',
          register: 'Polite',
        },
      ],
    });
    expect(card.fallback.headline).toBe('English to Spanish, French and Japanese');
    expect(card.fallback.text).toContain('Spanish: ¿Dónde está');
    expect(card.fallback.text).toContain('French: Où se trouve');
    expect(card.fallback.text).toContain('Japanese: 一番近い駅');
    expect(card.fallback.text).toContain('Ichiban chikai');
    expect(outcome.content).toContain('Do not repeat them');
  });

  it('still accepts the single-target arguments and drops the repeated source', () => {
    const outcome = executeTranslationTool(
      {
        source_language: 'English',
        target_language: 'Japanese',
        source_text: 'Thank you for dinner.',
        translation: '夕食をありがとうございました。',
        pronunciation: 'Yūshoku o arigatō gozaimashita.',
        register: 'Polite',
      },
      { toolCallId: 'c' },
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'translation.v1') return;
    expect(outcome.card.body).toEqual({
      sourceLanguage: 'English',
      translations: [
        {
          language: 'Japanese',
          text: '夕食をありがとうございました。',
          pronunciation: 'Yūshoku o arigatō gozaimashita.',
          register: 'Polite',
        },
      ],
    });
    expect(JSON.stringify(outcome.card)).not.toContain('Thank you for dinner.');
    expect(outcome.card.fallback.headline).toBe('English to Japanese');
  });

  it('needs a language and a translation for every entry', () => {
    expect(
      executeTranslationTool(
        { source_language: 'English', target_language: 'French' },
        { toolCallId: 'c' },
      ).ok,
    ).toBe(false);
    expect(
      executeTranslationTool({ source_language: 'English', translations: [] }, { toolCallId: 'c' })
        .ok,
    ).toBe(false);
    expect(
      executeTranslationTool(
        { source_language: 'English', translations: [{ target_language: 'French' }] },
        { toolCallId: 'c' },
      ).ok,
    ).toBe(false);
  });

  it('fits about 5,000 characters of translations and asks for text past that', () => {
    const long = 'あ'.repeat(1_500);
    const withLanguages = (count: number) =>
      executeTranslationTool(
        {
          source_language: 'English',
          translations: Array.from({ length: count }, (_, index) => ({
            target_language: `Language ${index}`,
            translation: long,
          })),
        },
        { toolCallId: 'c' },
      );
    expect(withLanguages(3).ok).toBe(true);
    const tooLong = {
      ok: false,
      content: 'The translations are too long for a card; give them in text.',
    };
    expect(withLanguages(4)).toEqual(tooLong);
    expect(withLanguages(8)).toEqual(tooLong);
  });

  it('tells the model to send every language in one call', () => {
    const { function: definition } = createTranslationToolDefinition();
    expect(definition.description).toContain('put every language in this one call');
    expect(definition.parameters.required).toEqual(['source_language', 'translations']);
    const items = definition.parameters.properties.translations.items;
    expect(items.required).toEqual(['target_language', 'translation']);
    expect(items.additionalProperties).toBe(false);
    expect(definition.parameters.properties).not.toHaveProperty('source_text');
  });

  it('recognizes translation requests', () => {
    expect(hasTranslationIntent('Translate "see you tomorrow" into Korean')).toBe(true);
    expect(hasTranslationIntent('How do you say thank you in Japanese?')).toBe(true);
    expect(hasTranslationIntent('Say good morning in Spanish')).toBe(true);
    expect(
      hasTranslationIntent(
        'Translate into Spanish, French and Japanese: "Where is the nearest train station?"',
      ),
    ).toBe(true);
    expect(hasTranslationIntent('Explain how neural networks learn')).toBe(false);
  });
});
