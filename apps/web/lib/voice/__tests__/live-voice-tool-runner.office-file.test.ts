// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MANAGED_OFFICE_FILE_TOOL_NAME } from '@agiworkforce/cloud-contracts';

type ToolLoopModule = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type OfficeFileServiceModule = typeof import('@/lib/services/managed-office-file-service');
type GeneratedFilePersistModule = typeof import('@/lib/server/generated-file-persist');

const mocks = vi.hoisted(() => ({ persist: vi.fn(), generate: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopModule>()),
  recordToolCallAudit: async () => undefined,
  loadMcpToolDefs: async () => [],
}));
vi.mock('@/lib/services/managed-office-file-service', async (importOriginal) => {
  const actual = await importOriginal<OfficeFileServiceModule>();
  return {
    ...actual,
    generateManagedOfficeFile: (...args: Parameters<typeof actual.generateManagedOfficeFile>) => {
      return mocks.generate(...args) ?? actual.generateManagedOfficeFile(...args);
    },
  };
});
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<GeneratedFilePersistModule>()),
  persistGeneratedFileBytes: (...args: unknown[]) => mocks.persist(...args),
}));

const { handleLiveVoiceToolCall } = await import('../live-voice-tool-runner');

const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000007';

function voiceDb(): DatabaseAdapter {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('web_conversations')) return [{ is_temporary: false }];
    return [];
  });
  return { query } as unknown as DatabaseAdapter;
}

function createFile(plan: string, args: Record<string, unknown>) {
  return handleLiveVoiceToolCall({
    db: voiceDb(),
    userId: 'user-1',
    organizationId: null,
    conversationId: CONVERSATION_ID,
    modelId: 'voice-backend',
    offeredTools: [MANAGED_OFFICE_FILE_TOOL_NAME],
    killSwitchSubject: {
      userId: 'user-1',
      workspaceId: null,
      role: null,
      plan,
      region: null,
      country: null,
      surface: 'web',
      clientVersion: null,
    },
    call: {
      callId: 'file-1',
      name: MANAGED_OFFICE_FILE_TOOL_NAME,
      arguments: JSON.stringify(args),
      decision: 'approved',
    },
  });
}

describe('a live voice file request on the Free plan', () => {
  beforeEach(() => {
    mocks.persist.mockReset();
    mocks.generate.mockClear();
  });

  it('makes and saves a Word file, as chat does', async () => {
    mocks.persist.mockResolvedValue({
      ok: true,
      file: {
        file_name: 'plan.docx',
        uri: 'agi-file://plan',
        mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        byte_count: 5,
      },
    });

    const result = await createFile('free', {
      format: 'docx',
      filename: 'plan.docx',
      title: 'Plan',
      content: 'hello',
    });

    expect(result).toMatchObject({ status: 'completed', isError: false });
    expect(mocks.persist).toHaveBeenCalledTimes(1);
    expect(mocks.persist).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: 'plan.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        conversationId: CONVERSATION_ID,
      }),
    );
  });

  it('makes a text file', async () => {
    mocks.persist.mockResolvedValue({
      ok: true,
      file: {
        file_name: 'notes.txt',
        uri: 'agi-file://notes',
        mime_type: 'text/plain',
        byte_count: 5,
      },
    });

    const result = await createFile('free', {
      format: 'txt',
      filename: 'notes.txt',
      content: 'hello',
    });

    expect(result).toMatchObject({ status: 'completed', isError: false });
    expect(mocks.persist).toHaveBeenCalledTimes(1);
  });

  it('reports a request the generator refuses as an error and saves nothing', async () => {
    const result = await createFile('free', { format: 'docx', filename: 'plan.docx' });

    expect(result).toMatchObject({ status: 'completed', isError: true });
    expect(mocks.persist).not.toHaveBeenCalled();
  });
});

describe('a live voice workbook whose formulas calculate on open', () => {
  it('tells the model the same notice the chat tool result carries', async () => {
    const notice = 'The workbook is ready. The formulas in C2 are kept as formulas.';
    mocks.generate.mockReturnValueOnce(
      Promise.resolve({
        ok: true,
        data: Buffer.from('xlsx'),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: 'totals.xlsx',
        verification: { recalculation: 'on_open' },
        notice,
      }),
    );
    mocks.persist.mockResolvedValue({
      ok: true,
      file: { file_name: 'totals.xlsx', uri: 'agi-file://totals', mime_type: 'x', byte_count: 4 },
    });

    const result = await createFile('premium', { format: 'xlsx', filename: 'totals.xlsx' });

    expect(JSON.parse(String((result as { output: unknown }).output))).toMatchObject({ notice });
  });
});
