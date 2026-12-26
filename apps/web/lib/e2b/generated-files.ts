import 'server-only';

import { logger } from '@/lib/logger';
import {
  persistGeneratedFileBytes,
  MAX_GENERATED_FILE_BYTES,
  type GeneratedFileWire,
} from '@/lib/server/generated-file-persist';
import { isGeneratedMediaStorageConfigured } from '@/lib/server/media-storage';
import { FILE_PAGE_PREVIEW_MIME_TYPES } from '@agiworkforce/cloud-contracts';
import { PAGE_PREVIEW_LIMITS } from '@/lib/server/page-preview-limits';
import { buildPagePreviews, type BuiltPagePreviews } from '@/lib/server/page-previews';
import { renderDeliveryPages } from './page-render';
import { MAX_ATTACHED_SANDBOX_FILES, type E2BExecutor, type SandboxFileEntry } from './types';

export type { GeneratedFileWire };

const WORKSPACE_ROOT = '/home/user';
const MAX_LIST_DEPTH = 3;
const IGNORED_DIR_NAMES = new Set([
  'node_modules',
  '__pycache__',
  '.cache',
  '.config',
  '.local',
  '.ipython',
  '.npm',
]);

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  csv: 'text/csv',
  json: 'application/json',
  txt: 'text/plain',
  md: 'text/markdown',
  html: 'text/html',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  py: 'text/x-python',
  js: 'text/javascript',
  ts: 'text/typescript',
};

export type SandboxSnapshot = Map<string, { byteSize: number; modifiedAt?: string }>;

function mimeFor(fileName: string): string {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

async function listWorkspace(executor: E2BExecutor): Promise<SandboxFileEntry[]> {
  if (!executor.listFiles) return [];
  const out: SandboxFileEntry[] = [];
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > MAX_LIST_DEPTH) return;
    const entries = await executor.listFiles!(dir);
    if (!entries) return;
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      if (e.isDir) {
        if (!IGNORED_DIR_NAMES.has(e.name)) await walk(e.path, depth + 1);
      } else {
        out.push(e);
      }
    }
  }
  await walk(WORKSPACE_ROOT, 0);
  return out;
}

export async function snapshotSandboxFiles(executor: E2BExecutor): Promise<SandboxSnapshot> {
  const snapshot: SandboxSnapshot = new Map();
  try {
    for (const f of await listWorkspace(executor))
      snapshot.set(f.path, {
        byteSize: f.byteSize,
        ...(f.modifiedAt ? { modifiedAt: f.modifiedAt } : {}),
      });
  } catch (err) {
    logger.warn({ err }, '[e2b] baseline snapshot failed; proceeding with empty baseline');
  }
  return snapshot;
}

interface PreviewBudget {
  files: number;
  deadline: number;
}

async function pagePreviewsFor(
  executor: E2BExecutor,
  file: SandboxFileEntry,
  bytes: Uint8Array,
  budget: PreviewBudget,
): Promise<BuiltPagePreviews | undefined> {
  if (!FILE_PAGE_PREVIEW_MIME_TYPES.includes(mimeFor(file.name))) return undefined;
  const remainingMs = budget.deadline - Date.now();
  if (budget.files < 1 || remainingMs < 1) return undefined;
  budget.files -= 1;
  const started = Date.now();
  try {
    const delivery = await renderDeliveryPages(
      executor,
      file.path,
      bytes,
      AbortSignal.timeout(remainingMs),
    );
    if (!delivery) return undefined;
    const built = await buildPagePreviews({
      pages: delivery.pages,
      totalPages: delivery.totalPages,
      sourceSha256: delivery.sha256,
    });
    logger.info(
      {
        path: file.path,
        pages: delivery.pages.length,
        totalPages: delivery.totalPages,
        reused: delivery.reused,
        stored: built !== null,
        durationMs: Date.now() - started,
      },
      '[e2b] page previews prepared for a generated file',
    );
    return built ?? undefined;
  } catch (err) {
    logger.warn(
      { err, path: file.path, durationMs: Date.now() - started },
      '[e2b] page previews failed; the file is delivered without them',
    );
    return undefined;
  }
}

export interface HarvestResult {
  files: GeneratedFileWire[];
  failedCount: number;
  /** Names of the files past the per-reply limit; they stay in the sandbox only. */
  omitted: string[];
}

export async function harvestGeneratedFiles(params: {
  executor: E2BExecutor;
  baseline: SandboxSnapshot;
  userId: string;
  organizationId: string | null;
  model?: string;
  prompt?: string;
  conversationId?: string;
}): Promise<HarvestResult> {
  const { executor, baseline, userId, organizationId, model, prompt, conversationId } = params;
  const canPersist = Boolean(executor.readFileBytes) && isGeneratedMediaStorageConfigured();

  let files: SandboxFileEntry[];
  try {
    files = await listWorkspace(executor);
  } catch (err) {
    logger.warn({ err }, '[e2b] harvest listing failed');
    return { files: [], failedCount: 0, omitted: [] };
  }

  const changed = files.filter((file) => {
    const previous = baseline.get(file.path);
    return (
      !previous || previous.byteSize !== file.byteSize || previous.modifiedAt !== file.modifiedAt
    );
  });
  if (changed.length === 0) return { files: [], failedCount: 0, omitted: [] };
  if (!canPersist) {
    logger.warn(
      { changed: changed.length, storageConfigured: isGeneratedMediaStorageConfigured() },
      '[e2b] generated files present but persistence unavailable; surfacing honest failure note',
    );
    return { files: [], failedCount: changed.length, omitted: [] };
  }
  const omitted = changed.slice(MAX_ATTACHED_SANDBOX_FILES).map((file) => file.name);
  if (omitted.length > 0) {
    logger.warn(
      { total: changed.length, kept: MAX_ATTACHED_SANDBOX_FILES },
      '[e2b] harvest capped: extra generated files are named, not attached',
    );
  }

  const out: GeneratedFileWire[] = [];
  let failedCount = 0;
  const previewBudget: PreviewBudget = {
    files: PAGE_PREVIEW_LIMITS.filesPerTurn,
    deadline: Date.now() + PAGE_PREVIEW_LIMITS.turnDeadlineMs,
  };
  for (const f of changed.slice(0, MAX_ATTACHED_SANDBOX_FILES)) {
    if (f.byteSize > MAX_GENERATED_FILE_BYTES) {
      logger.warn({ path: f.path, size: f.byteSize }, '[e2b] harvest skipped: file too large');
      failedCount += 1;
      continue;
    }
    try {
      const bytes = await executor.readFileBytes!(f.path);
      if (!bytes) {
        failedCount += 1;
        continue;
      }
      const pagePreviews = await pagePreviewsFor(executor, f, bytes, previewBudget);
      const outcome = await persistGeneratedFileBytes({
        userId,
        organizationId,
        data: Buffer.from(bytes),
        mimeType: mimeFor(f.name),
        filename: f.name,
        provider: 'e2b',
        origin: 'e2b-execution',
        model,
        prompt,
        ...(conversationId ? { conversationId } : {}),
        extraMetadata: { sandboxPath: f.path },
        ...(pagePreviews ? { pagePreviews } : {}),
      });
      if (outcome.ok) {
        out.push(outcome.file);
      } else {
        failedCount += 1;
      }
    } catch (err) {
      logger.warn({ err, path: f.path }, '[e2b] harvest failed for file; skipping');
      failedCount += 1;
    }
  }
  return { files: out, failedCount, omitted };
}
