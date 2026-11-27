import { describe, expect, it } from 'vitest';
import type { AnswerUiCardBody } from '../answer-ui';
import {
  legacyTranslationCardBody,
  translationCardFallbackText,
  TRANSLATION_TOOL_NAME,
} from '../translation-card';

function legacyCard(body: AnswerUiCardBody, toolName = TRANSLATION_TOOL_NAME) {
  return { kind: 'answer-ui.v1', producedBy: { toolName }, body };
}

const LEGACY_BODY: AnswerUiCardBody = {
  title: 'English to Japanese',
  blocks: [
    { type: 'text', id: 'source', markdown: '**English**\n\n> Thank you for dinner.' },
    {
      type: 'copy',
      id: 'translation',
      title: 'Japanese',
      badge: 'Polite',
      text: '夕食をありがとうございました。',
      buttonLabel: 'Copy',
    },
    {
      type: 'text',
      id: 'pronunciation',
      markdown: '*Pronunciation:* Yūshoku o arigatō gozaimashita.',
    },
  ],
};

describe('legacy translation cards', () => {
  it('reads a stored single-target card back as one row', () => {
    expect(legacyTranslationCardBody(legacyCard(LEGACY_BODY))).toEqual({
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
  });

  it('reads a stored card without a register or a romanization', () => {
    const body: AnswerUiCardBody = {
      blocks: [
        { type: 'text', id: 'source', markdown: '**English**\n\n> Hello\n> Bye' },
        {
          type: 'copy',
          id: 'translation',
          title: 'French',
          text: 'Bonjour\nAu revoir',
          buttonLabel: 'Copy',
        },
      ],
    };
    expect(legacyTranslationCardBody(legacyCard(body))).toEqual({
      sourceLanguage: 'English',
      translations: [{ language: 'French', text: 'Bonjour\nAu revoir' }],
    });
  });

  it('leaves answer UI cards from other tools alone', () => {
    expect(legacyTranslationCardBody(legacyCard(LEGACY_BODY, 'render_answer_ui'))).toBeNull();
  });

  it('leaves a card that does not match the stored layout exactly alone', () => {
    const extra: AnswerUiCardBody = {
      blocks: [...LEGACY_BODY.blocks, { type: 'text', id: 'note', markdown: 'More' }],
    };
    const noSource: AnswerUiCardBody = { blocks: LEGACY_BODY.blocks.slice(1) };
    const oddPronunciation: AnswerUiCardBody = {
      blocks: [
        LEGACY_BODY.blocks[0]!,
        LEGACY_BODY.blocks[1]!,
        { type: 'text', id: 'pronunciation', markdown: 'Yūshoku' },
      ],
    };
    expect(legacyTranslationCardBody(legacyCard(extra))).toBeNull();
    expect(legacyTranslationCardBody(legacyCard(noSource))).toBeNull();
    expect(legacyTranslationCardBody(legacyCard(oddPronunciation))).toBeNull();
  });

  it('writes a plain-text fallback that names every language', () => {
    expect(
      translationCardFallbackText({
        sourceLanguage: 'English',
        translations: [
          { language: 'Spanish', text: '¿Dónde está la estación?' },
          { language: 'Japanese', text: '駅はどこですか？', pronunciation: 'Eki wa doko desu ka?' },
        ],
      }),
    ).toBe('Spanish: ¿Dónde está la estación?\n\nJapanese: 駅はどこですか？\nEki wa doko desu ka?');
  });
});
