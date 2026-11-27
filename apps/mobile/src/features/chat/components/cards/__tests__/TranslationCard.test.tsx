import { act, fireEvent, render, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { InteractiveCard } from '@agiworkforce/types';

const mockCopyToClipboard = jest.fn((_text: string) => Promise.resolve(true));

jest.mock('expo-image', () => ({ Image: () => null }));

jest.mock('@/services/authSession', () => ({
  getAuthHeaders: jest.fn(() => Promise.resolve({})),
}));

jest.mock('@/lib/safeOpenURL', () => ({
  openUntrustedUrlInAppBrowser: jest.fn(),
}));

jest.mock('@/lib/clipboard', () => ({
  copyToClipboard: (text: string) => mockCopyToClipboard(text),
}));

import { InteractiveCardBlock } from '../../InteractiveCardBlock';
import { MOBILE_INTERACTIVE_CARD_CAPABILITY } from '../../../utils/clarifyCard';

const TRANSLATION_CARD = {
  schemaVersion: 1,
  cardId: 'call_t',
  kind: 'translation.v1',
  recognized: true,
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
} as InteractiveCard;

const LEGACY_CARD = {
  schemaVersion: 1,
  cardId: 'call_old',
  kind: 'answer-ui.v1',
  recognized: true,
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
} as InteractiveCard;

function renderBlock(cards: InteractiveCard[]) {
  return render(
    <InteractiveCardBlock
      cards={cards}
      tileBaseUrl="https://app.agi.example/"
      canLoadManagedCloudTiles={false}
      messageId="msg"
      conversationId="conv"
    />,
  );
}

describe('TranslationCard', () => {
  beforeEach(() => mockCopyToClipboard.mockClear());

  it('asks the server for the compact translation card', () => {
    expect(MOBILE_INTERACTIVE_CARD_CAPABILITY.supported).toContain('translation.v1');
  });

  it('draws one plain row per language with the romanization under its translation', () => {
    const screen = renderBlock([TRANSLATION_CARD]);
    const card = screen.getByTestId('translation-card');
    expect(card.props.accessibilityLabel).toBe('Translations from English');
    expect(screen.queryByText(/English to/)).toBeNull();
    expect(screen.queryByTestId('answer-ui-copy')).toBeNull();

    const rows = within(card).getAllByTestId('translation-row');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText(/¿Dónde está la estación/)).toBeTruthy();
    expect(within(rows[1]!).getByText(/Où se trouve la gare/)).toBeTruthy();
    expect(within(rows[2]!).getByText('Polite', { exact: false })).toBeTruthy();
    const pronunciation = within(rows[2]!).getByText('Ichiban chikai eki wa doko desu ka?');
    expect(StyleSheet.flatten(pronunciation.props.style).fontStyle).toBe('italic');
    expect(within(rows[0]!).queryByText(/Ichiban/)).toBeNull();
  });

  it('gives each row an icon-only copy button named for its language', async () => {
    const screen = renderBlock([TRANSLATION_CARD]);
    for (const language of ['Spanish', 'French', 'Japanese']) {
      expect(screen.getByLabelText(`Copy ${language} translation`)).toBeTruthy();
    }
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Copy French translation'));
    });
    expect(mockCopyToClipboard).toHaveBeenCalledWith('Où se trouve la gare la plus proche ?');
    expect(screen.getByLabelText('Copied')).toBeTruthy();
  });

  it('draws a card stored in the old single-target shape the same compact way', () => {
    const screen = renderBlock([LEGACY_CARD]);
    const card = screen.getByTestId('translation-card');
    expect(within(card).getByText(/夕食をありがとうございました。/)).toBeTruthy();
    expect(within(card).getByText('Yūshoku o arigatō gozaimashita.')).toBeTruthy();
    expect(screen.queryByText('Thank you for dinner.')).toBeNull();
    expect(screen.queryByTestId('answer-ui-copy')).toBeNull();
    expect(screen.getByLabelText('Copy Japanese translation')).toBeTruthy();
  });
});
