import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const persistGeneratedFileBytes = vi.hoisted(() => vi.fn());
const saveResearchReport = vi.hoisted(() => vi.fn());
const libraryQuery = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/generated-file-persist', () => ({ persistGeneratedFileBytes }));
vi.mock('@/lib/services/research-report-service', () => ({ saveResearchReport }));
vi.mock('@/lib/services/agent-notification-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  notifyResearchReportSettled: vi.fn(async () => undefined),
}));

import { DEFAULT_RESEARCH_DELIVERABLE } from '@agiworkforce/types';
import { buildResearchRunOptions, type ResearchRunContext } from '../research-run-options';

const CONTEXT = {
  processed: {
    requestId: 'req-1',
    conversationId: 'conv-1',
    organizationId: null,
    provider: 'anthropic',
    chatRequest: { model: 'a-model' },
  },
  userId: 'user-1',
  runId: 'run-1',
  db: { query: libraryQuery },
  connectorIds: [],
  fileSources: [],
  connectorPermissions: {},
  onReportStored: vi.fn(),
} as unknown as ResearchRunContext;

function store(saveToLibrary: boolean, status: 'completed' | 'interrupted' = 'completed') {
  const report = {
    query: 'Which Node line is current?',
    title: 'Node.js release status',
    summary: '',
    content: 'Node 24 is LTS.',
    citations: [],
    status,
    sourcesConsulted: 1,
    deliverable: { ...DEFAULT_RESEARCH_DELIVERABLE, saveToLibrary },
    sourceSelection: { files: false, allowDomains: [], denyDomains: [], connectors: [] },
  };
  saveResearchReport.mockResolvedValue({ ...report, id: 'report-1' });
  const persist = buildResearchRunOptions(CONTEXT).persistReport!;
  return persist(report as unknown as Parameters<typeof persist>[0]);
}

describe('a report the plan asked to keep in the library', () => {
  beforeEach(() => {
    persistGeneratedFileBytes.mockReset().mockResolvedValue({ ok: true, file: { id: 'file-1' } });
    libraryQuery.mockReset().mockResolvedValue([]);
  });

  it('is filed there when the run finishes', async () => {
    await store(true);
    expect(persistGeneratedFileBytes).toHaveBeenCalledTimes(1);
    const [file] = persistGeneratedFileBytes.mock.calls[0]!;
    expect(file).toMatchObject({
      userId: 'user-1',
      filename: 'node-js-release-status.md',
      mimeType: 'text/markdown',
    });
    expect(String(file.data)).toContain('Node 24 is LTS.');
  });

  it('is not filed when nobody asked, or when the run did not finish', async () => {
    await store(false);
    await store(true, 'interrupted');
    expect(persistGeneratedFileBytes).not.toHaveBeenCalled();
  });

  it('is filed once, also when the run stores its report again', async () => {
    await store(true);
    expect(persistGeneratedFileBytes.mock.calls[0]![0]).toMatchObject({
      extraMetadata: { researchReportId: 'report-1' },
    });
    libraryQuery.mockResolvedValue([{ id: 'file-1', report_id: 'report-1' }]);
    await store(true);
    expect(persistGeneratedFileBytes).toHaveBeenCalledTimes(1);
  });

  it('is still a stored report when the library cannot be read', async () => {
    libraryQuery.mockRejectedValue(new Error('timed out'));
    await expect(store(true)).resolves.toMatchObject({ id: 'report-1' });
  });

  it('is still a stored report when the library cannot take it', async () => {
    persistGeneratedFileBytes.mockResolvedValue({ ok: false, reason: 'storage_error' });
    await expect(store(true)).resolves.toMatchObject({ id: 'report-1' });
  });
});
