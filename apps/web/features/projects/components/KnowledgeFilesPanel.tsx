'use client';

import { managedCloudProjectKnowledgeReindexPath } from '@agiworkforce/cloud-contracts';
import { useConfirmAction } from '@agiworkforce/ui';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileIcon, FileImage, FileJson, FileText, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  MAX_PROJECT_KNOWLEDGE_FILES,
  type ProjectKnowledgeFile,
  type ProjectKnowledgeIndexState,
} from '@agiworkforce/types';
import { FilePreviewModal } from './FilePreviewModal';
import { ProjectLoadError } from './ProjectLoadError';
import {
  INDEX_POLL_INTERVAL_MS,
  KnowledgeIndexStatus,
  MAX_INDEX_POLLS,
  RETRY_INDEX_OWNER_ONLY_NOTE,
  isIndexInProgress,
} from './KnowledgeIndexStatus';
import { uploadProjectKnowledgeFile } from '../services/project-knowledge-upload';
import { getCsrfToken } from '@/lib/client/csrf';
import { beginActiveUpload } from '@/features/workspaces/lib/active-uploads';
import { uploadEach } from '../lib/upload-each';
import { restoreRemovedFile } from '../lib/restore-removed-file';
import { formatFileSize } from '../lib/format-file-size';
import type { ProjectSourceAccess } from '../lib/project-source-access';

interface Props {
  projectId: string;
  /** Retrying an index resets owner-owned retrieval rows, so only the owner may. */
  access?: ProjectSourceAccess;
}

type LoadState = 'loading' | 'loaded' | 'error';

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

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function KnowledgeFilesPanel({ projectId, access = 'owner' }: Props) {
  const isOwner = access === 'owner';
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [files, setFiles] = useState<ProjectKnowledgeFile[]>([]);
  // Account-wide, not this project's total: the upload cap is account-wide, so
  // a per-project number would promise headroom the server will refuse.
  const [storage, setStorage] = useState<{
    usedBytes: number | null;
    limitBytes: number | null;
  } | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [retryToken, setRetryToken] = useState(0);
  const [uploadState, setUploadState] = useState<UploadState>({ status: 'idle' });
  const [isDragging, setIsDragging] = useState(false);
  const [previewFile, setPreviewFile] = useState<ProjectKnowledgeFile | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef(files);
  const projectIdRef = useRef(projectId);
  useEffect(() => {
    filesRef.current = files;
    projectIdRef.current = projectId;
  }, [files, projectId]);

  const indexPollsRef = useRef(0);
  const [retryingFileId, setRetryingFileId] = useState<string | null>(null);

  const fetchFiles = useCallback(
    async (signal?: { cancelled: boolean }) => {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/knowledge-files`,
      );
      if (!response.ok) throw new Error(`Knowledge files request failed: ${response.status}`);
      const body = (await response.json()) as {
        files?: ProjectKnowledgeFile[];
        storage?: { usedBytes: number | null; limitBytes: number | null };
      };
      if (signal?.cancelled) return;
      setFiles(body.files ?? []);
      setStorage(body.storage ?? null);
      setLoadState('loaded');
    },
    [projectId],
  );

  useEffect(() => {
    const signal = { cancelled: false };
    setLoadState('loading');
    indexPollsRef.current = 0;
    fetchFiles(signal).catch(() => {
      if (!signal.cancelled) setLoadState('error');
    });
    return () => {
      signal.cancelled = true;
    };
  }, [fetchFiles, retryToken]);

  const indexingInProgress = files.some(isIndexInProgress);
  useEffect(() => {
    if (!indexingInProgress || indexPollsRef.current >= MAX_INDEX_POLLS) return;
    const signal = { cancelled: false };
    const timer = setTimeout(() => {
      indexPollsRef.current += 1;
      fetchFiles(signal).catch(() => undefined);
    }, INDEX_POLL_INTERVAL_MS);
    return () => {
      signal.cancelled = true;
      clearTimeout(timer);
    };
  }, [indexingInProgress, files, fetchFiles]);

  async function handleRetryIndexing(file: ProjectKnowledgeFile) {
    setRetryingFileId(file.id);
    try {
      const csrfToken = await getCsrfToken();
      const res = await fetch(managedCloudProjectKnowledgeReindexPath(projectId, file.id), {
        method: 'POST',
        headers: { 'x-csrf-token': csrfToken },
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Reindex failed (${res.status})`);
      const body = (await res.json()) as { indexing?: ProjectKnowledgeIndexState | null };
      indexPollsRef.current = 0;
      setFiles((current) =>
        current.map((entry) =>
          entry.id === file.id ? { ...entry, indexing: body.indexing ?? entry.indexing } : entry,
        ),
      );
    } catch {
      toast.error(`Couldn't restart indexing for ${file.fileName}. Try again.`);
    } finally {
      setRetryingFileId(null);
    }
  }

  async function handleDelete(file: ProjectKnowledgeFile) {
    const index = filesRef.current.findIndex((f) => f.id === file.id);
    setFiles((current) => current.filter((f) => f.id !== file.id));
    try {
      const csrfToken = await getCsrfToken();
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/knowledge-files/${encodeURIComponent(file.id)}`,
        { method: 'DELETE', headers: { 'x-csrf-token': csrfToken }, credentials: 'include' },
      );
      if (!res.ok) throw new Error(`Delete failed (${res.status})`);
    } catch {
      if (projectIdRef.current === projectId) {
        setFiles((current) => restoreRemovedFile(current, file, index));
      }
      toast.error(`Couldn't remove ${file.fileName}. Try again.`);
    }
  }

  async function uploadOne(file: File) {
    setUploadState({ status: 'uploading', fileName: file.name, progress: 0 });
    const registeredFile = await uploadProjectKnowledgeFile({
      projectId,
      file,
      onProgress: (progress) =>
        setUploadState({ status: 'uploading', fileName: file.name, progress }),
      onNotice: (notice) => toast.info(notice),
    });
    setFiles((previous) => [
      registeredFile,
      ...previous.filter((entry) => entry.fileName !== registeredFile.fileName),
    ]);
  }

  async function handleUpload(dropped: File[]) {
    if (dropped.length === 0) return;
    const failure = await uploadEach(dropped, uploadOne, () => 'Upload failed.');
    setUploadState(failure ? { status: 'error', message: failure } : { status: 'idle' });
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    void handleUpload(Array.from(e.target.files ?? []));
    e.target.value = '';
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    void handleUpload(Array.from(e.dataTransfer.files ?? []));
  }

  const isUploading = uploadState.status === 'uploading';
  const uploadingFileName = uploadState.status === 'uploading' ? uploadState.fileName : null;

  useEffect(() => {
    if (!uploadingFileName) return;
    return beginActiveUpload(uploadingFileName);
  }, [uploadingFileName]);

  const totalBytes = files.reduce((s, f) => s + f.byteCount, 0);

  return (
    <div data-testid="knowledge-files-panel">
      {confirmDialog}
      {/* Header row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 'var(--space-4)',
        }}
      >
        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--agi-ink)', margin: 0 }}>
          Knowledge Files
          {files.length > 0 && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 400,
                color: 'var(--agi-ink-2)',
                marginLeft: 'var(--space-2)',
              }}
            >
              {/*
                The cap was invisible until the upload route refused the 21st
                file. A project holding 20 files is at its limit and the only
                way to learn that was to be told no.
              */}
              {files.length} of {MAX_PROJECT_KNOWLEDGE_FILES} files &middot;{' '}
              {formatFileSize(totalBytes)}
              {storage && storage.usedBytes !== null && storage.limitBytes !== null ? (
                <>
                  {' '}
                  &middot;{' '}
                  <span
                    style={{
                      color:
                        storage.usedBytes / storage.limitBytes >= 0.9
                          ? 'var(--color-primary)'
                          : undefined,
                    }}
                  >
                    {formatBytes(storage.usedBytes)} of {formatBytes(storage.limitBytes)} storage
                    used
                  </span>
                </>
              ) : null}
              {files.length >= MAX_PROJECT_KNOWLEDGE_FILES && (
                <span style={{ color: 'var(--color-primary)', marginLeft: 'var(--space-2)' }}>
                  &middot; full, remove one to add another
                </span>
              )}
            </span>
          )}
        </p>
        <button
          type="button"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
          data-testid="knowledge-files-upload-btn"
          style={{
            padding: 'var(--space-2) var(--space-4)',
            borderRadius: 'var(--corner-pill)',
            border: '1px solid var(--agi-rule-strong)',
            background: 'transparent',
            color: isUploading ? 'var(--agi-ink-2)' : 'var(--agi-ink)',
            fontSize: 12,
            fontWeight: 500,
            cursor: isUploading ? 'not-allowed' : 'pointer',
            opacity: isUploading ? 0.6 : 1,
          }}
        >
          {isUploading ? `Uploading...` : 'Upload'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ALLOWED_ATTACHMENT_ACCEPT}
          style={{ display: 'none' }}
          onChange={handleFileInputChange}
          data-testid="knowledge-files-input"
        />
      </div>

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

      {/* Dropzone (shown when no files and not loading) */}
      {loadState === 'loaded' && files.length === 0 && uploadState.status !== 'uploading' && (
        <div
          data-testid="knowledge-files-dropzone"
          data-file-drop-zone=""
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-label="Drop files here or click to upload"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          style={{
            border: `2px dashed ${isDragging ? 'var(--color-primary)' : 'var(--agi-rule-strong)'}`,
            borderRadius: 'var(--corner-surface)',
            padding: 'var(--space-6) var(--space-4)',
            textAlign: 'center',
            cursor: 'pointer',
            background: isDragging
              ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)'
              : 'transparent',
            transition: 'border-color 0.15s, background 0.15s',
          }}
        >
          <p
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--agi-ink)',
              margin: '0 0 var(--space-2)',
            }}
          >
            No knowledge files yet
          </p>
          <p
            style={{
              fontSize: 12,
              color: 'var(--agi-ink-2)',
              margin: '0 auto',
              maxWidth: 480,
              lineHeight: 1.55,
            }}
          >
            Drop files or click Upload. Images, PDFs, text and JSON work.
          </p>
        </div>
      )}

      {loadState === 'loading' && (
        <p
          style={{
            fontSize: 12,
            color: 'var(--agi-ink-2)',
            textAlign: 'center',
            padding: 'var(--space-5) 0',
          }}
        >
          Loading...
        </p>
      )}

      {loadState === 'error' && (
        <ProjectLoadError
          message="Failed to load knowledge files."
          onRetry={() => setRetryToken((token) => token + 1)}
        />
      )}

      {/* File list */}
      {loadState === 'loaded' && files.length > 0 && (
        <ul
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-2)',
            padding: 0,
            margin: 0,
          }}
          data-testid="knowledge-files-list"
        >
          {files.map((file) => (
            <li
              key={file.id}
              style={{
                listStyle: 'none',
                border: '1px solid var(--agi-rule)',
                borderRadius: 'var(--corner-surface)',
                padding: 'var(--space-3) var(--space-4)',
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-3)',
                cursor: 'pointer',
              }}
              onClick={() => setPreviewFile(file)}
              role="button"
              tabIndex={0}
              aria-label={`Preview ${file.fileName}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setPreviewFile(file);
              }}
            >
              <span style={{ display: 'inline-flex', flexShrink: 0 }} aria-hidden>
                <FileKindIcon mimeType={file.mimeType} />
              </span>
              <span
                style={{
                  flex: 1,
                  // Without minWidth a flex child refuses to shrink below its
                  // content, so a long file name pushes the size and delete
                  // controls out of the row instead of ellipsing.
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
                <KnowledgeIndexStatus
                  indexing={file.indexing ?? null}
                  retrying={retryingFileId === file.id}
                  canRetry={isOwner}
                  retryUnavailableNote={isOwner ? undefined : RETRY_INDEX_OWNER_ONLY_NOTE}
                  onRetry={() => void handleRetryIndexing(file)}
                />
              </span>
              <span style={{ fontSize: 12, color: 'var(--agi-ink-2)', flexShrink: 0 }}>
                {formatFileSize(file.byteCount)}
              </span>
              <button
                type="button"
                data-testid="knowledge-files-delete"
                aria-label={`Remove ${file.fileName}`}
                title="Remove file"
                onClick={(e) => {
                  e.stopPropagation();
                  confirm({
                    title: `Remove ${file.fileName}?`,
                    description:
                      'The file is deleted from this project\u2019s knowledge and the assistant stops using it. This cannot be undone, the file would have to be uploaded again.',
                    confirmLabel: 'Remove file',
                    onConfirm: () => handleDelete(file),
                  });
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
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
            </li>
          ))}
        </ul>
      )}

      {/* Drag-over overlay when files already exist */}
      {loadState === 'loaded' && files.length > 0 && (
        <div
          data-testid="knowledge-files-drop-overlay"
          data-file-drop-zone=""
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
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
      )}

      {/* File preview modal */}
      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}
