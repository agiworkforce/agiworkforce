import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  HOST_PAGE_LEAVING_EVENT,
  type HostBridge,
  type HostPageLeaving,
} from '@agiworkforce/local-runtime-contract';
import { Sidebar } from '@agiworkforce/ui';
import { ConversationTitleMenu } from '@features/chat/components/ConversationTitleMenu';
import { useConversations } from '@/lib/hooks/useConversations';
import { useHostCommands } from '../hooks/use-host-commands';

type CsrfModule = typeof import('@/lib/client/csrf');

const session = vi.hoisted(() => ({
  getToken: async () => 'session-token',
  isLoaded: true,
  isSignedIn: true,
  userId: 'user-1',
  sessionId: 'session-1',
}));

vi.mock('@clerk/nextjs', () => ({
  useAuth: () => session,
  useClerk: () => ({ loaded: true, user: null, session: null }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit) => headers,
}));

const host = { onHostCommand: () => () => undefined } as unknown as HostBridge;
const CHAT = 'c0ffee00-0000-4000-8000-000000000001';

function Page() {
  useHostCommands(host);
  const { updateConversation } = useConversations();
  const rename = (title: string) => updateConversation(CHAT, { title });
  return (
    <>
      <Sidebar
        sessions={[{ id: CHAT, title: 'Harbor plan', updatedAt: '2026-06-01T00:00:00.000Z' }]}
        onNewChat={vi.fn()}
        onOpenSearch={vi.fn()}
        onDelete={vi.fn()}
        onSelect={vi.fn()}
        onRename={(_id, title) => void rename(title)}
      />
      <ConversationTitleMenu
        title="Harbor plan"
        projects={[]}
        onRename={rename}
        onDelete={vi.fn()}
      />
    </>
  );
}

let answer: (response: Response) => void;
const sentNames: unknown[] = [];

beforeEach(() => {
  sentNames.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'PUT') {
        return Promise.resolve(Response.json({ conversations: [], hasMore: false, nextOffset: 0 }));
      }
      sentNames.push(JSON.parse(String(init.body)));
      return new Promise<Response>((resolve) => {
        answer = resolve;
      });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

/** What the New Chat of the menu does before it loads the page of a new chat over this one. */
function leavePage(): Promise<unknown>[] {
  const work: Promise<unknown>[] = [];
  const detail: HostPageLeaving = { waitUntil: (promise) => work.push(promise) };
  act(() => {
    window.dispatchEvent(new CustomEvent(HOST_PAGE_LEAVING_EVENT, { detail }));
  });
  return work;
}

it.each([
  [
    'in the list',
    () => {
      fireEvent.click(screen.getByLabelText('More options for Harbor plan'));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
      return screen.getByRole('textbox', { name: 'Chat name' });
    },
  ],
  [
    'at the top of the chat',
    async () => {
      fireEvent.keyDown(screen.getByRole('button', { name: /conversation options/i }), {
        key: 'Enter',
      });
      fireEvent.click(await screen.findByRole('menuitem', { name: /rename/i }));
      return screen.getByRole('textbox', { name: 'Rename conversation' });
    },
  ],
])('keeps the page until the name being written %s is saved', async (_where, begin) => {
  render(<Page />);
  const field = await begin();
  fireEvent.input(field, { target: { value: 'Harbor budget' } });

  let saved = false;
  const leaving = Promise.all(leavePage()).then(() => {
    saved = true;
  });

  await waitFor(() => expect(sentNames).toEqual([{ title: 'Harbor budget' }]));
  expect(saved).toBe(false);
  await act(async () => {
    answer(new Response(null, { status: 503 }));
    await leaving;
  });
  expect(saved).toBe(true);
});

it('holds nothing up when no name is being written', async () => {
  render(<Page />);
  await Promise.all(leavePage());
  expect(sentNames).toEqual([]);
});
