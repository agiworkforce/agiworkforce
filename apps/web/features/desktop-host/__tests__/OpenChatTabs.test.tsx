import { render } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { emitAppCommand } from '@shared/lib/app-commands';
import { NEW_CHAT_PATH } from '@/features/chat/lib/new-chat-entry';
import { cleanupAllStores } from '@shared/stores/authentication-store';
import { useOpenChatTabs } from '../hooks/use-open-chat-tabs';
import { invalidateChatTabs, toggleChatTabsVisible } from '../lib/chat-tab-strip';

const push = vi.fn();
const pathname = vi.hoisted(() => ({ current: '/chat/one' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => pathname.current,
}));

function Harness() {
  useOpenChatTabs();
  return null;
}

function openTwoTabs() {
  const view = render(<Harness />);
  pathname.current = '/chat/two';
  view.rerender(<Harness />);
  toggleChatTabsVisible();
}

async function tabsOfTheNextPage() {
  vi.resetModules();
  return (await import('../lib/chat-tab-strip')).getChatTabs();
}

describe('View tab steps on the public window', () => {
  beforeEach(() => {
    push.mockReset();
    pathname.current = '/chat/one';
    invalidateChatTabs();
  });

  it('opens the previous tab after a second chat was opened', () => {
    const view = render(<Harness />);
    pathname.current = '/chat/two';
    view.rerender(<Harness />);

    emitAppCommand('previous-tab');

    expect(push).toHaveBeenCalledWith('/chat/one');
  });

  it('opens the next tab after returning to the first chat', () => {
    const view = render(<Harness />);
    pathname.current = '/chat/two';
    view.rerender(<Harness />);
    pathname.current = '/chat/one';
    view.rerender(<Harness />);

    emitAppCommand('next-tab');

    expect(push).toHaveBeenCalledWith('/chat/two');
  });

  it('keeps the list when the window loads a new page', async () => {
    openTwoTabs();

    expect(await tabsOfTheNextPage()).toMatchObject({ visible: true, tabs: ['one', 'two'] });
  });

  describe('at sign-out', () => {
    beforeAll(async () => {
      await cleanupAllStores();
    }, 60_000);

    it('gives the list up', async () => {
      openTwoTabs();

      await cleanupAllStores();

      expect(await tabsOfTheNextPage()).toEqual({ visible: false, tabs: [], closed: [] });
    });
  });

  it('takes only the chats it can read from what the window kept', async () => {
    window.sessionStorage.setItem('agi.chat-tabs', '{"tabs":[7,"one"],"visible":"yes"}');
    expect(await tabsOfTheNextPage()).toEqual({ visible: false, tabs: ['one'], closed: [] });
  });

  it('opens a new chat when New Tab reaches the public window', () => {
    render(<Harness />);

    emitAppCommand('new-tab');

    expect(push).toHaveBeenCalledWith(NEW_CHAT_PATH);
  });
});
