import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { resumeLocalWorkflows } from '../local-workflow-recovery';

describe('resumeLocalWorkflows', () => {
  it('queues unfinished runs again on a server of our own', async () => {
    const start = vi.fn(async () => undefined);
    await expect(resumeLocalWorkflows({ WORKFLOW_TARGET_WORLD: 'local' }, start)).resolves.toBe(
      true,
    );
    expect(start).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['nothing names the world', {}],
    ['another world is named', { WORKFLOW_TARGET_WORLD: 'vercel' }],
    ['the platform hosts the process', { WORKFLOW_TARGET_WORLD: 'local', VERCEL: '1' }],
  ])('does nothing when %s', async (_case, env) => {
    const start = vi.fn(async () => undefined);
    await expect(resumeLocalWorkflows(env, start)).resolves.toBe(false);
    expect(start).not.toHaveBeenCalled();
  });

  it('lets the server start when the runs cannot be read', async () => {
    const start = vi.fn(async () => {
      throw new Error('unreadable');
    });
    await expect(resumeLocalWorkflows({ WORKFLOW_TARGET_WORLD: 'local' }, start)).resolves.toBe(
      false,
    );
  });
});
