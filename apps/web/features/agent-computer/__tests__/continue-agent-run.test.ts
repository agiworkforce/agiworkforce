import { describe, expect, it, vi } from 'vitest';

import { CONTINUE_MESSAGE, continueAgentRun } from '../services/continue-agent-run';

const AGENT_ID = '0190a000-0000-7000-8000-0000000000a1';

function client(runs: { id: string }[]) {
  return {
    listRuns: vi.fn(async () => ({ runs, nextCursor: null })),
    steerRun: vi.fn(async () => ({ id: 'steer', status: 'queued' })),
  } as unknown as Parameters<typeof continueAgentRun>[1] & {
    listRuns: ReturnType<typeof vi.fn>;
    steerRun: ReturnType<typeof vi.fn>;
  };
}

describe('continueAgentRun', () => {
  it('steers the run of that agent that is still working', async () => {
    const api = client([{ id: 'run-1' }]);
    await expect(continueAgentRun(AGENT_ID, api)).resolves.toBe('steered');
    expect(api.listRuns).toHaveBeenCalledWith({ agentId: AGENT_ID, states: ['running'], limit: 1 });
    expect(api.steerRun).toHaveBeenCalledWith('run-1', CONTINUE_MESSAGE);
  });

  it('asks the person to write to the thread when no run is working', async () => {
    const api = client([]);
    await expect(continueAgentRun(AGENT_ID, api)).resolves.toBe('needs-message');
    expect(api.steerRun).not.toHaveBeenCalled();
  });

  it('lets a refused steer reach the caller, which shows that the run was not resumed', async () => {
    const api = client([{ id: 'run-1' }]);
    api.steerRun.mockRejectedValueOnce(
      new Error('Only a task that is still working can take a message.'),
    );
    await expect(continueAgentRun(AGENT_ID, api)).rejects.toThrow('still working');
  });
});
