import { describe, expect, it } from 'vitest';

import { CloudAgentOriginSurfaceSchema, CloudAgentRunSchema } from '../cloud-agent-runs';

describe('CloudAgentOriginSurfaceSchema', () => {
  it.each(['web', 'mobile', 'desktop', 'chrome', 'vscode', 'cli', 'api'])(
    'accepts the %s Managed Cloud origin',
    (surface) => {
      expect(CloudAgentOriginSurfaceSchema.parse(surface)).toBe(surface);
    },
  );

  it('fails closed for an unknown origin', () => {
    expect(CloudAgentOriginSurfaceSchema.safeParse('unknown').success).toBe(false);
  });
});

describe('CloudAgentRunSchema agentId', () => {
  const run = {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'user-1',
    requestId: 'request-1',
    conversationId: 'conversation-1',
    originSurface: 'web',
    workMode: 'chat',
    state: 'running',
    provider: 'openai',
    model: 'model-1',
    lastEventSequence: 1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  };

  it('carries the agent a run belongs to, or null for a run no agent owns', () => {
    const agentId = '7d1b5c1e-0b3f-4a43-9a43-6b1d0f2b5f11';
    expect(CloudAgentRunSchema.parse({ ...run, agentId }).agentId).toBe(agentId);
    expect(CloudAgentRunSchema.parse({ ...run, agentId: null }).agentId).toBeNull();
  });

  it('reads a run from a server older than the field as unknown, not as agent-less', () => {
    expect(CloudAgentRunSchema.parse(run).agentId).toBeUndefined();
  });

  it('refuses an agent id that is not a uuid', () => {
    expect(CloudAgentRunSchema.safeParse({ ...run, agentId: 'agent-1' }).success).toBe(false);
  });
});
