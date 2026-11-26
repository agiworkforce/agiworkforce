import { beforeAll, describe, expect, it, vi } from 'vitest';
import catalog from '../_locales/en/messages.json';

beforeAll(() => {
  vi.stubGlobal('chrome', {
    i18n: {
      getMessage: (key: string) =>
        (catalog as Record<string, { message: string }>)[key]?.message ?? '',
      getUILanguage: () => 'en',
    },
    runtime: { id: 'test-extension', getURL: (path: string) => `chrome-extension://test/${path}` },
    storage: { local: {}, session: {}, onChanged: { addListener: vi.fn() } },
  });
});

describe('a reply the user stopped before any text', () => {
  it('reaches account history as stopped, so Web does not offer to regenerate it', async () => {
    const { buildExtensionCloudMessageMetadata } =
      await import('../src/features/cloud-bridge/conversationSyncClient');
    expect(
      buildExtensionCloudMessageMetadata({
        localConversationId: 'conv-1',
        runtime: 'managed-cloud',
        stoppedByUser: true,
      }),
    ).toMatchObject({ finishReason: 'stopped' });
    expect(
      buildExtensionCloudMessageMetadata({
        localConversationId: 'conv-1',
        runtime: 'managed-cloud',
      }),
    ).not.toHaveProperty('finishReason');
  });

  it('is synced again once it is marked stopped', async () => {
    const { cloudMessageSyncFingerprint } =
      await import('../src/features/background/conversation-history');
    const reply = { id: 'm1', role: 'assistant' as const, content: '', timestamp: 1 };
    expect(cloudMessageSyncFingerprint({ ...reply, stoppedByUser: true })).not.toBe(
      cloudMessageSyncFingerprint(reply),
    );
  });
});
