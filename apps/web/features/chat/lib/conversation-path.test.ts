import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteRouterMove } from '@shared/lib/router-move';
import { adoptConversationUrl, conversationIdFromPath, openNewChatUrl } from './conversation-path';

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

const shown = () => true;

describe('adoptConversationUrl', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/chat');
  });

  afterEach(() => {
    // Lets a move that a case left open run out, so the next case starts without one.
    vi.advanceTimersByTime(31_000);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('swaps the address without a navigation or a new history entry', () => {
    const length = window.history.length;
    adoptConversationUrl('/chat/abc-123', shown);
    expect(window.location.pathname).toBe('/chat/abc-123');
    expect(window.history.length).toBe(length);
  });

  it('lets a page arrive that was asked for before the chat had its address', () => {
    const replaced = vi.spyOn(window.history, 'replaceState');
    noteRouterMove('/chat/projects');
    adoptConversationUrl('/chat/abc-123', shown);
    expect(replaced).not.toHaveBeenCalled();

    window.history.pushState(null, '', '/chat/projects');
    vi.advanceTimersByTime(500);
    expect(window.location.pathname).toBe('/chat/projects');
  });

  it('leaves the new chat alone that was opened while a move never finished', () => {
    noteRouterMove('/chat/projects');
    adoptConversationUrl('/chat/abc-123', shown);

    openNewChatUrl('/chat');
    vi.advanceTimersByTime(31_000);
    expect(window.location.pathname).toBe('/chat');
  });

  it('gives the address to the chat saved last when two were saved during one move', () => {
    noteRouterMove('/chat/projects');
    adoptConversationUrl('/chat/abc-123', shown);
    adoptConversationUrl('/chat/def-456', shown);

    vi.advanceTimersByTime(31_000);
    expect(window.location.pathname).toBe('/chat/def-456');
  });

  it.each([
    ['/chat?q=words', '/chat'],
    ['/chat?projectId=p1&q=words', '/chat?projectId=p1'],
    ['/chat', '/chat?search=true'],
  ])('still gives the chat its address when the page moves from %s to %s', (from, to) => {
    window.history.replaceState(null, '', from);
    noteRouterMove(to);
    adoptConversationUrl('/chat/abc-123', shown);

    window.history.replaceState(null, '', to);
    vi.advanceTimersByTime(500);
    expect(window.location.pathname + window.location.search).toBe('/chat/abc-123');
  });

  it('keeps the address of a new chat in another project', () => {
    noteRouterMove('/chat?projectId=p1');
    adoptConversationUrl('/chat/abc-123', shown);

    window.history.pushState(null, '', '/chat?projectId=p1');
    vi.advanceTimersByTime(500);
    expect(window.location.pathname + window.location.search).toBe('/chat?projectId=p1');
  });

  it('gives no address to a chat that is no longer the one shown', () => {
    let onScreen = true;
    noteRouterMove('/chat/projects');
    adoptConversationUrl('/chat/abc-123', () => onScreen);

    onScreen = false;
    vi.advanceTimersByTime(31_000);
    expect(window.location.pathname).toBe('/chat');
  });

  it('gives the chat its address when the person comes back to the page they left', () => {
    const navigation = { currentEntry: { key: 'chat-entry' } };
    vi.stubGlobal('navigation', navigation);
    noteRouterMove('/chat/projects');
    adoptConversationUrl('/chat/abc-123', shown);
    window.history.pushState(null, '', '/chat/projects');
    navigation.currentEntry = { key: 'projects-entry' };
    vi.advanceTimersByTime(500);

    window.history.replaceState(null, '', '/chat');
    navigation.currentEntry = { key: 'another-new-chat' };
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(window.location.pathname).toBe('/chat');

    navigation.currentEntry = { key: 'chat-entry' };
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(window.location.pathname).toBe('/chat/abc-123');
  });
});
