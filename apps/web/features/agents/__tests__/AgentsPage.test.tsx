import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT_CATALOG } from '@agiworkforce/cloud-contracts';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { AgentsPage } from '../components/AgentsPage';
import { useAgentRosterStore } from '../stores/agent-roster-store';
import { fakeApi, managedAgent } from './agent-test-api';

const ASSISTANT = managedAgent({
  id: '0190a000-0000-7000-8000-0000000000b1',
  name: 'Assistant',
  kind: 'assistant',
  presence: 'working',
  threadConversationId: '0190a000-0000-7000-8000-0000000000c9',
});

beforeEach(() => {
  push.mockReset();
  useAgentRosterStore.setState({ agents: null, error: null, loadedAt: 0, inFlight: null });
  document.cookie = '__client_uat=200; path=/';
});

afterEach(() => {
  document.cookie = '__client_uat=; Max-Age=0; path=/';
});

describe('AgentsPage', () => {
  it('lists the roster with status and what each agent is doing now', async () => {
    const api = fakeApi({
      list: vi.fn(async () => [
        managedAgent(),
        ASSISTANT,
        managedAgent({
          id: '0190a000-0000-7000-8000-0000000000a2',
          name: 'Support triage',
          isOwner: false,
          ownerName: 'Ada',
          publishedVersion: 1,
        }),
      ]),
      runs: vi.fn(async () => [
        {
          id: '0190a000-0000-7000-8000-0000000000e1',
          userId: 'user_1',
          requestId: 'req_1',
          conversationId: ASSISTANT.threadConversationId ?? null,
          agentId: ASSISTANT.id,
          conversationPreview: 'Compare the three vendor quotes',
          originSurface: 'web' as const,
          workMode: 'chat' as const,
          state: 'running' as const,
          provider: 'managed',
          model: 'auto',
          lastEventSequence: 3,
          cancellationRequestedAt: null,
          completedAt: null,
          createdAt: '2026-11-30T10:00:00.000Z',
          updatedAt: '2026-11-30T10:00:00.000Z',
        },
      ]),
    });
    render(<AgentsPage api={api} />);
    const own = await screen.findByRole('region', { name: 'Your agents' });
    const rows = within(own).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Assistant');
    expect(rows[0]).toHaveTextContent('Working');
    await waitFor(() => expect(rows[0]).toHaveTextContent('Now: Compare the three vendor quotes'));
    expect(within(rows[0]!).getByRole('link', { name: 'Assistant' })).toHaveAttribute(
      'href',
      '/chat/0190a000-0000-7000-8000-0000000000c9',
    );
    expect(within(rows[1]!).getByRole('link', { name: 'Release notes writer' })).toHaveAttribute(
      'href',
      '/chat/agents/0190a000-0000-7000-8000-0000000000a1',
    );
    expect(api.runs).toHaveBeenCalledTimes(1);
    const shared = screen.getByRole('region', { name: 'Shared with you' });
    expect(shared).toHaveTextContent('Support triage');
    expect(screen.getAllByRole('link', { name: /^Settings for / })).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Your assistant' })).toBeNull();
  });

  it('creates the assistant and opens its thread', async () => {
    const api = fakeApi({ list: vi.fn(async () => []) });
    render(<AgentsPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create assistant' }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/chat/0190a000-0000-7000-8000-0000000000c2'),
    );
    expect(api.createAssistant).toHaveBeenCalledOnce();
    expect(api.openThread).toHaveBeenCalledWith('0190a000-0000-7000-8000-0000000000b1');
    expect(useAgentRosterStore.getState().agents?.[0]?.threadConversationId).toBe(
      '0190a000-0000-7000-8000-0000000000c2',
    );
  });

  it('starts a template once and reuses the copy the person already has', async () => {
    const entry = AGENT_CATALOG[0]!;
    const copy = managedAgent({
      id: '0190a000-0000-7000-8000-0000000000a7',
      name: entry.name,
      instructions: entry.instructions,
    });
    const api = fakeApi({ list: vi.fn(async () => [ASSISTANT, copy]) });
    render(<AgentsPage api={api} />);
    const templates = await screen.findByRole('region', { name: 'Start from a template' });
    await userEvent.click(within(templates).getByRole('button', { name: new RegExp(entry.name) }));
    await waitFor(() => expect(api.openThread).toHaveBeenCalledWith(copy.id));
    expect(api.create).not.toHaveBeenCalled();
  });

  it('shows a retry when the list fails', async () => {
    const list = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([ASSISTANT]);
    render(<AgentsPage api={fakeApi({ list })} />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Your agents' })).toHaveTextContent(
      'Assistant',
    );
  });

  it('imports a Claude Code agent file and opens its settings', async () => {
    const api = fakeApi();
    const { container } = render(<AgentsPage api={api} />);
    await screen.findByRole('region', { name: 'Your agents' });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(
      input,
      new File(['---\nname: reviewer\n---\nReview code.'], 'reviewer.md', {
        type: 'text/markdown',
      }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/chat/agents/0190a000-0000-7000-8000-0000000000a1/edit'),
    );
  });
});
