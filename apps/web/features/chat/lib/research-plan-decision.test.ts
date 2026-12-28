import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import {
  cancelSavedResearchPlan,
  forgetResearchPlanAsked,
  forgetResearchPlansOf,
  isResearchPlanAskedHere,
  noteResearchPlanAsked,
} from './research-plan-decision';

afterEach(() => vi.unstubAllGlobals());

type CsrfModule = typeof import('@/lib/client/csrf');

describe('the plans this page asked for', () => {
  it('are forgotten one by one when decided, and all of a chat when it is left', () => {
    noteResearchPlanAsked('plan-1', 'chat-1');
    noteResearchPlanAsked('plan-2', 'chat-1');
    noteResearchPlanAsked('plan-3', 'chat-2');
    forgetResearchPlanAsked('plan-1');
    expect(isResearchPlanAskedHere('plan-1')).toBe(false);
    expect(isResearchPlanAskedHere('plan-2')).toBe(true);
    forgetResearchPlansOf('chat-1');
    expect(isResearchPlanAskedHere('plan-2')).toBe(false);
    expect(isResearchPlanAskedHere('plan-3')).toBe(true);
  });
});

describe('cancelling a plan', () => {
  const cancel = () =>
    cancelSavedResearchPlan({ conversationId: 'chat-1', messageId: 'plan-1', authToken: 'token' });

  it('returns the plan as the server holds it', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ research: { phase: 'interrupted' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await cancel()).toEqual({ phase: 'interrupted' });
    const [path, init] = fetchMock.mock.calls[0]!;
    expect(String(path)).toContain('/chat-1/messages/plan-1');
    expect(init).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ researchPlan: { decision: 'cancel' } }),
    });
  });

  it('fails with the words of the server when it was decided elsewhere', async () => {
    const message = 'This research plan was already started or replaced.';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: { message } }, { status: 409 })),
    );
    await expect(cancel()).rejects.toMatchObject({ message, status: 409 });
  });
});
