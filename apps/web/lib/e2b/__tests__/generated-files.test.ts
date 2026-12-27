import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MAX_ATTACHED_SANDBOX_FILES, type E2BExecutor, type SandboxFileEntry } from '../types';

vi.mock('server-only', () => ({}));

const { mockStoreMedia, mockStorePagePreviewObject, mockInsertMediaAsset, mockIsConfigured } =
  vi.hoisted(() => ({
    mockStoreMedia: vi.fn(),
    mockStorePagePreviewObject: vi.fn(),
    mockInsertMediaAsset: vi.fn(),
    mockIsConfigured: vi.fn(),
  }));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/server/media-storage', () => ({
  storeMedia: (...args: unknown[]) => mockStoreMedia(...args),
  storePagePreviewObject: (...args: unknown[]) => mockStorePagePreviewObject(...args),
  deleteStoredMedia: vi.fn(),
  isGeneratedMediaStorageConfigured: () => mockIsConfigured(),
}));

vi.mock('@/lib/services/infrastructure-cost', async (importOriginal) => ({
  ...(await importOriginal<LibServicesInfrastructureCostModule>()),
  recordGeneratedArtifactBytes: vi.fn(),
}));

vi.mock('@/lib/server/media-assets', () => ({
  insertMediaAsset: (...args: unknown[]) => mockInsertMediaAsset(...args),
}));

import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { PAGE_PREVIEW_LIMITS } from '@/lib/server/page-preview-limits';
import { createRenderPageBudget, renderWorkspacePages } from '../page-render';
import { snapshotSandboxFiles, harvestGeneratedFiles } from '../generated-files';
import { e2bExecutionToolDefs, EXECUTE_CODE_TOOL } from '../execution-tools';
type LibServicesInfrastructureCostModule = typeof import('@/lib/services/infrastructure-cost');

function makeExecutor(tree: Record<string, SandboxFileEntry[]>): E2BExecutor {
  return {
    runCode: vi.fn(),
    writeFile: vi.fn(),
    createFolder: vi.fn(),
    dispose: vi.fn(),
    listFiles: vi.fn(async (path: string) => tree[path] ?? []),
    readFileBytes: vi.fn(async () => new Uint8Array([1, 2, 3])),
  };
}

const file = (path: string, byteSize: number): SandboxFileEntry => ({
  path,
  name: path.split('/').pop()!,
  isDir: false,
  byteSize,
});

const dir = (path: string): SandboxFileEntry => ({
  path,
  name: path.split('/').pop()!,
  isDir: true,
  byteSize: 0,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockIsConfigured.mockReturnValue(true);
  mockStoreMedia.mockImplementation(async (p: { data: Buffer }) => ({
    url: 'private-media/file/owner/f',
    pathname: 'private-media/file/owner/f',
    byteSize: p.data.byteLength,
  }));
  mockInsertMediaAsset.mockResolvedValue('asset-1');
  mockStorePagePreviewObject.mockImplementation(async (p: { data: Buffer }) => ({
    pathname: 'private-media/file/owner/f.pages',
    byteSize: p.data.byteLength,
  }));
});

describe('snapshotSandboxFiles + harvestGeneratedFiles', () => {
  it('emits only files created after the baseline, with durable URLs', async () => {
    const before = { '/home/user': [file('/home/user/old.txt', 10)] };
    const executor = makeExecutor(before);
    const baseline = await snapshotSandboxFiles(executor);

    const after = {
      '/home/user': [file('/home/user/old.txt', 10), file('/home/user/report.pdf', 2048)],
    };
    (executor.listFiles as ReturnType<typeof vi.fn>).mockImplementation(
      async (path: string) => (after as Record<string, SandboxFileEntry[]>)[path] ?? [],
    );

    const { files, failedCount } = await harvestGeneratedFiles({
      executor,
      baseline,
      userId: 'u1',
      organizationId: null,
    });

    expect(failedCount).toBe(0);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      file_name: 'report.pdf',
      mime_type: 'application/pdf',
      kind: 'pdf',
      uri: '/api/files/asset-1',
      id: 'asset-1',
    });
    expect(files[0]!.checksum_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('re-emits a baseline file whose size changed (model overwrote it)', async () => {
    const executor = makeExecutor({ '/home/user': [file('/home/user/data.csv', 10)] });
    const baseline = await snapshotSandboxFiles(executor);
    (executor.listFiles as ReturnType<typeof vi.fn>).mockResolvedValue([
      file('/home/user/data.csv', 999),
    ]);

    const { files } = await harvestGeneratedFiles({
      executor,
      baseline,
      userId: 'u1',
      organizationId: null,
    });
    expect(files.map((f) => f.file_name)).toEqual(['data.csv']);
  });

  it('preserves an overwritten same-size plot when its modification time changes', async () => {
    const executor = makeExecutor({
      '/home/user': [{ ...file('/home/user/chart.png', 100), modifiedAt: '2026-10-30T12:00:00Z' }],
    });
    const baseline = await snapshotSandboxFiles(executor);
    (executor.listFiles as ReturnType<typeof vi.fn>).mockResolvedValue([
      { ...file('/home/user/chart.png', 100), modifiedAt: '2026-10-30T12:00:01Z' },
    ]);
    const { files } = await harvestGeneratedFiles({
      executor,
      baseline,
      userId: 'u1',
      organizationId: null,
    });
    expect(files.map((entry) => entry.file_name)).toEqual(['chart.png']);
  });

  it('walks subdirectories but skips hidden and package dirs', async () => {
    const executor = makeExecutor({
      '/home/user': [dir('/home/user/out'), dir('/home/user/node_modules')],
      '/home/user/out': [file('/home/user/out/chart.png', 100)],
      '/home/user/node_modules': [file('/home/user/node_modules/x.js', 5)],
    });

    const { files } = await harvestGeneratedFiles({
      executor,
      baseline: new Map(),
      userId: 'u1',
      organizationId: null,
    });
    expect(files.map((f) => f.file_name)).toEqual(['chart.png']);
    expect(files[0]!.kind).toBe('image');
  });

  it('counts changed files as failed when media storage is unconfigured (honest note, never silence)', async () => {
    mockIsConfigured.mockReturnValue(false);
    const executor = makeExecutor({ '/home/user': [file('/home/user/a.txt', 5)] });
    expect(
      await harvestGeneratedFiles({
        executor,
        baseline: new Map(),
        userId: 'u1',
        organizationId: null,
      }),
    ).toEqual({ files: [], failedCount: 1, omitted: [] });
  });

  it('names the files past the limit instead of dropping them silently', async () => {
    const names = Array.from({ length: 12 }, (_, index) => `invoice-${index + 1}.csv`);
    const executor = makeExecutor({
      '/home/user': names.map((name) => file(`/home/user/${name}`, 10)),
    });

    const { files, failedCount, omitted } = await harvestGeneratedFiles({
      executor,
      baseline: new Map(),
      userId: 'u1',
      organizationId: null,
    });

    expect(files.map((f) => f.file_name)).toEqual(names.slice(0, MAX_ATTACHED_SANDBOX_FILES));
    expect(omitted).toEqual(names.slice(MAX_ATTACHED_SANDBOX_FILES));
    expect(failedCount).toBe(0);
  });

  it('tells the model how many files one reply carries', () => {
    const description = e2bExecutionToolDefs().find(
      (tool) => tool.function.name === EXECUTE_CODE_TOOL,
    )?.function.description;
    expect(description).toContain(`${MAX_ATTACHED_SANDBOX_FILES} files`);
  });

  it('returns failedCount 0 when storage is unconfigured but nothing changed', async () => {
    mockIsConfigured.mockReturnValue(false);
    const executor = makeExecutor({ '/home/user': [file('/home/user/a.txt', 5)] });
    const baseline = await snapshotSandboxFiles(executor);
    expect(
      await harvestGeneratedFiles({ executor, baseline, userId: 'u1', organizationId: null }),
    ).toEqual({ files: [], failedCount: 0, omitted: [] });
  });

  it('skips a file whose read fails and still persists the rest', async () => {
    const executor = makeExecutor({
      '/home/user': [file('/home/user/bad.txt', 5), file('/home/user/good.txt', 6)],
    });
    (executor.readFileBytes as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(new Uint8Array([7]));

    const { files, failedCount } = await harvestGeneratedFiles({
      executor,
      baseline: new Map(),
      userId: 'u1',
      organizationId: null,
    });
    expect(files).toHaveLength(1);
    expect(files[0]!.file_name).toBe('good.txt');
    expect(failedCount).toBe(1);
  });
});

describe('page previews at delivery', () => {
  const WORK = '/home/user/.agi-render-abc';
  const FILE_BYTES = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
  const FILE_SHA = createHash('sha256').update(FILE_BYTES).digest('hex');
  let png: Buffer;

  beforeEach(async () => {
    png = await sharp({
      create: { width: 1200, height: 675, channels: 3, background: { r: 20, g: 60, b: 140 } },
    })
      .png()
      .toBuffer();
  });

  function renderReport(pages: number, sha = FILE_SHA) {
    return {
      pages,
      first: 1,
      last: pages,
      dir: WORK,
      images: Array.from({ length: pages }, (_, index) => `${WORK}/page-${index + 1}.png`),
      sha,
    };
  }

  function sandbox(
    names: string[],
    report: Record<string, unknown> | Error = renderReport(2),
    fileBytes: Uint8Array = FILE_BYTES,
  ) {
    const executor = makeExecutor({
      '/home/user': names.map((name) => file(`/home/user/${name}`, fileBytes.byteLength)),
    });
    const runCommand = vi.fn(async ({ command }: { command: string }) => {
      if (!command.startsWith('python3'))
        return { ok: true, output: '', stdout: '', stderr: '', exitCode: 0 };
      if (report instanceof Error) throw report;
      return {
        ok: true,
        output: '',
        stdout: `${JSON.stringify(report)}\n`,
        stderr: '',
        exitCode: 0,
      };
    });
    executor.runCommand = runCommand;
    executor.readFileBytes = vi.fn(async (path: string) =>
      path.includes('.agi-render-') ? new Uint8Array(png) : fileBytes,
    );
    return { executor, runCommand };
  }

  const harvest = (executor: E2BExecutor) =>
    harvestGeneratedFiles({ executor, baseline: new Map(), userId: 'u1', organizationId: null });
  const renders = (runCommand: ReturnType<typeof vi.fn>) =>
    runCommand.mock.calls.filter(([input]) =>
      (input as { command: string }).command.startsWith('python3'),
    );

  it('renders a delivered document once and stores its pages with the file', async () => {
    const { executor, runCommand } = sandbox(['report.pdf']);

    const { files, failedCount } = await harvest(executor);

    expect(failedCount).toBe(0);
    expect(files).toHaveLength(1);
    expect(renders(runCommand)).toHaveLength(1);
    expect(mockStorePagePreviewObject).toHaveBeenCalledTimes(1);
    const metadata = mockInsertMediaAsset.mock.calls[0]![0].metadata as {
      pagePreviews: { totalPages: number; sourceSha256: string; pages: unknown[] };
    };
    expect(metadata.pagePreviews).toMatchObject({ totalPages: 2, sourceSha256: FILE_SHA });
    expect(metadata.pagePreviews.pages).toHaveLength(2);
    expect(runCommand.mock.calls.at(-1)![0]).toEqual(
      expect.objectContaining({ command: `rm -rf '${WORK}'` }),
    );
  });

  it('asks the renderer for every page up to the cap and a shorter conversion bound than the model gets', async () => {
    const { executor, runCommand } = sandbox(['deck.pdf']);

    await harvest(executor);

    const script = (renders(runCommand)[0]![0] as { command: string }).command.replaceAll(
      `'\\''`,
      `'`,
    );
    expect(script).toContain(`last = min(${PAGE_PREVIEW_LIMITS.maxPages}, pages)`);
    expect(script).toContain(`timeout=${PAGE_PREVIEW_LIMITS.conversionTimeoutSeconds}`);
    expect(script).toContain(`'-scale-to', '${PAGE_PREVIEW_LIMITS.longestSidePx}'`);
  });

  it('does not render a file type that has no page previews', async () => {
    const { executor, runCommand } = sandbox(['data.csv', 'notes.txt']);

    const { files } = await harvest(executor);

    expect(files).toHaveLength(2);
    expect(renders(runCommand)).toHaveLength(0);
    expect(mockStorePagePreviewObject).not.toHaveBeenCalled();
  });

  it('delivers the file without pages when the render fails, and never counts that as a failed file', async () => {
    const { executor } = sandbox(['report.pdf'], new Error('sandbox went away'));

    const { files, failedCount } = await harvest(executor);

    expect(files).toHaveLength(1);
    expect(failedCount).toBe(0);
    expect(mockStorePagePreviewObject).not.toHaveBeenCalled();
    const metadata = mockInsertMediaAsset.mock.calls[0]![0].metadata as Record<string, unknown>;
    expect(metadata).not.toHaveProperty('pagePreviews');
  });

  it('stores no pages when what was rendered is not the file that was read', async () => {
    const { executor } = sandbox(['report.pdf'], renderReport(2, 'b'.repeat(64)));

    const { files } = await harvest(executor);

    expect(files).toHaveLength(1);
    expect(mockStorePagePreviewObject).not.toHaveBeenCalled();
  });

  it('stores no pages when LibreOffice reports a failure', async () => {
    const { executor } = sandbox(['report.pdf'], { error: 'convert', dir: WORK });

    const { files } = await harvest(executor);

    expect(files).toHaveLength(1);
    expect(mockStorePagePreviewObject).not.toHaveBeenCalled();
  });

  it('renders at most the configured number of files in one turn', async () => {
    const names = ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'];
    const { executor, runCommand } = sandbox(names);

    const { files } = await harvest(executor);

    expect(files).toHaveLength(names.length);
    expect(renders(runCommand)).toHaveLength(PAGE_PREVIEW_LIMITS.filesPerTurn);
  });

  it('reuses the pages the model already looked at when they show these exact bytes', async () => {
    const { executor, runCommand } = sandbox(['report.pdf']);
    const looked = await renderWorkspacePages(
      executor,
      { path: 'report.pdf' },
      createRenderPageBudget(),
    );
    expect(looked.ok).toBe(true);
    expect(renders(runCommand)).toHaveLength(1);

    const { files } = await harvest(executor);

    expect(files).toHaveLength(1);
    expect(renders(runCommand)).toHaveLength(1);
    expect(mockStorePagePreviewObject).toHaveBeenCalledTimes(1);
  });

  it('renders again when the model only saw part of the file', async () => {
    const { executor, runCommand } = sandbox(['report.pdf'], {
      ...renderReport(1),
      pages: 2,
    });
    await renderWorkspacePages(executor, { path: 'report.pdf' }, createRenderPageBudget());

    await harvest(executor);

    expect(renders(runCommand)).toHaveLength(2);
  });

  it('renders again when the file changed after the model looked at it', async () => {
    const { executor, runCommand } = sandbox(['report.pdf'], renderReport(2, 'c'.repeat(64)));
    await renderWorkspacePages(executor, { path: 'report.pdf' }, createRenderPageBudget());

    await harvest(executor);

    expect(renders(runCommand)).toHaveLength(2);
  });
});
