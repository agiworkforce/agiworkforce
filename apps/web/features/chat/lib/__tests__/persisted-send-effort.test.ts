import { describe, expect, it } from 'vitest';
import type { Message } from '@shared/stores/web-chat-store';
import { readPersistedSendEffort } from '../persisted-send-effort';

function message(overrides: Partial<Message> & Pick<Message, 'id' | 'role'>): Message {
  return { content: '', createdAt: '2026-11-27T10:00:00.000Z', parentId: null, ...overrides };
}

function userSentAt(id: string, parentId: string | null, effort: string, createdAt: string) {
  return message({
    id,
    parentId,
    role: 'user',
    createdAt,
    metadata: {
      sendReplay: { thinkingEnabled: effort !== 'none', thinkingEffort: effort },
    } as Message['metadata'],
  });
}

describe('readPersistedSendEffort', () => {
  it('returns the effort of the latest user turn', () => {
    const messages = [
      userSentAt('u1', null, 'low', '2026-11-27T10:00:00.000Z'),
      message({ id: 'a1', role: 'assistant', parentId: 'u1' }),
      userSentAt('u2', 'a1', 'high', '2026-11-27T10:05:00.000Z'),
      message({ id: 'a2', role: 'assistant', parentId: 'u2' }),
    ];
    expect(readPersistedSendEffort(messages, null)).toEqual({
      preference: { enabled: true, effort: 'high' },
      sentAt: Date.parse('2026-11-27T10:05:00.000Z'),
    });
  });

  it('follows the active branch, not the newest sibling', () => {
    const messages = [
      userSentAt('u1', null, 'low', '2026-11-27T10:00:00.000Z'),
      message({ id: 'a1', role: 'assistant', parentId: 'u1' }),
      userSentAt('u2', 'a1', 'max', '2026-11-27T10:05:00.000Z'),
      userSentAt('u2b', 'a1', 'medium', '2026-11-27T10:06:00.000Z'),
    ];
    expect(readPersistedSendEffort(messages, 'u2')?.preference.effort).toBe('max');
  });

  it('reports thinking off when the turn was sent with none', () => {
    const messages = [userSentAt('u1', null, 'none', '2026-11-27T10:00:00.000Z')];
    expect(readPersistedSendEffort(messages, null)?.preference).toEqual({
      enabled: false,
      effort: 'none',
    });
  });

  it('returns null when no turn recorded an effort', () => {
    const messages = [message({ id: 'u1', role: 'user' })];
    expect(readPersistedSendEffort(messages, null)).toBeNull();
  });
});
