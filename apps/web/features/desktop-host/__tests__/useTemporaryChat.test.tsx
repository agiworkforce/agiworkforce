import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emitAppCommand } from '@shared/lib/app-commands';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useTemporaryChat } from '../hooks/use-temporary-chat';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

afterEach(() => useChatStore.getState().reset());

it('opens a temporary chat, also where opening a new chat clears the choice', () => {
  push.mockImplementation(() => useChatStore.getState().setPendingTemporaryChat(null));
  renderHook(() => useTemporaryChat());

  emitAppCommand('new-temporary-chat');

  expect(push).toHaveBeenCalledWith('/chat');
  expect(useChatStore.getState().pendingTemporaryChat).toBe(true);
});
