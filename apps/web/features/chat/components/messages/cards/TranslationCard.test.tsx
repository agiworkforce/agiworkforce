import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { toast } from 'sonner';
import type { InteractiveCard } from '@agiworkforce/types';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { useChatStore } from '@shared/stores/web-chat-store';
import { InteractiveCardBlock } from '../InteractiveCardBlock';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function decode(raw: unknown): InteractiveCard {
  const card = parseInteractiveCardDelta({ card: raw });
  if (!card?.recognized) throw new Error('fixture did not parse');
  return card;
}

const TRANSLATION_CARD = {
  schemaVersion: 1,
  cardId: 'call_t',
  kind: 'translation.v1',
  createdAt: '2026-11-27T10:00:00.000Z',
  fallback: { headline: 'English to Spanish, French and Japanese', text: 'Spanish: ...' },
  producedBy: { toolCallId: 'call_t', toolName: 'show_translation' },
  body: {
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
  },
};

const LEGACY_CARD = {
  schemaVersion: 1,
  cardId: 'call_old',
  kind: 'answer-ui.v1',
  createdAt: '2026-11-20T10:00:00.000Z',
  fallback: { headline: 'English to Japanese', text: 'Japanese: 夕食をありがとうございました。' },
  producedBy: { toolCallId: 'call_old', toolName: 'show_translation' },
  body: {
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
  },
};

describe('TranslationCard', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    useChatStore.getState().reset();
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });
  afterEach(() => {
    useChatStore.getState().reset();
    vi.clearAllMocks();
  });

  it('draws one plain row per language with no heading, source quote or boxed panel', () => {
    render(<InteractiveCardBlock cards={[decode(TRANSLATION_CARD)]} />);

    const card = screen.getByTestId('translation-card');
    expect(card).toHaveAccessibleName('Translations from English');
    expect(within(card).queryByRole('heading')).toBeNull();
    expect(card.querySelector('pre, blockquote')).toBeNull();
    expect(screen.queryByText(/English to/)).toBeNull();

    const rows = within(card).getAllByTestId('translation-row');
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Spanish: ¿Dónde está la estación de tren más cercana?',
      'French: Où se trouve la gare la plus proche ?',
      'Japanese (Polite): 一番近い駅はどこですか？',
    ]);
    const pronunciation = within(rows[2]!).getByText('Ichiban chikai eki wa doko desu ka?');
    expect(pronunciation.tagName).toBe('P');
    expect(pronunciation).toHaveClass('italic');
    expect(within(rows[0]!).queryByText(/Ichiban/)).toBeNull();
  });

  it('shows the register as quiet text in the row, not a pill', () => {
    render(<InteractiveCardBlock cards={[decode(TRANSLATION_CARD)]} />);
    const register = screen.getByText('(Polite)');
    expect(register.tagName).toBe('SPAN');
    expect(register.className).not.toMatch(/rounded|border|bg-/);
    expect(register.className).not.toMatch(/text-(xs|sm)\b/);
  });

  it('gives each row a small icon-only copy button named for its language', async () => {
    render(<InteractiveCardBlock cards={[decode(TRANSLATION_CARD)]} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Copy Spanish translation',
      'Copy French translation',
      'Copy Japanese translation',
    ]);
    for (const button of buttons) expect(button.textContent).toBe('');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Japanese translation' }));
    });
    expect(writeText).toHaveBeenCalledWith('一番近い駅はどこですか？');
    expect(toast.success).toHaveBeenCalledWith('Copied', { id: 'copied:Copied' });
  });

  it('says so when the clipboard refuses the copy', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    render(<InteractiveCardBlock cards={[decode(TRANSLATION_CARD)]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Spanish translation' }));
    });
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't copy that. Select the text and copy it instead.",
    );
  });

  it('draws a translation card stored in the old single-target shape the same compact way', () => {
    render(<InteractiveCardBlock cards={[decode(LEGACY_CARD)]} />);

    const card = screen.getByTestId('translation-card');
    expect(within(card).getByTestId('translation-row').querySelector('p')?.textContent).toBe(
      'Japanese (Polite): 夕食をありがとうございました。',
    );
    expect(within(card).getByText('Yūshoku o arigatō gozaimashita.')).toBeInTheDocument();
    expect(screen.queryByText('Thank you for dinner.')).toBeNull();
    expect(screen.queryByTestId('answer-ui-copy')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy Japanese translation' })).toBeInTheDocument();
  });

  it('keeps other answer UI cards on the answer UI renderer', () => {
    render(
      <InteractiveCardBlock
        cards={[
          decode({
            ...LEGACY_CARD,
            producedBy: { toolCallId: 'call_old', toolName: 'render_answer_ui' },
          }),
        ]}
      />,
    );
    expect(screen.queryByTestId('translation-card')).toBeNull();
    expect(screen.getByTestId('answer-ui-copy')).toBeInTheDocument();
  });
});
