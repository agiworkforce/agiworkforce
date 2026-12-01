import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { AgentFileListResponseSchema } from '@agiworkforce/cloud-contracts';
import { listAgentOutputs } from './agent-outputs-service';

const USER = 'user-1';
const ORGANIZATION = '0190a000-0000-7000-8000-0000000000f1';
const AGENT = '0190a000-0000-7000-8000-0000000000a1';

const query = vi.fn();
const db = { query } as unknown as DatabaseAdapter;

const ROW = {
  id: '0190a000-0000-7000-8000-0000000000e1',
  kind: 'document',
  mime_type: 'application/pdf',
  byte_size: '2048',
  metadata: { filename: 'report.pdf' },
  created_at: new Date('2026-11-30T10:00:00.000Z'),
};

beforeEach(() => {
  query.mockReset();
  query.mockResolvedValue([ROW]);
});

describe('the files an agent generated', () => {
  it('reads generated files from conversations of this agent that belong to the caller', async () => {
    await listAgentOutputs(db, { userId: USER, organizationId: ORGANIZATION, agentId: AGENT });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/join public\.web_conversations c on c\.id = m\.conversation_id/i);
    expect(sql).toMatch(/c\.agent_id = \$1/);
    expect(sql).toMatch(/c\.user_id = \$2/);
    expect(sql).toMatch(/m\.user_id = \$2/);
    expect(sql).toMatch(/m\.organization_id is not distinct from \$3::uuid/);
    expect(sql).toMatch(/not m\.temporary_chat/);
    expect(sql).toMatch(/m\.deleted_at is null/);
    expect(sql).toMatch(/not in \('upload', 'uploaded'\)/);
    expect(sql).toMatch(/order by m\.created_at desc, m\.id desc/);
    expect(params.slice(0, 3)).toEqual([AGENT, USER, ORGANIZATION]);
  });

  it('leaves out the files of a chat that was deleted', async () => {
    await listAgentOutputs(db, { userId: USER, organizationId: ORGANIZATION, agentId: AGENT });

    const [sql] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/c\.deleted_at is null/);
  });

  it('bounds the page and clamps a size outside the cap', async () => {
    await listAgentOutputs(db, { userId: USER, organizationId: null, agentId: AGENT, limit: 10 });
    await listAgentOutputs(db, {
      userId: USER,
      organizationId: null,
      agentId: AGENT,
      limit: 9_999,
    });
    await listAgentOutputs(db, { userId: USER, organizationId: null, agentId: AGENT });

    expect(query.mock.calls.map(([, params]) => (params as unknown[])[3])).toEqual([10, 100, 50]);
  });

  it('returns each file in the agent file shape', async () => {
    const files = await listAgentOutputs(db, {
      userId: USER,
      organizationId: null,
      agentId: AGENT,
    });

    expect(files).toEqual([
      {
        id: ROW.id,
        name: 'report.pdf',
        mimeType: 'application/pdf',
        byteSize: 2048,
        createdAt: '2026-11-30T10:00:00.000Z',
      },
    ]);
    expect(AgentFileListResponseSchema.safeParse({ files }).success).toBe(true);
  });

  it('names a file with no recorded name by its kind and reports an unknown size as zero', async () => {
    query.mockResolvedValue([{ ...ROW, kind: 'image', metadata: {}, byte_size: null }]);

    const [file] = await listAgentOutputs(db, {
      userId: USER,
      organizationId: null,
      agentId: AGENT,
    });

    expect(file).toMatchObject({ name: 'image', byteSize: 0 });
  });
});
