import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { executeTranslationTool, hasTranslationIntent } from './translation-tool-service';

describe('show_translation', () => {
  it('shows the original, a copyable translation and the romanization', () => {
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
    if (!outcome.ok) return;
    expect(outcome.card.recognized).toBe(true);
    const json = JSON.stringify(outcome.card);
    expect(json).toContain('"type":"copy"');
    expect(json).toContain('夕食をありがとうございました。');
    expect(json).toContain('Yūshoku');
    expect(json).toContain('"badge":"Polite"');
    expect(outcome.content).toContain('Do not repeat it');
  });

  it('needs both texts', () => {
    expect(
      executeTranslationTool(
        { source_language: 'English', target_language: 'French' },
        { toolCallId: 'c' },
      ).ok,
    ).toBe(false);
  });

  it('recognizes translation requests', () => {
    expect(hasTranslationIntent('Translate "see you tomorrow" into Korean')).toBe(true);
    expect(hasTranslationIntent('How do you say thank you in Japanese?')).toBe(true);
    expect(hasTranslationIntent('Say good morning in Spanish')).toBe(true);
    expect(hasTranslationIntent('Explain how neural networks learn')).toBe(false);
  });
});
