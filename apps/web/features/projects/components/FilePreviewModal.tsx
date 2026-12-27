'use client';

import { useEffect, useState } from 'react';
import { isTextAttachmentMeta, type ProjectKnowledgeFile } from '@agiworkforce/types';
import { FileTextPreview, MarkdownContent, useFileTextPreview } from '@agiworkforce/unified-chat';
import { Dialog, DialogContent, DialogDescription, DialogTitle, Spinner } from '@agiworkforce/ui';
import { toast } from 'sonner';
import {
  PptxFilePreview,
  isPptxFile,
} from '@features/chat/components/artifacts/presentation/PptxFilePreview';
import { readChatMutationError } from '@features/chat/lib/chatMutationError';
import { formatFileSize } from '../lib/format-file-size';

interface Props {
  file: ProjectKnowledgeFile | null;
  onClose: () => void;
  /** 1-based page a citation pointed at; only paginated previews can honour it. */
  page?: number | undefined;
}

const EXT_LANG: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  jsx: 'jsx',
  py: 'python',
  rs: 'rust',
  go: 'go',
  java: 'java',
  c: 'c',
  cpp: 'cpp',
  cs: 'csharp',
  rb: 'ruby',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  fish: 'bash',
  json: 'json',
  json5: 'json5',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  html: 'html',
  htm: 'html',
  xml: 'xml',
  svg: 'xml',
  sql: 'sql',
  graphql: 'graphql',
  gql: 'graphql',
  tf: 'hcl',
  hcl: 'hcl',
  dockerfile: 'dockerfile',
  swift: 'swift',
  kt: 'kotlin',
  kts: 'kotlin',
  dart: 'dart',
  php: 'php',
  lua: 'lua',
  r: 'r',
  md: 'markdown',
  mdx: 'markdown',
};

function fileExt(fileName: string): string {
  const name = fileName.toLowerCase();
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1) : '';
}

interface TextPreviewProps {
  storageUri: string;
  fileName: string;
  mimeType: string;
}

type RenderMode = 'markdown' | 'code' | 'plain';

function resolveRenderMode(fileName: string, mimeType: string): RenderMode {
  const ext = fileExt(fileName);
  if (ext === 'md' || ext === 'mdx' || ext === 'markdown') return 'markdown';
  if (ext in EXT_LANG && ext !== 'md' && ext !== 'mdx') return 'code';
  if (mimeType === 'application/json' || mimeType === 'application/xml') return 'code';
  return 'plain';
}

const PREVIEW_FAILED = 'Failed to load file contents.';
const DOWNLOAD_FAILED = "Couldn't download this file. Try again.";

/** A used-up download allowance says so and when it returns; a retry would not fix it. */
function refusedReadMessage(response: Response, fallback: string): Promise<string> {
  return response.status === 429
    ? readChatMutationError(response, fallback)
    : Promise.resolve(fallback);
}

function TextPreview({ storageUri, fileName, mimeType }: TextPreviewProps) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(storageUri)
      .then(async (r) => {
        if (r.ok) {
          const loaded = await r.text();
          if (!cancelled) setText(loaded);
          return;
        }
        const reason = await refusedReadMessage(r, PREVIEW_FAILED);
        if (!cancelled) setError(reason);
      })
      .catch(() => {
        if (!cancelled) setError(PREVIEW_FAILED);
      });
    return () => {
      cancelled = true;
    };
  }, [storageUri]);

  if (error) {
    return (
      <div style={{ padding: 'var(--space-6)', textAlign: 'center', width: '100%' }}>
        <p style={{ fontSize: 12, color: 'var(--agi-ink-2)', margin: 0 }}>{error}</p>
      </div>
    );
  }

  if (text === null) {
    return (
      <div style={{ padding: 'var(--space-6)', textAlign: 'center', width: '100%' }}>
        <p style={{ fontSize: 12, color: 'var(--agi-ink-2)', margin: 0 }}>Loading...</p>
      </div>
    );
  }

  const mode = resolveRenderMode(fileName, mimeType);

  if (mode === 'markdown') {
    return (
      <div
        style={{
          width: '100%',
          padding: 'var(--space-4) var(--space-5)',
          color: 'var(--agi-ink)',
          fontSize: 13,
          lineHeight: 1.65,
          boxSizing: 'border-box',
        }}
      >
        <MarkdownContent content={text} />
      </div>
    );
  }

  if (mode === 'code') {
    const ext = fileExt(fileName);
    const lang = EXT_LANG[ext] ?? (mimeType === 'application/json' ? 'json' : 'text');
    const escapedText = text.replace(/\\/g, '\\\\').replace(/`/g, '\\`');
    const fenced = `\`\`\`${lang}\n${escapedText}\n\`\`\``;
    return (
      <div
        style={{
          width: '100%',
          padding: 'var(--space-2) var(--space-3)',
          boxSizing: 'border-box',
        }}
      >
        <MarkdownContent content={fenced} />
      </div>
    );
  }

  return (
    <pre
      style={{
        width: '100%',
        margin: 0,
        padding: 'var(--space-4) var(--space-5)',
        fontFamily: 'var(--mono)',
        fontSize: 12,
        color: 'var(--agi-ink)',
        lineHeight: 1.6,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        overflowX: 'auto',
        boxSizing: 'border-box',
      }}
    >
      {text}
    </pre>
  );
}

function loadExtractedText(storageUri: string): Promise<Response> {
  return fetch(`${storageUri}/text`);
}

function ExtractedTextPreview({ storageUri }: { storageUri: string }) {
  const preview = useFileTextPreview(storageUri, loadExtractedText);

  if (preview.status === 'failed') {
    return (
      <div style={{ padding: 'var(--space-6)', textAlign: 'center', width: '100%' }}>
        <p style={{ fontSize: 12, color: 'var(--agi-ink-2)', margin: 0 }}>{PREVIEW_FAILED}</p>
      </div>
    );
  }

  if (preview.status !== 'ready') {
    return (
      <div
        style={{
          padding: 'var(--space-6)',
          display: 'flex',
          justifyContent: 'center',
          width: '100%',
        }}
      >
        <Spinner size="sm" aria-label="Loading file contents" />
      </div>
    );
  }

  return (
    <div
      style={{ width: '100%', padding: 'var(--space-4) var(--space-5)', boxSizing: 'border-box' }}
    >
      <FileTextPreview preview={preview.preview} />
    </div>
  );
}

export function FilePreviewModal({ file, onClose, page }: Props) {
  if (!file) return null;

  const isImage = file.mimeType.startsWith('image/');
  const isPdf = file.mimeType === 'application/pdf';
  const isPptx = isPptxFile(file.fileName, file.mimeType);
  const ext = fileExt(file.fileName);
  const isExtracted = file.textPreview === true && !isPptx;
  const isText =
    !isExtracted &&
    !isPptx &&
    (isTextAttachmentMeta(file.fileName, file.mimeType) || ext in EXT_LANG);

  const formatSize = formatFileSize;

  async function handleDownload() {
    try {
      const r = await fetch(file!.storageUri);
      if (!r.ok) {
        toast.error(await refusedReadMessage(r, DOWNLOAD_FAILED));
        return;
      }
      const blob = await r.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = file!.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
    } catch {
      toast.error(DOWNLOAD_FAILED);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        data-design="agi"
        data-testid="file-preview-modal"
        className="agi-modal-scope flex flex-col gap-0 overflow-hidden p-0 shadow-none"
        disableAnimation
        hideCloseButton
        style={{
          width: 'calc(100% - 2 * var(--space-4))',
          maxWidth: 800,
          maxHeight: 'min(90dvh, calc(100dvh - 2 * var(--space-4)))',
          background: 'var(--agi-bg-3)',
          border: '1px solid var(--agi-rule-strong)',
          borderRadius: 'var(--corner-panel)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 'var(--space-4) var(--space-5)',
            borderBottom: '1px solid var(--agi-rule)',
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <DialogTitle
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: 'var(--agi-ink)',
                margin: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: 560,
              }}
            >
              <span className="sr-only">Preview: </span>
              {file.fileName}
            </DialogTitle>
            <DialogDescription
              style={{ fontSize: 12, color: 'var(--agi-ink-2)', margin: 'var(--space-1) 0 0' }}
            >
              {file.mimeType} &middot; {formatSize(file.byteCount)}
            </DialogDescription>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-2)',
              flexShrink: 0,
              marginLeft: 'var(--space-3)',
            }}
          >
            <button
              type="button"
              className="pointer-coarse:min-h-11"
              aria-label={`Download ${file.fileName}`}
              onClick={() => void handleDownload()}
              style={{
                background: 'transparent',
                border: '1px solid var(--agi-rule-strong)',
                borderRadius: 'var(--corner-field)',
                padding: 'var(--space-1) var(--space-3)',
                fontSize: 12,
                color: 'var(--agi-ink-2)',
                cursor: 'pointer',
              }}
            >
              Download
            </button>
            <button
              type="button"
              className="pointer-coarse:min-h-11"
              aria-label="Close preview"
              onClick={onClose}
              style={{
                background: 'transparent',
                border: '1px solid var(--agi-rule-strong)',
                borderRadius: 'var(--corner-field)',
                padding: 'var(--space-1) var(--space-3)',
                fontSize: 12,
                color: 'var(--agi-ink-2)',
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            display: 'flex',
            alignItems: isImage ? 'center' : 'flex-start',
            justifyContent: isImage ? 'center' : 'stretch',
            padding: isImage ? 24 : 0,
          }}
        >
          {isImage && (
            <img
              src={file.storageUri}
              alt={file.fileName}
              style={{
                maxWidth: '100%',
                maxHeight: '70vh',
                objectFit: 'contain',
                borderRadius: 'var(--corner-field)',
              }}
            />
          )}

          {isPdf && (
            <iframe
              src={page && page > 0 ? `${file.storageUri}#page=${page}` : file.storageUri}
              title={file.fileName}
              sandbox="allow-same-origin"
              style={{ width: '100%', height: '70vh', border: 0, display: 'block' }}
            />
          )}

          {isPptx && (
            <PptxFilePreview
              source={file.storageUri}
              fileName={file.fileName}
              byteCount={file.byteCount}
            />
          )}

          {isExtracted && <ExtractedTextPreview storageUri={file.storageUri} />}

          {isText && (
            <TextPreview
              storageUri={file.storageUri}
              fileName={file.fileName}
              mimeType={file.mimeType}
            />
          )}

          {!isImage && !isPdf && !isPptx && !isText && !isExtracted && (
            <div style={{ padding: 'var(--space-6)', textAlign: 'center', width: '100%' }}>
              <p style={{ fontSize: 14, color: 'var(--agi-ink-2)', margin: 0 }}>
                Preview is not available for this file type.
              </p>
              <p
                style={{
                  fontSize: 12,
                  color: 'color-mix(in srgb, var(--agi-ink) 58%, transparent)',
                  margin: 'var(--space-2) 0 0',
                }}
              >
                {file.mimeType}
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
