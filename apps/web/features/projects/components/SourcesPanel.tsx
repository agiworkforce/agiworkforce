'use client';

import { useEffect, useRef, useState, useMemo } from 'react';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  connectorsReleased,
  type ProjectKnowledgeFile,
} from '@agiworkforce/types';
import {
  FileIcon,
  FileImage,
  FileJson,
  FileText,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConfirmAction, translateUiPlural } from '@agiworkforce/ui';
import { FilePreviewModal } from './FilePreviewModal';
import {
  INDEX_POLL_INTERVAL_MS,
  KnowledgeIndexStatus,
  MAX_INDEX_POLLS,
  RETRY_INDEX_OWNER_ONLY_NOTE,
  isIndexInProgress,
} from './KnowledgeIndexStatus';
import { AddSourcesModal } from './AddSourcesModal';
import {
  listProjectKnowledgeFiles,
  reindexProjectKnowledgeFile,
  removeProjectKnowledgeFile,
  uploadProjectKnowledgeFile,
} from '../services/project-knowledge-upload';
import { listRefreshableSources, refreshProjectSource } from '../services/project-source-origins';
import { freeFileName } from '@/lib/free-file-name';
import { toUserMessage } from '@/lib/user-error-message';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { beginActiveUpload } from '@/features/workspaces/lib/active-uploads';
import { fetchGoogleDrivePickerConfig, pickGoogleDriveFiles } from '../lib/google-drive-picker';
import { restoreRemovedFile } from '../lib/restore-removed-file';
import { uploadEach } from '../lib/upload-each';
import { formatFileSize } from '../lib/format-file-size';
import type { ProjectSourceAccess } from '../lib/project-source-access';

type SortOrder = 'newest' | 'oldest';

type LoadState = 'loading' | 'loaded' | 'error';

const SOURCES_LOAD_TIMEOUT_MS = 15_000;

const GOOGLE_DRIVE_CONNECT_CODES: ReadonlySet<string> = new Set([
  'google_drive_not_connected',
  'google_drive_reconnect_required',
]);

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out loading sources.')), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

type UploadState =
  | { status: 'idle' }
  | { status: 'uploading'; fileName: string; progress: number }
  | { status: 'error'; message: string };

function FileKindIcon({ mimeType }: { mimeType: string }) {
  if (mimeType.startsWith('image/')) return <FileImage size={16} aria-hidden />;
  if (mimeType === 'application/json') return <FileJson size={16} aria-hidden />;
  if (mimeType === 'application/pdf' || mimeType.startsWith('text/')) {
    return <FileText size={16} aria-hidden />;
  }
  return <FileIcon size={16} aria-hidden />;
}

interface Props {
  projectId: string;
  /**
   * The caller's role on the project. Members read a shared project's files
   * (0090); the owner and Can edit members upload and delete them (0217,
   * `selectWritableProject`). Retrying an index stays with the owner, whose
   * retrieval rows it resets, and Google Drive is refused on any shared project
   * so each person reads Drive with their own access.
   */
  access?: ProjectSourceAccess;
}

export function SourcesPanel({ projectId, access = 'owner' }: Props) {
  const readOnly = access === 'viewer';
  const isOwner = access === 'owner';
  const [files, setFiles] = useState<ProjectKnowledgeFile[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [uploadState, setUploadState] = useState<UploadState>({ status: 'idle' });
  const [previewFile, setPreviewFile] = useState<ProjectKnowledgeFile | null>(null);
  const [previewPage, setPreviewPage] = useState<number | undefined>(undefined);
  const [addSourcesOpen, setAddSourcesOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [retryToken, setRetryToken] = useState(0);
  const [query, setQuery] = useState('');
  const [refreshable, setRefreshable] = useState<ReadonlySet<string>>(() => new Set());
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [retryingIndexFileId, setRetryingIndexFileId] = useState<string | null>(null);
  const indexPollsRef = useRef(0);
  const { confirm, dialog: confirmDialog } = useConfirmAction();

  const filesRef = useRef(files);
  const projectIdRef = useRef(projectId);
  useEffect(() => {
    filesRef.current = files;
    projectIdRef.current = projectId;
  }, [files, projectId]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const citedPreviewOpened = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    indexPollsRef.current = 0;
    withTimeout(listProjectKnowledgeFiles(projectId), SOURCES_LOAD_TIMEOUT_MS)
      .then((loadedFiles) => {
        if (cancelled) return;
        setFiles(loadedFiles);
        setLoadState('loaded');
        void listRefreshableSources(projectId).then((ids) => {
          if (!cancelled) setRefreshable(ids);
        });
      })
      .catch(() => {
        if (!cancelled) setLoadState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, retryToken]);

  const indexingInProgress = files.some(isIndexInProgress);
  useEffect(() => {
    if (loadState !== 'loaded' || !indexingInProgress) return;
    if (indexPollsRef.current >= MAX_INDEX_POLLS) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      indexPollsRef.current += 1;
      listProjectKnowledgeFiles(projectId)
        .then((latest) => {
          if (cancelled) return;
          const latestById = new Map(latest.map((entry) => [entry.id, entry]));
          setFiles((current) =>
            current.map((entry) => {
              const fresh = latestById.get(entry.id);
              return fresh ? { ...entry, indexing: fresh.indexing } : entry;
            }),
          );
        })
        .catch(() => undefined);
    }, INDEX_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [indexingInProgress, files, loadState, projectId]);

  // A project-file citation chip in a chat links here with the file it cited and
  // the page it cited, read from the URL rather than through `useSearchParams`,
  // which would opt the whole project page into client rendering for a
  // parameter only this panel ever looks at. Opened once: the list changes
  // again on every upload and delete, and re-reading the link there reopened a
  // preview the reader had already closed.
  useEffect(() => {
    if (citedPreviewOpened.current || loadState !== 'loaded' || typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const citedFileId = params.get('knowledgeFile');
    const cited = citedFileId ? files.find((file) => file.id === citedFileId) : undefined;
    if (!cited) return;
    citedPreviewOpened.current = true;
    const citedPage = Number(params.get('page'));
    setPreviewFile(cited);
    setPreviewPage(Number.isFinite(citedPage) && citedPage > 0 ? citedPage : undefined);
  }, [files, loadState]);

  async function handleRefresh(file: ProjectKnowledgeFile) {
    setRefreshing(file.id);
    try {
      const result = await refreshProjectSource(projectId, file.id);
      if (result.status === 'unchanged') {
        toast.message(`${file.fileName} is already up to date`);
      } else {
        toast.success(`${file.fileName} was updated from Google Drive`);
        setRetryToken((token) => token + 1);
      }
    } catch (error) {
      toast.error(toUserMessage(error, `${file.fileName} could not be refreshed`));
    } finally {
      setRefreshing(null);
    }
  }

  async function handleRetryIndexing(file: ProjectKnowledgeFile) {
    setRetryingIndexFileId(file.id);
    try {
      const indexing = await reindexProjectKnowledgeFile(projectId, file.id);
      indexPollsRef.current = 0;
      setFiles((current) =>
        current.map((entry) =>
          entry.id === file.id ? { ...entry, indexing: indexing ?? entry.indexing } : entry,
        ),
      );
    } catch {
      toast.error(`Couldn't restart indexing for ${file.fileName}. Try again.`);
    } finally {
      setRetryingIndexFileId(null);
    }
  }

  async function handleDelete(file: ProjectKnowledgeFile) {
    const index = filesRef.current.findIndex((f) => f.id === file.id);
    setFiles((current) => current.filter((f) => f.id !== file.id));
    try {
      await removeProjectKnowledgeFile(projectId, file.id);
    } catch {
      if (projectIdRef.current === projectId) {
        setFiles((current) => restoreRemovedFile(current, file, index));
      }
      toast.error(`Couldn't remove ${file.fileName}. Try again.`);
    }
  }

  async function uploadSource(file: File, replacesFileId?: null) {
    setUploadState({ status: 'uploading', fileName: file.name, progress: 0 });

    try {
      await uploadProjectKnowledgeFile({
        projectId,
        file,
        onProgress: (progress) =>
          setUploadState({ status: 'uploading', fileName: file.name, progress }),
        onNotice: (notice) => toast.info(notice),
        ...(replacesFileId === undefined ? {} : { replacesFileId }),
      });
      setUploadState({ status: 'idle' });
      setLoadState('loading');
      setRetryToken((token) => token + 1);
    } catch (err) {
      setUploadState({ status: 'idle' });
      throw err;
    }
  }

  async function handleUpload(dropped: File[]) {
    const failure = await uploadEach(
      dropped,
      (file) => uploadSource(file),
      (file) => `Could not add ${file.name}.`,
    );
    if (failure) setUploadState({ status: 'error', message: failure });
  }

  async function handleAddFromGoogleDrive(): Promise<'added' | 'connect'> {
    const config = await fetchGoogleDrivePickerConfig();
    if (config.status === 'not-configured') {
      throw new Error('Adding files from Google Drive is not available yet.');
    }
    if (config.status !== 'ready') return 'connect';
    const fileIds = await pickGoogleDriveFiles(config);
    if (fileIds.length === 0) return 'added';

    setUploadState({ status: 'uploading', fileName: 'Google Drive files', progress: 0 });
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/knowledge-files/google-drive`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ fileIds }),
        },
      );
      const body = (await response.json().catch(() => ({}))) as {
        results?: { status: 'added' | 'failed'; message?: string; notice?: string }[];
        error?: { code?: string; message?: string };
      };
      if (response.status === 409) {
        setUploadState({ status: 'idle' });
        if (GOOGLE_DRIVE_CONNECT_CODES.has(body.error?.code ?? '')) return 'connect';
        throw new Error(body.error?.message ?? 'Google Drive files could not be added.');
      }
      const results = body.results ?? [];
      const failed = results.filter((result) => result.status === 'failed');
      if (!response.ok && results.length === 0) {
        throw new Error(body.error?.message ?? 'Google Drive files could not be added.');
      }
      setUploadState({ status: 'idle' });
      setLoadState('loading');
      setRetryToken((token) => token + 1);
      if (failed.length > 0) {
        toast.error(
          failed.length === results.length
            ? (failed[0]?.message ?? 'Google Drive files could not be added.')
            : `${results.length - failed.length} of ${results.length} files were added. ${failed[0]?.message ?? ''}`.trim(),
        );
      }
      const notice = results.find((result) => result.status === 'added' && result.notice)?.notice;
      if (notice) toast.info(notice);
      return 'added';
    } catch (err) {
      setUploadState({ status: 'idle' });
      throw err;
    }
  }

  async function handleUploadText(text: string, title: string) {
    const safeTitle =
      title.replace(/[^\p{L}\p{M}\p{N}\p{Join_Control}\s_-]/gu, '').trim() || 'text-note';
    // Two notes under one title are two notes, not two versions of one file.
    const fileName = freeFileName(
      `${safeTitle}.txt`,
      filesRef.current.map((entry) => entry.fileName),
    );
    const blob = new Blob([text], { type: 'text/plain' });
    const file = new File([blob], fileName, { type: 'text/plain' });
    await uploadSource(file, null);
  }

  const displayedFiles = useMemo(() => {
    let result = [...files];

    const needle = query.trim().toLowerCase();
    if (needle) {
      result = result.filter(
        (f) =>
          f.fileName.toLowerCase().includes(needle) ||
          (f.summary ?? '').toLowerCase().includes(needle),
      );
    }

    if (typeFilter !== 'all') {
      result = result.filter((f) => {
        if (typeFilter === 'image') return f.mimeType.startsWith('image/');
        if (typeFilter === 'pdf') return f.mimeType === 'application/pdf';
        if (typeFilter === 'text') return f.mimeType.startsWith('text/');
        if (typeFilter === 'data')
          return f.mimeType === 'application/json' || f.mimeType === 'application/xml';
        return true;
      });
    }

    result.sort((a, b) => {
      const ta = new Date(a.addedAt).getTime();
      const tb = new Date(b.addedAt).getTime();
      return sortOrder === 'newest' ? tb - ta : ta - tb;
    });

    return result;
  }, [files, sortOrder, typeFilter, query]);

  const isUploading = uploadState.status === 'uploading';
  const uploadingFileName = uploadState.status === 'uploading' ? uploadState.fileName : null;

  useEffect(() => {
    if (!uploadingFileName) return;
    return beginActiveUpload(uploadingFileName);
  }, [uploadingFileName]);

  return (
    <div data-testid="sources-panel">
      {confirmDialog}
      {/* Upload progress / error banner */}
      {uploadState.status === 'uploading' && (
        <div
          style={{
            marginBottom: 'var(--space-3)',
            padding: 'var(--space-2) var(--space-3)',
            borderRadius: 'var(--corner-field)',
            border: '1px solid var(--agi-rule)',
            background: 'var(--agi-bg-2)',
            fontSize: 12,
            color: 'var(--agi-ink-2)',
          }}
        >
          Uploading &ldquo;{uploadState.fileName}&rdquo;... {uploadState.progress}%
        </div>
      )}

      {uploadState.status === 'error' && (
        <div
          style={{
            marginBottom: 'var(--space-3)',
            padding: 'var(--space-2) var(--space-3)',
            borderRadius: 'var(--corner-field)',
            border: '1px solid rgba(239,68,68,0.3)',
            background: 'rgba(239,68,68,0.08)',
            fontSize: 12,
            color: 'var(--agi-error)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-2)',
          }}
        >
          <span>{uploadState.message}</span>
          <button
            type="button"
            onClick={() => setUploadState({ status: 'idle' })}
            style={{
              flexShrink: 0,
              background: 'transparent',
              border: 0,
              padding: 0,
              color: 'var(--agi-error)',
              fontSize: 12,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Loading state */}
      {loadState === 'loading' && (
        <p
          style={{
            fontSize: 12,
            color: 'var(--agi-ink-2)',
            textAlign: 'center',
            padding: 'var(--space-7) 0',
          }}
        >
          Loading...
        </p>
      )}

      {/* Error state */}
      {loadState === 'error' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 'var(--space-3)',
            padding: 'var(--space-7) 0',
          }}
        >
          <p style={{ fontSize: 12, color: 'var(--agi-ink-2)', textAlign: 'center', margin: 0 }}>
            Failed to load sources.
          </p>
          <button
            type="button"
            data-testid="sources-retry"
            onClick={() => setRetryToken((token) => token + 1)}
            style={{
              padding: 'var(--space-2) var(--space-4)',
              borderRadius: 'var(--corner-pill)',
              border: '1px solid var(--agi-rule-strong)',
              background: 'transparent',
              color: 'var(--agi-ink-2)',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty state (ChatGPT-style) */}
      {loadState === 'loaded' && files.length === 0 && uploadState.status !== 'uploading' && (
        <div
          data-testid="sources-empty-state"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            padding: 'var(--space-7) var(--space-5)',
          }}
        >
          {/* Source-type icon row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-3)',
              marginBottom: 'var(--space-5)',
            }}
          >
            <SourceTypeIcon>
              <Upload style={{ width: 18, height: 18 }} aria-hidden="true" />
            </SourceTypeIcon>
            {isOwner ? (
              <SourceTypeIcon>
                <HardDrive style={{ width: 18, height: 18 }} aria-hidden="true" />
              </SourceTypeIcon>
            ) : null}
          </div>

          <h2
            style={{
              fontFamily: 'var(--sans)',
              fontSize: 20,
              fontWeight: 600,
              color: 'var(--agi-ink)',
              margin: '0 0 var(--space-3)',
            }}
          >
            Give AGI more context
          </h2>
          <p
            style={{
              fontSize: 13,
              color: 'var(--agi-ink-2)',
              margin: '0 0 var(--space-5)',
              maxWidth: 400,
              lineHeight: 1.6,
            }}
          >
            {readOnly
              ? 'No sources have been added yet. You can view this project, but only its owner and people who can edit it can add sources.'
              : connectorsReleased() && isOwner
                ? 'Add files, text or Google Drive files to give AGI context.'
                : 'Add files or text to give AGI context.'}
          </p>

          {readOnly ? null : (
            <button
              type="button"
              onClick={() => setAddSourcesOpen(true)}
              data-testid="sources-add-btn"
              style={{
                padding: 'var(--space-3) var(--space-5)',
                borderRadius: 'var(--corner-pill)',
                border: 'none',
                background: 'var(--chat-accent-primary)',
                color: 'var(--chat-accent-on-primary)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'opacity 0.15s',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.opacity = '0.88';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.opacity = '1';
              }}
            >
              Add sources
            </button>
          )}
        </div>
      )}

      {/* Files exist: show sort/filter bar + list */}
      {loadState === 'loaded' && files.length > 0 && (
        <>
          {/* Sort + filter bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 'var(--space-4)',
              gap: 'var(--space-2)',
            }}
          >
            {/* Left: file count + "Add sources" */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
              <span style={{ fontSize: 12, color: 'var(--agi-ink-2)' }}>
                {translateUiPlural('chat', 'counts.sources', files.length, {
                  one: '{{count}} source',
                  other: '{{count}} sources',
                })}
              </span>
              {readOnly ? null : (
                <button
                  type="button"
                  onClick={() => setAddSourcesOpen(true)}
                  data-testid="sources-add-btn-inline"
                  style={{
                    padding: 'var(--space-1) var(--space-3)',
                    borderRadius: 'var(--corner-pill)',
                    border: '1px solid var(--color-primary)',
                    background: 'transparent',
                    color: 'var(--color-primary)',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  + Add sources
                </button>
              )}
            </div>

            {/* Right: sort + filter selects */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filter sources by type"
                data-testid="sources-type-filter"
                style={{
                  padding: 'var(--space-1) var(--space-2)',
                  borderRadius: 'var(--corner-field)',
                  border: '1px solid var(--agi-rule-strong)',
                  background: 'var(--agi-bg-2)',
                  color: 'var(--agi-ink)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                <option value="all">All</option>
                <option value="image">Images</option>
                <option value="pdf">PDFs</option>
                <option value="text">Text</option>
                <option value="data">Data (JSON/XML)</option>
              </select>

              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                aria-label="Sort sources"
                data-testid="sources-sort"
                style={{
                  padding: 'var(--space-1) var(--space-2)',
                  borderRadius: 'var(--corner-field)',
                  border: '1px solid var(--agi-rule-strong)',
                  background: 'var(--agi-bg-2)',
                  color: 'var(--agi-ink)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
              </select>
            </div>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-2)',
              marginBottom: 'var(--space-3)',
              padding: '0 var(--space-3)',
              minHeight: 36,
              borderRadius: 'var(--corner-field)',
              border: '1px solid var(--agi-rule-strong)',
              background: 'var(--agi-bg-2)',
            }}
          >
            <Search size={14} aria-hidden style={{ color: 'var(--agi-ink-2)' }} />
            <span className="sr-only">Search sources</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sources by name or summary"
              data-testid="sources-search"
              style={{
                flex: 1,
                minWidth: 0,
                border: 0,
                background: 'transparent',
                color: 'var(--agi-ink)',
                fontSize: 13,
                outline: 'none',
              }}
            />
          </label>

          {/* File list */}
          {displayedFiles.length === 0 ? (
            <p
              style={{
                fontSize: 12,
                color: 'var(--agi-ink-2)',
                textAlign: 'center',
                padding: 'var(--space-5) 0',
              }}
            >
              {query.trim()
                ? `No sources match “${query.trim()}”.`
                : 'No sources match the current filter.'}
            </p>
          ) : (
            <ul
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-2)',
                padding: 0,
                margin: 0,
              }}
              data-testid="sources-file-list"
            >
              {displayedFiles.map((file) => (
                // The row is a plain list item: a role=button <li> left the list with no
                // items and nested the Retry, Refresh and Remove buttons inside a button.
                <li
                  key={file.id}
                  className="hover:bg-[var(--agi-bg-3)]"
                  style={{
                    listStyle: 'none',
                    border: '1px solid var(--agi-rule)',
                    borderRadius: 'var(--corner-surface)',
                    padding: 'var(--space-3) var(--space-4)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 'var(--space-3)',
                  }}
                >
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 'var(--space-1)',
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`Preview ${file.fileName}`}
                      onClick={() => {
                        setPreviewFile(file);
                        setPreviewPage(undefined);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 'var(--space-3)',
                        width: '100%',
                        minWidth: 0,
                        padding: 0,
                        background: 'none',
                        border: 'none',
                        textAlign: 'start',
                        cursor: 'pointer',
                        color: 'inherit',
                        font: 'inherit',
                      }}
                    >
                      <span style={{ display: 'inline-flex', flexShrink: 0 }} aria-hidden>
                        <FileKindIcon mimeType={file.mimeType} />
                      </span>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 'var(--space-1)',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13,
                            color: 'var(--agi-ink)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {file.fileName}
                        </span>
                        {file.summary ? (
                          <span
                            data-testid="sources-file-note"
                            style={{ fontSize: 12, color: 'var(--agi-ink-2)', lineHeight: 1.4 }}
                          >
                            {file.summary}
                          </span>
                        ) : null}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--agi-ink-2)', flexShrink: 0 }}>
                        {formatFileSize(file.byteCount)}
                      </span>
                    </button>
                    <KnowledgeIndexStatus
                      indexing={file.indexing ?? null}
                      retrying={retryingIndexFileId === file.id}
                      canRetry={isOwner}
                      retryUnavailableNote={isOwner ? undefined : RETRY_INDEX_OWNER_ONLY_NOTE}
                      onRetry={() => void handleRetryIndexing(file)}
                    />
                  </span>
                  {isOwner && refreshable.has(file.id) ? (
                    <button
                      type="button"
                      data-testid="sources-refresh"
                      aria-label={`Refresh ${file.fileName} from Google Drive`}
                      title="Refresh from Google Drive"
                      disabled={refreshing !== null}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleRefresh(file);
                      }}
                      style={{
                        flexShrink: 0,
                        background: 'none',
                        border: 'none',
                        cursor: refreshing ? 'progress' : 'pointer',
                        color: 'var(--agi-ink-2)',
                        padding: 'var(--space-1)',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <RefreshCw size={14} aria-hidden />
                    </button>
                  ) : null}
                  {readOnly ? null : (
                    <button
                      type="button"
                      data-testid="sources-delete"
                      aria-label={`Remove ${file.fileName}`}
                      title="Remove source"
                      onClick={(e) => {
                        e.stopPropagation();
                        confirm({
                          title: `Remove ${file.fileName}?`,
                          description:
                            'The file is deleted from this project’s knowledge and the assistant stops using it. This cannot be undone: the file would have to be uploaded again.',
                          confirmLabel: 'Remove file',
                          onConfirm: () => handleDelete(file),
                        });
                      }}
                      style={{
                        flexShrink: 0,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--agi-ink-2)',
                        padding: 'var(--space-1)',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <Trash2 size={14} aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {/* Drop overlay when files already exist */}
          {readOnly ? null : <DropOverlay onDrop={handleUpload} />}
        </>
      )}

      {/* Hidden file input for direct upload */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ALLOWED_ATTACHMENT_ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleUpload(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
        data-testid="sources-file-input"
      />

      {/* Add sources modal */}
      <AddSourcesModal
        open={addSourcesOpen && !readOnly}
        onClose={() => setAddSourcesOpen(false)}
        onUploadFile={(file) => uploadSource(file)}
        onUploadText={handleUploadText}
        onAddFromGoogleDrive={isOwner ? handleAddFromGoogleDrive : undefined}
        isUploading={isUploading}
        accept={ALLOWED_ATTACHMENT_ACCEPT}
      />

      {/* File preview modal */}
      <FilePreviewModal
        file={previewFile}
        page={previewPage}
        onClose={() => {
          setPreviewFile(null);
          setPreviewPage(undefined);
        }}
      />
    </div>
  );
}

function SourceTypeIcon({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        width: 44,
        height: 44,
        borderRadius: 'var(--corner-surface)',
        border: '1px solid var(--agi-rule-strong)',
        background: 'var(--agi-bg-2)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--agi-ink-2)',
      }}
    >
      {children}
    </div>
  );
}

function DropOverlay({ onDrop }: { onDrop: (files: File[]) => void }) {
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      data-testid="sources-drop-overlay"
      data-file-drop-zone=""
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        onDrop(Array.from(e.dataTransfer.files ?? []));
      }}
      style={{
        marginTop: 'var(--space-2)',
        border: `1px dashed ${isDragging ? 'var(--color-primary)' : 'var(--agi-rule)'}`,
        borderRadius: 'var(--corner-field)',
        padding: 'var(--space-2) var(--space-3)',
        textAlign: 'center',
        fontSize: 12,
        color: 'var(--agi-ink-2)',
        cursor: 'default',
        transition: 'border-color 0.15s',
      }}
    >
      Drop more files to add them
    </div>
  );
}
