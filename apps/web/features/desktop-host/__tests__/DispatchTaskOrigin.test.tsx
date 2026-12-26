import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DesktopRuntimeEvent, HostBridge } from '@agiworkforce/local-runtime-contract';

type TurnModule = typeof import('../lib/desktop-chat-turn');

vi.mock('../lib/runtime-client', () => ({
  reportDispatchTask: vi.fn(async () => ({ accepted: true })),
  setDispatchTaskRunnerReady: vi.fn(async () => undefined),
}));
vi.mock('../lib/desktop-chat-model', () => ({ desktopChatModelId: () => 'model-1' }));
vi.mock('../lib/desktop-chat-turn', async (importOriginal) => ({
  ...(await importOriginal<TurnModule>()),
  createDesktopConversation: vi.fn(async () => 'chat-1'),
}));
vi.mock('@/lib/identity/client', () => ({
  useCurrentUser: () => ({ isLoaded: true, isSignedIn: true }),
}));

const { useDispatchTaskRunner } = await import('../hooks/use-dispatch-task-runner');

describe('a task a phone sends to this computer', () => {
  it('is sent as asked for elsewhere, though it runs in the window of the computer', async () => {
    let emit: (event: DesktopRuntimeEvent) => void = () => undefined;
    const host = {
      shell: 'electron',
      onRuntimeEvent: (listener: typeof emit) => {
        emit = listener;
        return () => undefined;
      },
    } as unknown as HostBridge;
    const runtime = {
      sendMessage: vi.fn(async () => true),
      stopGeneration: vi.fn(),
      resolveToolApproval: vi.fn(async () => undefined),
      resolveToolInput: vi.fn(async () => true),
    };
    renderHook(() => useDispatchTaskRunner(host, runtime));

    emit({
      kind: 'dispatch-task',
      task: { requestId: 'task-1', prompt: 'read my notes', title: 'Notes' },
    } as DesktopRuntimeEvent);

    await waitFor(() =>
      expect(runtime.sendMessage).toHaveBeenCalledWith('read my notes', {
        conversationId: 'chat-1',
        model: 'model-1',
        askedRemotely: true,
      }),
    );
  });
});
