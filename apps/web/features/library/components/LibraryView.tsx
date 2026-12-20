'use client';

import { useCallback, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from '@/lib/identity/client';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Button } from '@agiworkforce/ui';
import { Lock } from 'lucide-react';
import { publishArtifact } from '@agiworkforce/artifacts';
import {
  LibraryView as SharedLibraryView,
  isLibraryTab,
  artifactTypeForLibraryItem,
  generatedFileFromLibraryItem,
  type LibraryFolder,
  type LibraryTransport,
  type SurfaceFilter,
} from '@agiworkforce/unified-chat';
import type { LibraryItem } from '@agiworkforce/cloud-contracts';
import { inAppPath, isFreeOfChargePlanTier } from '@agiworkforce/types';
import { getCsrfToken } from '@/lib/client/csrf';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { exportDocument } from '@features/chat/services/document-export-service';
import { uploadChatAttachments } from '@features/chat/services/chat-attachment-upload';
import { CONTENT_OVERLAY_ROOT_ID } from '@shared/components/layout/WebAppShell';
import { downloadInWindow } from '@features/desktop-host/lib/in-window-download';
import { createWebCloudPublisher } from '@features/chat/components/artifacts/publishArtifactClient';
import { uploadProjectKnowledgeFile } from '@features/projects/services/project-knowledge-upload';
import { NEW_CHAT_PATH } from '@features/chat/lib/new-chat-entry';
import { buildWorkObjective } from '@features/work/launch';
import {
  readLibraryItemFile,
  stageLibraryItemForImageRemix,
  stageLibraryItemForNewChat,
} from '../lib/library-chat-handoff';

export { iconKindFor, generatedFileFromLibraryItem } from '@agiworkforce/unified-chat';

const PROJECTS_PATH = '/chat/projects';
const PROJECT_LIST_ENDPOINT = '/api/projects';
const MEDIA_JOBS_ENDPOINT = '/api/media/jobs';
const IMAGE_CANCEL_ENDPOINT = '/api/media/image/cancel';
const IMAGE_RETRY_ENDPOINT = '/api/media/image/retry';
const VIDEO_CANCEL_ENDPOINT = '/api/media/video/cancel';

function fetchLibraryFile(uri: string, refusal: string): Promise<Response> {
  const path = inAppPath(uri);
  if (!path) return Promise.reject(new Error(refusal));
  return fetch(path, { credentials: 'same-origin' });
}

function publishableArtifactShape(item: LibraryItem): { type: string; language?: string } {
  const type = artifactTypeForLibraryItem(item);
  if (type === 'markdown') return { type: 'document', language: 'markdown' };
  if (type === 'json') return { type: 'code', language: 'json' };
  return { type };
}

async function shareLibraryArtifact(item: LibraryItem, refusal: string): Promise<void> {
  const response = await fetchLibraryFile(item.uri, refusal);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await publishArtifact({
    artifact: {
      id: item.id,
      title: item.file_name,
      content: await response.text(),
      ...publishableArtifactShape(item),
    },
    privacyMode: 'managed',
    surface: 'web',
    originPrivacyMode: generatedFileFromLibraryItem(item).privacyMode,
    cloudPublisher: createWebCloudPublisher(),
  });
  if (result.kind === 'unavailable') throw new Error(result.reason);
  if (result.kind !== 'cloud') throw new Error('This artifact cannot be shared from the library.');
  try {
    await navigator.clipboard.writeText(result.shareUrl);
    toast.success('Link copied');
  } catch {
    toast.success('Link created', { description: result.shareUrl });
  }
}

function surfaceFromParam(value: string | null): SurfaceFilter {
  return value === 'artifact' || value === 'file' ? value : 'all';
}

interface ProjectListRow {
  id?: unknown;
  name?: unknown;
  updatedAt?: unknown;
  conversationCount?: unknown;
  isArchived?: unknown;
}

function foldersFromProjectList(body: unknown): LibraryFolder[] {
  const rows = (body as { projects?: unknown }).projects;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: ProjectListRow) => {
    const id = typeof row.id === 'string' ? row.id : '';
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!id || !name || row.isArchived === true) return [];
    return [
      {
        id,
        name,
        updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : '',
        itemCount: typeof row.conversationCount === 'number' ? row.conversationCount : null,
      },
    ];
  });
}

export const LIBRARY_ITEM_QUERY_PARAM = 'item';
export const LIBRARY_QUERY_PARAM = 'q';

const SIGN_IN_PATH = `/login?redirectTo=${encodeURIComponent('/chat/library')}`;

/**
 * Signed out the library has nothing to list, and the shared view's empty state
 * would read as "you have no files" rather than "sign in to see them".
 */
function LibrarySignInRequired() {
  return (
    <div
      data-testid="library-signed-out"
      className="mx-auto flex w-full max-w-5xl flex-col items-center gap-3 py-24 text-center"
    >
      <Lock className="h-6 w-6 text-[var(--chat-text-muted)]" aria-hidden />
      <h1 className="text-h3 text-[var(--chat-text-primary)]">Sign in to see your library</h1>
      <p className="max-w-sm text-sm text-[var(--chat-text-muted)]">
        Your files and artifacts are safe. Sign in to see them.
      </p>
      <Button size="sm" asChild>
        <a href={SIGN_IN_PATH}>Sign in</a>
      </Button>
    </div>
  );
}

export function LibraryView() {
  const { t } = useTranslation('chat');
  const unsafeFileAddress = t(
    'library.unsafeFileAddress',
    'This file is saved at an address the library cannot open.',
  );
  const { isLoaded, isSignedIn } = useSession();
  // The effective plan from /api/me. Until it has loaded, or when it failed, the plan is
  // unknown and counts as Free so the paid storage line stays hidden rather than shown wrongly.
  const isFreePlan = useBillingStore((state) =>
    state.subscription === null ? true : isFreeOfChargePlanTier(state.subscription.tier),
  );
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSurface = surfaceFromParam(searchParams?.get('surface') ?? null);
  const tabParam = searchParams?.get('tab') ?? null;
  const initialTab = isLibraryTab(tabParam) ? tabParam : null;
  const initialItemId = searchParams?.get(LIBRARY_ITEM_QUERY_PARAM) ?? null;
  const initialQuery = searchParams?.get(LIBRARY_QUERY_PARAM) ?? '';

  const openFolder = useCallback(
    (folder: LibraryFolder) => router.push(`${PROJECTS_PATH}/${encodeURIComponent(folder.id)}`),
    [router],
  );

  const createFolder = useCallback(() => router.push(PROJECTS_PATH), [router]);

  const transport = useMemo<LibraryTransport>(
    () => ({
      isAuthReady: isLoaded,
      isSignedIn: Boolean(isSignedIn),
      listPage: (params) =>
        fetch(`/api/library?${params.toString()}`, { credentials: 'same-origin' }),
      fetchAsset: (uri) => fetchLibraryFile(uri, unsafeFileAddress),
      inAppAssetsOnly: true,
      downloadInBrowser: (uri) => {
        const path = inAppPath(uri);
        if (!path) {
          toast.error(unsafeFileAddress);
          return;
        }
        downloadInWindow(path);
      },
      inlinePreviewUri: (uri) => uri,
      textPreviewUri: (uri) => `${uri}/text`,
      listFolders: async () => {
        const folders: LibraryFolder[] = [];
        let cursor: string | null = null;
        do {
          const query = new URLSearchParams({ limit: '100' });
          if (cursor) query.set('cursor', cursor);
          const response = await fetch(`${PROJECT_LIST_ENDPOINT}?${query.toString()}`, {
            credentials: 'same-origin',
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const body = (await response.json()) as { hasMore?: unknown; nextCursor?: unknown };
          folders.push(...foldersFromProjectList(body));
          cursor =
            body.hasMore === true && typeof body.nextCursor === 'string' ? body.nextCursor : null;
        } while (cursor);
        return folders;
      },
      openFolder,
      createFolder,
      uploadFiles: async (files) => {
        await uploadChatAttachments(files, { declineLargeFiles: true });
      },
      deleteItem: async (id) => {
        const csrf = await getCsrfToken();
        return fetch(`/api/media?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { 'x-csrf-token': csrf },
        });
      },
      permanentlyDeleteItem: async (id) => {
        const csrf = await getCsrfToken();
        return fetch(`/api/media?id=${encodeURIComponent(id)}&permanent=true`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { 'x-csrf-token': csrf },
        });
      },
      restoreItem: async (id) => {
        const csrf = await getCsrfToken();
        return fetch(`/api/media?id=${encodeURIComponent(id)}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'x-csrf-token': csrf },
        });
      },
      openPreview: (uri) => {
        const path = inAppPath(uri);
        if (!path) {
          toast.error(unsafeFileAddress);
          return;
        }
        window.open(path, '_blank', 'noopener,noreferrer');
      },
      askAboutFile: (item, message) => {
        void stageLibraryItemForNewChat(item, { workMode: 'chat', draft: message }).then(
          () => router.push(NEW_CHAT_PATH),
          () => toast.error('That file could not be attached. Download it and attach it instead.'),
        );
      },
      openConversation: (conversationId) =>
        router.push(`/chat/${encodeURIComponent(conversationId)}`),
      addToChat: async (item) => {
        await stageLibraryItemForNewChat(item, { workMode: 'chat' });
        router.push(NEW_CHAT_PATH);
      },
      addToWork: async (item) => {
        await stageLibraryItemForNewChat(item, {
          workMode: 'agiwork',
          draft: buildWorkObjective({
            source: { entryPoint: 'file', title: item.file_name, reference: item.id },
          }),
        });
        router.push(NEW_CHAT_PATH);
      },
      remixItem: async (item) => {
        await stageLibraryItemForImageRemix(item);
        router.push(NEW_CHAT_PATH);
      },
      addToProject: async (item, folder) => {
        await uploadProjectKnowledgeFile({
          projectId: folder.id,
          file: await readLibraryItemFile(item),
        });
        toast.success(`Added to ${folder.name}`);
      },
      shareArtifact: (item) => shareLibraryArtifact(item, unsafeFileAddress),
      mediaJobs: {
        listMediaJobs: () => fetch(MEDIA_JOBS_ENDPOINT, { credentials: 'same-origin' }),
        cancelMediaJob: async (job) => {
          const csrf = await getCsrfToken();
          return fetch(job.kind === 'video' ? VIDEO_CANCEL_ENDPOINT : IMAGE_CANCEL_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
            body: JSON.stringify(job.kind === 'video' ? { task_id: job.id } : { job_id: job.id }),
          });
        },
        retryMediaJob: async (job) => {
          const csrf = await getCsrfToken();
          return fetch(IMAGE_RETRY_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
            body: JSON.stringify({ job_id: job.id }),
          });
        },
        openConversation: (conversationId) =>
          router.push(`/chat/${encodeURIComponent(conversationId)}`),
      },
      // 'excel' is deliberately absent: this export converts document text, and
      // only PDF and DOCX are built from it. Workbooks are made server side by
      // the office file tool and download as that file, so an Excel choice here
      // would fail after the user picks it.
      nativeExportFormats: ['pdf', 'word'] as const,
      exportNative: (format, _artifactId, content, title) =>
        exportDocument(content, format === 'word' ? 'docx' : 'pdf', title || 'artifact', {
          title: title || 'Artifact',
        }),
    }),
    [isLoaded, isSignedIn, openFolder, createFolder, router, unsafeFileAddress],
  );

  if (isLoaded && !isSignedIn) return <LibrarySignInRequired />;

  return (
    <SharedLibraryView
      transport={transport}
      initialSurface={initialSurface}
      initialTab={initialTab}
      initialItemId={initialItemId}
      initialQuery={initialQuery}
      overlayContainerId={CONTENT_OVERLAY_ROOT_ID}
      isFreePlan={isFreePlan}
    />
  );
}
