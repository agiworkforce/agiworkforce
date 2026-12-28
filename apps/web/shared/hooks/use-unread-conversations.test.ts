import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUnreadConversations } from './use-unread-conversations';

type NavigationModule = typeof import('next/navigation');

const at = vi.hoisted(() => ({ pathname: '/chat/projects' }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  usePathname: () => at.pathname,
}));

const STORAGE_KEY = 'agi.sidebar.unreadConversationIds';

beforeEach(() => {
  at.pathname = '/chat/projects';
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('unread marks outlive the tab that made them', () => {
  it('starts from nothing when the browser has never stored a mark', () => {
    const { result } = renderHook(() => useUnreadConversations());
    expect(result.current.isUnread('c1')).toBe(false);
  });

  it('carries a mark into the next mount, which is what a reload is', () => {
    const first = renderHook(() => useUnreadConversations());
    act(() => first.result.current.toggleUnread('c1'));
    expect(first.result.current.isUnread('c1')).toBe(true);
    first.unmount();

    const second = renderHook(() => useUnreadConversations());
    expect(second.result.current.isUnread('c1')).toBe(true);
    expect(second.result.current.isUnread('c2')).toBe(false);
  });

  it('clears the mark for good when it is toggled back', () => {
    const first = renderHook(() => useUnreadConversations());
    act(() => first.result.current.toggleUnread('c1'));
    act(() => first.result.current.toggleUnread('c1'));
    first.unmount();

    const second = renderHook(() => useUnreadConversations());
    expect(second.result.current.isUnread('c1')).toBe(false);
  });

  it('ignores a stored value that is not a list of ids rather than throwing', () => {
    window.localStorage.setItem(STORAGE_KEY, '{"not":"an array"}');
    const { result } = renderHook(() => useUnreadConversations());
    expect(result.current.isUnread('c1')).toBe(false);
  });

  it('drops entries that are not ids from a hand-edited store', () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(['c1', 7, null]));
    const { result } = renderHook(() => useUnreadConversations());
    expect(result.current.isUnread('c1')).toBe(true);
  });
});

describe('opening a chat reads it', () => {
  function pages() {
    const view = renderHook(() => useUnreadConversations());
    return {
      ...view,
      goTo: (pathname: string) => {
        at.pathname = pathname;
        view.rerender();
      },
    };
  }

  it.each(['/chat/c1', '/quick-ask/c1'])('clears the mark at %s and keeps the others', (path) => {
    const { result, goTo } = pages();
    act(() => result.current.toggleUnread('c1'));
    act(() => result.current.toggleUnread('c2'));

    goTo(path);

    expect(result.current.isUnread('c1')).toBe(false);
    expect(result.current.isUnread('c2')).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('["c2"]');
  });

  it('keeps a mark set in the open chat until it is opened again', () => {
    const { result, goTo } = pages();
    goTo('/chat/c1');
    act(() => result.current.toggleUnread('c1'));
    expect(result.current.isUnread('c1')).toBe(true);

    goTo('/chat/projects');
    expect(result.current.isUnread('c1')).toBe(true);

    goTo('/chat/c1');
    expect(result.current.isUnread('c1')).toBe(false);
  });
});
