import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteRouterMove } from '@shared/lib/router-move';
import { adoptConversationUrl, conversationIdFromPath } from './conversation-path';

describe('conversationIdFromPath', () => {
  it('reads the single segment after the surface root', () => {
    expect(conversationIdFromPath('/chat/abc-123', '/chat')).toBe('abc-123');
    expect(conversationIdFromPath('/quick-ask/abc-123', '/quick-ask')).toBe('abc-123');
  });

  it('returns nothing for the root, nested paths, other surfaces and empty input', () => {
    expect(conversationIdFromPath('/chat', '/chat')).toBeUndefined();
    expect(conversationIdFromPath('/chat/', '/chat')).toBeUndefined();
    expect(conversationIdFromPath('/chat/projects/p1', '/chat')).toBeUndefined();
    expect(conversationIdFromPath('/quick-ask/abc', '/chat')).toBeUndefined();
    expect(conversationIdFromPath(null, '/chat')).toBeUndefined();
  });
});

describe('adoptConversationUrl', () => {
  afterEach(() => vi.restoreAllMocks());

  it('swaps the address without a navigation or a new history entry', () => {
    const length = window.history.length;
    adoptConversationUrl('/chat/abc-123');
    expect(window.location.pathname).toBe('/chat/abc-123');
    expect(window.history.length).toBe(length);
  });

  it('lets a page arrive that was asked for before the chat had its address', () => {
    vi.useFakeTimers();
    try {
      window.history.replaceState(null, '', '/chat');
      const replaced = vi.spyOn(window.history, 'replaceState');
      noteRouterMove('/chat/projects');
      adoptConversationUrl('/chat/abc-123');
      expect(replaced).not.toHaveBeenCalled();

      window.history.pushState(null, '', '/chat/projects');
      vi.advanceTimersByTime(500);
      expect(window.location.pathname).toBe('/chat/projects');
    } finally {
      vi.useRealTimers();
    }
  });
});
