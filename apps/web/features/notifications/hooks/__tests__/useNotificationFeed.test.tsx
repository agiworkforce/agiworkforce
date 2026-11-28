import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IN_FLIGHT_TURN_SETTLED_EVENT } from '@/lib/hooks/inFlightTurnRecovery';
import { useNotificationFeed } from '../use-notification-feed';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('optional notification refresh', () => {
  it('makes one initial request during an idle hour and refreshes once on interaction', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const request = vi.fn(
      async () => new Response(JSON.stringify({ notifications: [], unreadCount: 0 })),
    );
    vi.stubGlobal('fetch', request);
    const { result } = renderHook(() => useNotificationFeed(true));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 60_000);
    });
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => {
      document.dispatchEvent(new Event('pointerdown'));
    });
    expect(request).toHaveBeenCalledTimes(2);
    await act(async () => {
      await result.current.refresh();
    });
    expect(request).toHaveBeenCalledTimes(3);
  });
});

describe('rejected mark-all-read', () => {
  const item = (id: string) => ({
    id,
    category: 'research',
    severity: 'success',
    title: id,
    message: '',
    href: null,
    read: false,
    createdAt: new Date().toISOString(),
  });

  it('keeps a feed accepted while the write was in flight', async () => {
    const older = { notifications: [item('n-1')], unreadCount: 1 };
    const newer = { notifications: [item('n-2'), item('n-1')], unreadCount: 2 };
    let rejectWrite: (response: Response) => void = () => undefined;
    let reads = 0;
    const request = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        return new Promise<Response>((resolve) => {
          rejectWrite = resolve;
        });
      }
      reads += 1;
      return new Response(JSON.stringify(reads === 1 ? older : newer));
    });
    vi.stubGlobal('fetch', request);

    const { result } = renderHook(() => useNotificationFeed(true));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.unreadCount).toBe(1);

    let outcome: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      outcome = result.current.markAllRead();
    });
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.unreadCount).toBe(2);

    await act(async () => {
      rejectWrite(new Response(null, { status: 500 }));
      await outcome;
    });

    await waitFor(() => expect(result.current.unreadCount).toBe(2));
    expect(result.current.notifications.map((entry) => entry.id)).toEqual(['n-2', 'n-1']);
  });
});

type ImportedModule0 = typeof import('@/lib/client/csrf');

describe('a new notice for a chat', () => {
  const CHAT = '5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f';
  const notice = (id: string, href: string | null, read = false) => ({
    id,
    category: 'schedule',
    severity: 'success',
    title: 'Scheduled task finished',
    message: '',
    href,
    read,
    createdAt: new Date().toISOString(),
  });

  it('tells an open chat to read itself again, but not for notices it already had', async () => {
    let reads = 0;
    const pages = [
      { notifications: [notice('n-1', `/chat/${CHAT}`)], unreadCount: 1 },
      {
        notifications: [
          notice('n-2', `/chat/${CHAT}`),
          notice('n-3', '/open/schedule/task-1'),
          notice('n-1', `/chat/${CHAT}`),
        ],
        unreadCount: 3,
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(pages[Math.min(reads++, 1)]))),
    );
    const settled = vi.fn();
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, settled);

    const { result } = renderHook(() => useNotificationFeed(true));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(settled).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.refresh();
    });

    window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, settled);
    expect(settled).toHaveBeenCalledTimes(1);
    expect((settled.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({ conversationId: CHAT });
  });
});
