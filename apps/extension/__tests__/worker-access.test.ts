import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPageAccess } from '../src/features/content/workerAccess';

function workerReplies(reply: unknown): void {
  vi.stubGlobal('chrome', {
    runtime: {
      sendMessage: vi.fn(async () => {
        if (reply instanceof Error) throw reply;
        return reply;
      }),
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestPageAccess', () => {
  it('keeps the in-page assistant on a site covered by the all-sites approval but not approved on its own', async () => {
    workerReplies({ success: true, approved: false, inPagePanel: true });
    expect(await requestPageAccess()).toEqual({ approved: false, inPagePanel: true });
  });

  it('reports a site approved on its own, with the assistant as the worker says', async () => {
    workerReplies({ success: true, approved: true, inPagePanel: false });
    expect(await requestPageAccess()).toEqual({ approved: true, inPagePanel: false });
  });

  it.each([
    ['a refused reply', { success: false, approved: true, inPagePanel: true }],
    ['a reply that is not an object', 'yes'],
    ['values that are not exactly true', { success: true, approved: 'true', inPagePanel: 1 }],
    ['a worker that cannot be reached', new Error('Receiving end does not exist.')],
  ])('grants nothing for %s', async (_name, reply) => {
    workerReplies(reply);
    expect(await requestPageAccess()).toEqual({ approved: false, inPagePanel: false });
  });
});
