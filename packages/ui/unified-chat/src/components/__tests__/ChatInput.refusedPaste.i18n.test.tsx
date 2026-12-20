import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import arChat from '../../../../i18n/locales/ar/chat.json' with { type: 'json' };
import deChat from '../../../../i18n/locales/de/chat.json' with { type: 'json' };
import enChat from '../../../../i18n/locales/en/chat.json' with { type: 'json' };
import esChat from '../../../../i18n/locales/es/chat.json' with { type: 'json' };
import frChat from '../../../../i18n/locales/fr/chat.json' with { type: 'json' };
import hiChat from '../../../../i18n/locales/hi/chat.json' with { type: 'json' };
import itChat from '../../../../i18n/locales/it/chat.json' with { type: 'json' };
import jaChat from '../../../../i18n/locales/ja/chat.json' with { type: 'json' };
import koChat from '../../../../i18n/locales/ko/chat.json' with { type: 'json' };
import ptChat from '../../../../i18n/locales/pt/chat.json' with { type: 'json' };
import ruChat from '../../../../i18n/locales/ru/chat.json' with { type: 'json' };
import zhChat from '../../../../i18n/locales/zh/chat.json' with { type: 'json' };
import { COMPOSER_SEND_ACCEPTED, ChatInput } from '../ChatInput';
import { useChatStore } from '../../stores/chatStore';
import { useModelStore } from '../../stores/modelStore';
import { LARGE_PASTE_THRESHOLD } from '../../lib/largePaste';
import type { ChatAttachmentPolicy } from '../../lib/runtime';

const CATALOGS = {
  ar: arChat,
  de: deChat,
  en: enChat,
  es: esChat,
  fr: frChat,
  hi: hiChat,
  it: itChat,
  ja: jaChat,
  ko: koChat,
  pt: ptChat,
  ru: ruChat,
  zh: zhChat,
};

const REASON = 'This runtime does not take text files.';
const REORDERED = 'Kept as text, because: {{reason}}';

const refusingPolicy: ChatAttachmentPolicy = {
  accept: 'text/plain',
  maxFiles: 10,
  maxTotalBytes: 10 * 1024 * 1024,
  validate: () => REASON,
};

function pasteLongText(target: HTMLElement) {
  const text = 'p'.repeat(LARGE_PASTE_THRESHOLD);
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { items: [], getData: (type: string) => (type === 'text/plain' ? text : '') },
  });
  fireEvent(target, event);
  return event;
}

function renderComposer() {
  render(
    <ChatInput
      onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
      onStop={vi.fn()}
      onModelSelectorClick={vi.fn()}
      hasMessages={false}
      conversationId="conv-i18n"
      attachmentPolicy={refusingPolicy}
    />,
  );
  return screen.getByRole('textbox');
}

function noticeText() {
  return screen.getByRole('status').textContent;
}

describe('every chat catalog carries the refused-paste notice', () => {
  it.each(Object.entries(CATALOGS))('%s has one {{reason}} placeholder', (_code, catalog) => {
    const value = catalog.composerPaste.keptAsTextWithReason;
    expect(value.match(/\{\{reason\}\}/g)).toHaveLength(1);
    expect(value.replace('{{reason}}', '').trim().length).toBeGreaterThan(0);
  });
});

describe('ChatInput refused long paste notice is one translated sentence', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'ar',
      fallbackLng: false,
      ns: ['chat'],
      defaultNS: 'chat',
      interpolation: { escapeValue: false },
      resources: {
        ...Object.fromEntries(Object.entries(CATALOGS).map(([code, chat]) => [code, { chat }])),
        xx: { chat: { composerPaste: { keptAsTextWithReason: REORDERED } } },
      },
    });
  });

  beforeEach(() => {
    useChatStore.setState({
      activeConversationId: 'conv-i18n',
      draftContent: '',
      draftsByConversation: {},
      isStreaming: false,
      conversations: [],
    });
    useModelStore.setState({ selectedModelId: 'auto-economy', models: [] });
  });

  afterEach(cleanup);

  it('lets the translation place the reason anywhere in the sentence', async () => {
    await i18next.changeLanguage('xx');
    const event = pasteLongText(renderComposer());

    expect(event.defaultPrevented).toBe(false);
    expect(noticeText()).toBe(`Kept as text, because: ⁨${REASON}⁩`);
  });

  it.each(Object.entries(CATALOGS))(
    'renders the %s sentence with the reason isolated inside it',
    async (code, catalog) => {
      await i18next.changeLanguage(code);
      pasteLongText(renderComposer());

      expect(noticeText()).toBe(
        catalog.composerPaste.keptAsTextWithReason.replace('{{reason}}', `⁨${REASON}⁩`),
      );
    },
  );
});
