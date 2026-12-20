import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  Globe,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  ARTIFACT_SANDBOX_ATTR,
  buildSandboxedHtml,
  getArtifactSandboxOrigin,
  type ArtifactRenderPayload,
} from '../lib/artifact-sandbox';
import { artifactDownloadFile } from '../lib/artifact-download';
import { SCRIPTS_BLOCKED_NOTICE } from '../lib/artifact-preview-capability';
import { toUserMessage } from '../lib/network-error';
import { useSameDocumentScriptSupport } from '../hooks/useSameDocumentScriptSupport';
import { Button, translateUiPlural, useConfirmAction, useMenuKeyboard } from '@agiworkforce/ui';
import type { Artifact } from '../lib/types';
import { ChartArtifact } from './artifact-components/ChartArtifact';
import { ReactPreview } from './artifact-components/ReactPreview';
import { ArtifactSandboxFrame } from './artifact-components/ArtifactSandboxFrame';
import { ArtifactVersionHistory } from './artifact-components/ArtifactVersionHistory';
import { MermaidArtifact } from './ArtifactRenderer';
import { sanitizeSvg } from '../lib/sanitize-svg';
import {
  artifactRuntimeErrorStatus,
  buildArtifactRuntimeErrorFixRequest,
  type ArtifactRuntimeError,
} from '@agiworkforce/types';

async function writeToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ArtifactLocalPublishResult {
  kind: 'local';
  shareUrl: string;
  shareToken: string;
  publishedAt: string;
}

export interface ArtifactCloudPublishResult {
  kind: 'cloud';
  shareUrl: string;
  publishedAt: string;
}

export interface ArtifactCloudUnavailablePublishResult {
  kind: 'unavailable';
  shareUrl: null;
  reason: string;
}

export type ArtifactPublishResult =
  ArtifactLocalPublishResult | ArtifactCloudPublishResult | ArtifactCloudUnavailablePublishResult;

/**
 * An action the host can carry out on the artifact on screen, listed in the
 * panel's options menu after Download and Publish. With `confirm`, the panel
 * asks first and names the consequence, for actions that cannot be undone.
 * The host reports its own success and failure.
 */
export interface ArtifactPanelHostAction {
  id: string;
  label: string;
  destructive?: boolean;
  confirm?: { title: string; description: string; confirmLabel: string };
  onSelect: (artifact: Artifact) => void | Promise<void>;
}

export interface ArtifactPanelProps {
  artifact: Artifact | null;
  viewMode: 'preview' | 'code';
  onViewModeChange: (mode: 'preview' | 'code') => void;
  onClose: () => void;
  versions?: Artifact[];
  onSelectVersion?: (artifact: Artifact) => void;
  onRestoreVersion?: (version: Artifact) => Promise<void>;
  onSaveEdit?: (artifactId: string, content: string) => void | Promise<void>;
  publishArtifact?: () => Promise<ArtifactPublishResult>;
  hostActions?: readonly ArtifactPanelHostAction[];
  /**
   * Sends a turn in the conversation; the panel offers Fix for a page that hit
   * an error only when the host passes it. Returns false when nothing was sent.
   */
  onRequestFix?: (prompt: string) => boolean;
}

function getTypeLabel(artifact: Artifact): string {
  switch (artifact.type) {
    case 'html':
      return 'HTML';
    case 'react':
      return 'React';
    case 'markdown':
      return 'Markdown';
    case 'json':
      return 'JSON';
    case 'code':
      return artifact.language?.toUpperCase() ?? 'Code';
    case 'document':
      return 'Document';
    case 'research':
      return 'Research';
    case 'svg':
      return 'SVG';
    case 'mermaid':
      return 'Mermaid';
    case 'image':
      return 'Image';
    default:
      return 'Artifact';
  }
}

function getTypeCategory(artifact: Artifact): string {
  switch (artifact.type) {
    case 'html':
    case 'react':
    case 'code':
    case 'svg':
    case 'mermaid':
    case 'json':
      return 'Code';
    case 'document':
    case 'markdown':
      return 'Document';
    case 'research':
      return 'Research';
    default:
      return 'Artifact';
  }
}

const CODE_VIEW_LINE_WINDOW = 1000;

function CodeView({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const lines = useMemo(() => content.split('\n'), [content]);
  const [visibleLines, setVisibleLines] = useState(CODE_VIEW_LINE_WINDOW);

  useEffect(() => {
    setVisibleLines(CODE_VIEW_LINE_WINDOW);
  }, [content]);

  const shownLines = lines.length > visibleLines ? lines.slice(0, visibleLines) : lines;
  const hiddenLineCount = lines.length - shownLines.length;

  async function handleCopy() {
    if (await writeToClipboard(content)) {
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      return;
    }
    setCopyFailed(true);
    setTimeout(() => setCopyFailed(false), 2500);
  }

  return (
    <div className="relative flex-1 overflow-hidden">
      <Button
        variant="ghost"
        size="icon"
        aria-label={copyFailed ? 'Copy failed' : copied ? 'Copied' : 'Copy code'}
        onClick={handleCopy}
        className={cn(
          'absolute top-2 end-2 z-[var(--z-control)] h-7 w-7',
          'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]',
          copied && 'text-[var(--chat-accent-secondary)]',
          copyFailed && 'text-[var(--chat-destructive-text)]',
        )}
      >
        <Copy size={13} />
      </Button>

      {copyFailed && (
        <div
          role="status"
          className="absolute top-10 end-2 z-[var(--z-control)] rounded-compact border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] px-2 py-1 text-caption text-[var(--chat-destructive-text)]"
        >
          Copy failed, clipboard unavailable
        </div>
      )}

      <div className="h-full overflow-auto bg-[var(--chat-surface-overlay)]">
        <table className="w-full border-collapse">
          <tbody>
            {shownLines.map((line, index) => (
              <tr key={index} className="hover:bg-[var(--chat-surface-hover)]/40">
                <td
                  className="select-none pe-4 ps-4 text-end text-[13px] font-mono text-[var(--chat-text-muted)] w-12 min-w-12"
                  aria-hidden
                >
                  {index + 1}
                </td>
                <td className="pe-4 text-[13px] font-mono text-[var(--chat-text-primary)] whitespace-pre leading-relaxed">
                  {line || ' '}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {hiddenLineCount > 0 && (
          <div className="flex items-center gap-3 border-t border-[var(--chat-border)] px-4 py-2">
            <span className="text-caption text-[var(--chat-text-muted)]">
              {translateUiPlural(
                'chat',
                'counts.hiddenLines',
                hiddenLineCount,
                { one: '{{lines}} more line not shown', other: '{{lines}} more lines not shown' },
                { lines: hiddenLineCount.toLocaleString() },
              )}
            </span>
            <button
              type="button"
              onClick={() => setVisibleLines((n) => n + CODE_VIEW_LINE_WINDOW)}
              className="rounded-md border border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-2 py-0.5 text-caption text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]"
            >
              Show {Math.min(hiddenLineCount, CODE_VIEW_LINE_WINDOW).toLocaleString()} more
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function DropdownMenu({
  onDownload,
  onPublish,
  hostActions = [],
  onHostAction,
}: {
  onDownload: () => void;
  onPublish: () => void;
  hostActions?: readonly ArtifactPanelHostAction[];
  onHostAction: (action: ArtifactPanelHostAction) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);

  useMenuKeyboard({ open, onClose: close, panelRef, triggerRef });

  return (
    <div className="relative">
      <Button
        ref={triggerRef}
        variant="ghost"
        size="icon"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="h-7 w-7 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]"
      >
        <ChevronDown size={14} />
      </Button>

      {open && (
        <>
          <div className="fixed inset-0 z-[var(--z-control)]" onClick={close} aria-hidden />
          <div
            ref={panelRef}
            role="menu"
            aria-label="Artifact options"
            className={cn(
              'absolute end-0 top-full mt-1 z-[var(--z-dropdown)] min-w-[140px]',
              'rounded-md border border-[var(--chat-border)]',
              'bg-[var(--chat-surface-elevated)] shadow-e3',
              'py-1',
            )}
          >
            <button
              type="button"
              role="menuitem"
              className={cn(
                'flex w-full items-center gap-2 px-3 py-1.5 text-sm',
                'text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]',
                'transition-colors',
              )}
              onClick={() => {
                onDownload();
                close();
              }}
            >
              <Download size={13} />
              Download
            </button>
            <button
              type="button"
              role="menuitem"
              className={cn(
                'flex w-full items-center gap-2 px-3 py-1.5 text-sm',
                'text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]',
                'transition-colors',
              )}
              onClick={() => {
                onPublish();
                close();
              }}
            >
              <Globe size={13} />
              Publish
            </button>
            {hostActions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-sm',
                  'hover:bg-[var(--chat-surface-hover)] transition-colors',
                  action.destructive
                    ? 'text-[var(--chat-destructive-text)]'
                    : 'text-[var(--chat-text-secondary)] hover:text-[var(--chat-text-primary)]',
                )}
                onClick={() => {
                  close();
                  onHostAction(action);
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function ArtifactPanel({
  artifact,
  viewMode,
  onViewModeChange,
  onClose,
  versions,
  onSelectVersion,
  onRestoreVersion,
  onSaveEdit,
  publishArtifact: publishArtifactProp,
  hostActions,
  onRequestFix,
}: ArtifactPanelProps) {
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmAction();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const historyToggleRef = useRef<HTMLButtonElement | null>(null);
  const [headerCopied, setHeaderCopied] = useState(false);
  const [htmlPreviewRunning, setHtmlPreviewRunning] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [saveEditError, setSaveEditError] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<ArtifactPublishResult | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const shareUrlCopiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shareUrlCopied, setShareUrlCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const scriptSupport = useSameDocumentScriptSupport();
  const artifactSandboxOrigin = getArtifactSandboxOrigin();
  const [sandboxDegraded, setSandboxDegraded] = useState(false);
  const sandboxPreviewActive = artifactSandboxOrigin !== null && !sandboxDegraded;
  const [htmlPreviewError, setHtmlPreviewError] = useState<string | null>(null);
  const [htmlRuntimeError, setHtmlRuntimeError] = useState<ArtifactRuntimeError | null>(null);
  const handleSandboxDegraded = useCallback(() => setSandboxDegraded(true), []);

  useEffect(() => {
    setSandboxDegraded(false);
    setHtmlPreviewError(null);
    setHtmlRuntimeError(null);
  }, [artifact?.id, artifact?.content, previewNonce]);

  const fixHtmlRuntimeError = useCallback(() => {
    if (!artifact || !htmlRuntimeError || !onRequestFix) return;
    const sent = onRequestFix(
      buildArtifactRuntimeErrorFixRequest({
        title: artifact.title ?? 'Artifact',
        error: htmlRuntimeError,
      }),
    );
    if (sent) setHtmlRuntimeError(null);
  }, [artifact, htmlRuntimeError, onRequestFix]);

  useEffect(() => {
    setIsEditing(false);
    setEditDraft('');
    setIsSavingEdit(false);
    setPublishResult(null);
    setPublishError(null);
    setShareUrlCopied(false);
    setCopyError(null);
  }, [artifact?.id]);

  const artifactRealId = artifact ? artifact.id.split('::v')[0] : null;
  useEffect(() => {
    setHistoryOpen(false);
    setRestoreError(null);
    setSaveEditError(null);
  }, [artifactRealId]);

  useEffect(() => {
    return () => {
      if (shareUrlCopiedTimerRef.current) clearTimeout(shareUrlCopiedTimerRef.current);
    };
  }, []);

  const sortedVersions = useMemo<Artifact[]>(() => {
    if (!versions || versions.length === 0) return [];
    return versions;
  }, [versions]);

  const currentVersionIndex = useMemo(() => {
    if (!artifact || sortedVersions.length === 0) return -1;
    return sortedVersions.findIndex((v) => v.id === artifact.id);
  }, [artifact, sortedVersions]);

  const hasPreviousVersion = currentVersionIndex > 0;
  const hasNextVersion =
    currentVersionIndex >= 0 && currentVersionIndex < sortedVersions.length - 1;

  function goToVersion(index: number): void {
    if (index < 0 || index >= sortedVersions.length) return;
    const next = sortedVersions[index];
    if (next) onSelectVersion?.(next);
  }

  const closeHistory = useCallback(() => {
    setHistoryOpen(false);
    historyToggleRef.current?.focus();
  }, []);

  function requestRestore(index: number): void {
    const target = sortedVersions[index];
    if (!target || !onRestoreVersion) return;
    const unsavedEdit = isEditing && editDraft !== target.content;
    const summary = `This replaces the current content with version ${
      index + 1
    }, added as the new latest so the versions in between survive.`;
    confirmAction({
      title: `Restore version ${index + 1}?`,
      description: unsavedEdit ? `${summary} Your unsaved edits are discarded.` : summary,
      confirmLabel: 'Restore',
      destructive: unsavedEdit,
      onConfirm: async () => {
        setRestoreError(null);
        try {
          await onRestoreVersion(target);
          setIsEditing(false);
          setEditDraft('');
          closeHistory();
        } catch (err) {
          setRestoreError(toUserMessage(err, `Could not restore version ${index + 1}. Try again.`));
        }
      },
    });
  }

  async function handleCopyContent() {
    if (!artifact) return;
    if (await writeToClipboard(artifact.content)) {
      setCopyError(null);
      setHeaderCopied(true);
      setTimeout(() => setHeaderCopied(false), 1500);
      return;
    }
    setCopyError('Could not copy to the clipboard.');
  }

  function enterEditMode() {
    if (!artifact) return;
    setEditDraft(artifact.content);
    setIsEditing(true);
  }

  function discardEdit() {
    setIsEditing(false);
    setEditDraft('');
    setSaveEditError(null);
  }

  async function saveEdit() {
    if (!artifact || !onSaveEdit) return;
    setIsSavingEdit(true);
    setSaveEditError(null);
    try {
      await onSaveEdit(artifact.id, editDraft);
      setIsEditing(false);
      setEditDraft('');
    } catch (err) {
      setSaveEditError(
        toUserMessage(err, 'Could not save your edit. Your changes are still here; try again.'),
      );
    } finally {
      setIsSavingEdit(false);
    }
  }

  function handleDownload() {
    if (!artifact) return;
    const { blob, fileName } = artifactDownloadFile(artifact);
    downloadBlob(blob, fileName);
  }

  const handlePublish = useCallback(async () => {
    if (!artifact) return;
    setPublishError(null);

    if (publishArtifactProp) {
      setIsPublishing(true);
      try {
        const result = await publishArtifactProp();
        setPublishResult(result);
      } catch (err) {
        setPublishError(toUserMessage(err, 'Could not publish this artifact. Try again.'));
      } finally {
        setIsPublishing(false);
      }
      return;
    }

    const snapshot = [
      `# ${artifact.title ?? 'Untitled artifact'}`,
      `Type: ${getTypeLabel(artifact)}${artifact.language ? ` (${artifact.language})` : ''}`,
      '',
      '```' + (artifact.language ?? ''),
      artifact.content,
      '```',
    ].join('\n');
    if (await writeToClipboard(snapshot)) {
      setHeaderCopied(true);
      setTimeout(() => setHeaderCopied(false), 1500);
      return;
    }
    downloadBlob(
      new Blob([snapshot], { type: 'text/markdown' }),
      `${(artifact.title ?? 'artifact').replace(/\s+/g, '-').toLowerCase()}-snapshot.md`,
    );
  }, [artifact, publishArtifactProp]);

  const handleCopyShareUrl = useCallback(async () => {
    if (!publishResult) return;
    if (publishResult.kind !== 'local' && publishResult.kind !== 'cloud') return;
    if (await writeToClipboard(publishResult.shareUrl)) {
      setCopyError(null);
      setShareUrlCopied(true);
      if (shareUrlCopiedTimerRef.current) clearTimeout(shareUrlCopiedTimerRef.current);
      shareUrlCopiedTimerRef.current = setTimeout(() => setShareUrlCopied(false), 2000);
      return;
    }
    setCopyError('Could not copy the share URL to the clipboard.');
  }, [publishResult]);

  const handleRetryPreview = useCallback(() => {
    if (!artifact) return;
    setPublishError(null);
    setCopyError(null);
    setHtmlPreviewRunning(true);
    setPreviewNonce((n) => n + 1);
  }, [artifact]);

  const canPreview =
    artifact?.type === 'html' ||
    artifact?.type === 'react' ||
    artifact?.type === 'svg' ||
    artifact?.type === 'mermaid' ||
    artifact?.type === 'markdown' ||
    artifact?.type === 'document' ||
    artifact?.type === 'chart' ||
    artifact?.type === 'image';

  const svgPreview = useMemo<{ src: string; error: string | null }>(() => {
    if (!artifact || artifact.type !== 'svg') return { src: '', error: null };
    const sanitized = sanitizeSvg(artifact.content);
    if (!sanitized) {
      return { src: '', error: 'This SVG could not be parsed, or it is not valid SVG markup.' };
    }
    return {
      src: `data:image/svg+xml;utf8,${encodeURIComponent(sanitized)}`,
      error: null,
    };
  }, [artifact]);

  const htmlPreview = useMemo<{ srcDoc: string; error: string | null }>(() => {
    if (!artifact || artifact.type !== 'html') return { srcDoc: '', error: null };
    if (!htmlPreviewRunning) return { srcDoc: '', error: null };
    try {
      return { srcDoc: buildSandboxedHtml(artifact.content), error: null };
    } catch (err) {
      return {
        srcDoc: '',
        error: toUserMessage(err, 'Could not prepare this HTML for preview.'),
      };
    }
  }, [artifact, htmlPreviewRunning]);

  const htmlSandboxPayload = useMemo<ArtifactRenderPayload>(
    () => ({
      type: 'render',
      kind: 'html',
      html: htmlPreview.srcDoc,
      runScripts: true,
    }),
    [htmlPreview.srcDoc],
  );

  return (
    <div className="flex h-full flex-col bg-[var(--chat-surface-base)]">
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--chat-border)] px-3">
        {/* Left: view mode toggles */}
        <div className="flex items-center gap-0.5">
          {/* AUDIT-FIX ART-18: rendered only when it can actually do something.
              A permanently-disabled toggle at opacity-40 is a dead control that
              still advertises a capability the panel does not have. */}
          {canPreview && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Preview mode"
              onClick={() => onViewModeChange('preview')}
              className={cn(
                'h-7 w-7',
                viewMode === 'preview'
                  ? 'text-[var(--chat-accent-primary-text)] bg-[var(--chat-accent-primary)]/10'
                  : 'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]',
              )}
            >
              <Eye size={14} />
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label="Code mode"
            onClick={() => onViewModeChange('code')}
            className={cn(
              'h-7 w-7',
              viewMode === 'code'
                ? 'text-[var(--chat-accent-primary-text)] bg-[var(--chat-accent-primary)]/10'
                : 'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]',
            )}
          >
            <Code2 size={14} />
          </Button>
        </div>

        <div className="h-4 w-px bg-[var(--chat-border)]" />

        {/* Center: title + type */}
        <div className="flex flex-1 items-center gap-1.5 min-w-0 overflow-hidden">
          {artifact ? (
            <span className="truncate text-sm font-medium text-[var(--chat-text-secondary)]">
              {artifact.title ?? 'Untitled artifact'}
              <span className="text-[var(--chat-text-muted)] font-normal"> · </span>
              <span className="text-[var(--chat-text-muted)] font-normal">
                {getTypeCategory(artifact)} · {getTypeLabel(artifact)}
              </span>
            </span>
          ) : (
            <span className="text-sm text-[var(--chat-text-muted)]">No artifact</span>
          )}
        </div>

        {/* Version stepper, only when host supplies a version history */}
        {sortedVersions.length > 1 && artifact ? (
          <div
            className="flex items-center gap-0.5 shrink-0 rounded-md border border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-1"
            aria-label="Artifact version stepper"
          >
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous version"
              disabled={!hasPreviousVersion}
              onClick={() => goToVersion(currentVersionIndex - 1)}
              className={cn(
                'h-6 w-6',
                hasPreviousVersion
                  ? 'text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]'
                  : 'text-[var(--chat-text-muted)] opacity-40 cursor-not-allowed',
              )}
            >
              <ChevronLeft size={13} />
            </Button>
            <button
              ref={historyToggleRef}
              type="button"
              onClick={() => (historyOpen ? closeHistory() : setHistoryOpen(true))}
              aria-expanded={historyOpen}
              aria-controls={historyOpen ? `artifact-version-history-${artifactRealId}` : undefined}
              aria-label={`Version ${currentVersionIndex + 1} of ${sortedVersions.length}. Show version history`}
              title="Version history"
              className={cn(
                'rounded-compact px-1 text-caption font-mono tabular-nums transition-colors hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
                historyOpen
                  ? 'text-[var(--chat-text-primary)]'
                  : 'text-[var(--chat-text-secondary)]',
              )}
              data-testid="artifact-version-history-toggle"
            >
              <span aria-live="polite">
                v{currentVersionIndex + 1}/{sortedVersions.length}
              </span>
            </button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next version"
              disabled={!hasNextVersion}
              onClick={() => goToVersion(currentVersionIndex + 1)}
              className={cn(
                'h-6 w-6',
                hasNextVersion
                  ? 'text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]'
                  : 'text-[var(--chat-text-muted)] opacity-40 cursor-not-allowed',
              )}
            >
              <ChevronRight size={13} />
            </Button>
          </div>
        ) : null}

        {/* Right: actions */}
        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            variant="ghost"
            size="icon"
            aria-label={headerCopied ? 'Copied' : 'Copy content'}
            onClick={handleCopyContent}
            disabled={!artifact}
            className={cn(
              'h-7 w-7',
              'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]',
              headerCopied && 'text-[var(--chat-accent-secondary)]',
            )}
          >
            <Copy size={13} />
          </Button>

          <DropdownMenu
            onDownload={handleDownload}
            onPublish={handlePublish}
            hostActions={artifact ? hostActions : undefined}
            onHostAction={(action) => {
              if (!artifact) return;
              const run = () => action.onSelect(artifact);
              if (action.confirm) {
                confirmAction({
                  ...action.confirm,
                  destructive: action.destructive,
                  onConfirm: run,
                });
              } else {
                void run();
              }
            }}
          />

          {onSaveEdit && !isEditing ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Edit artifact"
              disabled={!artifact}
              onClick={enterEditMode}
              className="h-7 w-7 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]"
            >
              <Pencil size={13} />
            </Button>
          ) : null}
          {onSaveEdit && isEditing ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Save edit"
                disabled={!artifact || isSavingEdit}
                onClick={saveEdit}
                className="h-7 w-7 text-[var(--chat-accent-secondary)] hover:bg-[var(--chat-surface-hover)]"
              >
                <Check size={14} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Discard edit"
                disabled={!artifact || isSavingEdit}
                onClick={discardEdit}
                className="h-7 w-7 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]"
              >
                <X size={14} />
              </Button>
            </>
          ) : null}

          {/* AUDIT-FIX ART-15: wired (was a decorative no-op). Only offered
              where there is a live preview to re-mount. */}
          {canPreview && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Retry preview"
              title="Reload the preview"
              disabled={!artifact}
              onClick={handleRetryPreview}
              className="h-7 w-7 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]"
            >
              <RotateCcw size={13} />
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label="Close panel"
            onClick={onClose}
            className="h-7 w-7 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]"
          >
            <X size={14} />
          </Button>
        </div>
      </div>

      {historyOpen && sortedVersions.length > 1 && artifact ? (
        <ArtifactVersionHistory
          id={`artifact-version-history-${artifactRealId}`}
          versions={sortedVersions}
          shownIndex={currentVersionIndex}
          onOpen={goToVersion}
          onRestore={onRestoreVersion ? requestRestore : undefined}
          onClose={closeHistory}
        />
      ) : null}

      {/* Body */}
      <div className="flex-1 overflow-hidden">
        {!artifact ? (
          <div className="flex h-full items-center justify-center text-sm text-[var(--chat-text-muted)]">
            No artifact selected
          </div>
        ) : isEditing ? (
          <div className="flex h-full flex-col" data-testid="artifact-panel-edit-mode">
            <textarea
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              spellCheck={false}
              className="h-full w-full resize-none bg-[var(--chat-surface-overlay)] px-4 py-3 font-mono text-[13px] leading-relaxed text-[var(--chat-text-primary)] outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)]"
              aria-label="Edit artifact content"
            />
          </div>
        ) : viewMode === 'preview' && artifact.type === 'svg' ? (
          <div className="flex h-full items-center justify-center overflow-auto p-4 bg-white">
            {svgPreview.error ? (
              <p
                className="max-w-sm text-center text-sm text-[var(--chat-text-muted)]"
                data-testid="artifact-panel-svg-error"
              >
                {svgPreview.error}
              </p>
            ) : (
              <img
                key={previewNonce}
                src={svgPreview.src}
                alt={artifact.title ?? 'Artifact preview'}
                className="max-h-full max-w-full object-contain"
              />
            )}
          </div>
        ) : viewMode === 'preview' && artifact.type === 'mermaid' ? (
          <div className="h-full overflow-auto p-4" data-testid="artifact-panel-mermaid-preview">
            <MermaidArtifact key={previewNonce} artifact={artifact} isDark />
          </div>
        ) : viewMode === 'preview' && artifact.type === 'chart' ? (
          <div className="h-full overflow-auto p-4" data-testid="artifact-panel-chart-preview">
            <ChartArtifact key={previewNonce} artifact={artifact} />
          </div>
        ) : viewMode === 'preview' && artifact.type === 'image' ? (
          <div className="flex h-full items-center justify-center overflow-auto bg-[var(--chat-surface-overlay)] p-4">
            <img
              src={artifact.content}
              alt={artifact.title ?? 'Artifact image'}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>
        ) : viewMode === 'preview' &&
          (artifact.type === 'markdown' || artifact.type === 'document') ? (
          <div className="h-full overflow-auto bg-[var(--chat-surface-overlay)] px-5 py-4">
            <article className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--chat-text-primary)]">
              {artifact.content}
            </article>
          </div>
        ) : viewMode === 'preview' && artifact.type === 'react' ? (
          <ReactPreview
            key={previewNonce}
            code={artifact.content}
            className="h-full"
            scriptSupport={scriptSupport}
            onViewSource={() => onViewModeChange('code')}
          />
        ) : viewMode === 'preview' && artifact.type === 'html' ? (
          <div className="flex h-full flex-col" data-testid="artifact-panel-html-preview">
            <div className="flex items-center gap-2 border-b border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-3 py-1.5">
              <Globe size={12} className="text-[var(--chat-text-muted)]" />
              <span className="text-caption text-[var(--chat-text-muted)]">HTML preview</span>
              <div className="flex-1" />
              <Button
                variant="ghost"
                size="icon"
                aria-label={htmlPreviewRunning ? 'Stop preview' : 'Run preview'}
                onClick={() => setHtmlPreviewRunning((prev) => !prev)}
                className="h-6 w-6 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]"
              >
                {htmlPreviewRunning ? <Pause size={12} /> : <Play size={12} />}
              </Button>
            </div>
            {/* DES-C15: markup and CSS still render, but the embedder CSP this
                srcdoc inherits forbids inline scripts, so an interactive page
                looks finished and does nothing. Say it out loud; a silently
                inert preview reads as a broken app.

                Suppressed while the preview runs on its OWN origin (`artifact://`
                inside the desktop binary, NEXT_PUBLIC_SANDBOX_ORIGIN on web).
                That document does not inherit this app's policy, so the warning
                would be false there. It returns the moment the sandbox fails its
                handshake and the frame degrades back to srcdoc. */}
            {scriptSupport === 'blocked' && !sandboxPreviewActive && (
              <p
                role="note"
                data-testid="artifact-preview-scripts-blocked"
                className="border-b border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-3 py-1.5 text-caption text-[var(--chat-text-muted)]"
              >
                {SCRIPTS_BLOCKED_NOTICE}
              </p>
            )}
            {/* The renderer reports its own failures over postMessage. Before
                this the frame just sat blank. */}
            {htmlPreviewError && (
              <p
                role="note"
                data-testid="artifact-preview-render-error"
                className="border-b border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-3 py-1.5 text-caption text-[var(--chat-text-muted)]"
              >
                {htmlPreviewError}
              </p>
            )}
            {htmlRuntimeError && (
              <div
                role="status"
                data-testid="artifact-preview-runtime-error"
                className="flex items-center gap-2 border-b border-[var(--chat-warning-border)] bg-[var(--chat-warning-bg)] px-3 py-1.5 text-caption text-[var(--chat-warning-fg)]"
              >
                <span
                  className="min-w-0 flex-1 truncate"
                  title={artifactRuntimeErrorStatus(htmlRuntimeError)}
                >
                  {artifactRuntimeErrorStatus(htmlRuntimeError)}
                </span>
                {onRequestFix && (
                  <button
                    type="button"
                    onClick={fixHtmlRuntimeError}
                    className="shrink-0 rounded-md border border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-2.5 py-1 text-xs text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]"
                  >
                    Fix
                  </button>
                )}
              </div>
            )}
            {/* AUDIT-FIX ART-16: three distinct states, build failure, running,
                paused, instead of collapsing the first into the third. */}
            {htmlPreview.error ? (
              <div
                className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center"
                data-testid="artifact-panel-html-error"
              >
                <span className="text-sm text-[var(--chat-text-primary)]">
                  This HTML couldn&apos;t be prepared for preview.
                </span>
                <span className="max-w-sm text-xs text-[var(--chat-text-muted)]">
                  {htmlPreview.error}
                </span>
                <button
                  type="button"
                  onClick={() => onViewModeChange('code')}
                  className="rounded-md border border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-3 py-1.5 text-xs text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]"
                >
                  View source
                </button>
              </div>
            ) : htmlPreviewRunning ? (
              <ArtifactSandboxFrame
                key={previewNonce}
                payload={htmlSandboxPayload}
                fallbackSrcDoc={htmlPreview.srcDoc}
                fallbackSandbox={ARTIFACT_SANDBOX_ATTR}
                title={artifact.title ?? 'Artifact preview'}
                className="flex-1 w-full border-0 bg-white"
                onRenderError={setHtmlPreviewError}
                onRuntimeError={setHtmlRuntimeError}
                onFallback={handleSandboxDegraded}
              />
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-[var(--chat-text-muted)]">
                <button
                  type="button"
                  onClick={() => setHtmlPreviewRunning(true)}
                  className="rounded-md border border-[var(--chat-border)] bg-[var(--chat-surface-overlay)] px-3 py-1.5 text-xs text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] transition-colors"
                >
                  Run preview
                </button>
              </div>
            )}
          </div>
        ) : (
          <CodeView content={artifact.content} />
        )}
      </div>

      {/* Publish / clipboard notification bar, shown after an action resolves */}
      {(isPublishing ||
        publishResult ||
        publishError ||
        copyError ||
        restoreError ||
        saveEditError) && (
        <div
          className={cn(
            'shrink-0 border-t border-[var(--chat-border)] px-3 py-2',
            'bg-[var(--chat-surface-overlay)] text-xs',
            'flex items-center gap-2',
          )}
          data-testid="artifact-publish-bar"
        >
          {isPublishing && <span className="text-[var(--chat-text-muted)]">Publishing…</span>}

          {/* AUDIT-FIX ART-27: 'local' and 'cloud' both produce a real URL. */}
          {!isPublishing &&
            (publishResult?.kind === 'local' || publishResult?.kind === 'cloud') && (
              <>
                <Share2 size={11} className="shrink-0 text-[var(--chat-accent-secondary)]" />
                <span className="min-w-0 truncate text-[var(--chat-text-secondary)]">
                  {publishResult.shareUrl}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={shareUrlCopied ? 'Copied' : 'Copy share URL'}
                  onClick={() => void handleCopyShareUrl()}
                  className={cn(
                    'ms-auto h-6 w-6 shrink-0',
                    'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)]',
                    shareUrlCopied && 'text-[var(--chat-accent-secondary)]',
                  )}
                >
                  {shareUrlCopied ? <Check size={11} /> : <Copy size={11} />}
                </Button>
              </>
            )}

          {/* AUDIT-FIX ART-27: no waitlist, no sign-up link.
              Managed cloud has been open by default since the founder decision
              of 2026-06-27; `AGI_MANAGED_COMPUTE_PRIVATE_BETA` survives only as
              an incident kill-switch and was never what gated this bar. What is
              actually true when we land here is narrower and duller: THIS host
              injected no cloud publisher, so there is nothing to publish to.
              Say that, and say what the user can do instead, Download works. */}
          {!isPublishing && publishResult?.kind === 'unavailable' && (
            <>
              <Globe size={11} className="shrink-0 text-[var(--chat-text-muted)]" />
              <span className="text-[var(--chat-text-secondary)]">{publishResult.reason}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDownload}
                className="ms-auto h-6 shrink-0 px-2 text-caption text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]"
              >
                Download instead
              </Button>
            </>
          )}

          {!isPublishing && publishError && (
            <>
              <span className="text-[var(--chat-destructive-text)]">{publishError}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss error"
                onClick={() => setPublishError(null)}
                className="ms-auto h-6 w-6 shrink-0 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)]"
              >
                <X size={11} />
              </Button>
            </>
          )}

          {!isPublishing && !publishError && saveEditError && (
            <>
              <span className="text-[var(--chat-destructive-text)]" role="status">
                {saveEditError}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss save error"
                onClick={() => setSaveEditError(null)}
                className="ms-auto h-6 w-6 shrink-0 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)]"
              >
                <X size={11} />
              </Button>
            </>
          )}

          {/* AUDIT-FIX ART-24: clipboard failures were swallowed by three empty
              catch blocks; the user pressed Copy and nothing at all happened. */}
          {!isPublishing && !publishError && !saveEditError && restoreError && (
            <>
              <span className="text-[var(--chat-destructive-text)]" role="status">
                {restoreError}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss restore error"
                onClick={() => setRestoreError(null)}
                className="ms-auto h-6 w-6 shrink-0 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)]"
              >
                <X size={11} />
              </Button>
            </>
          )}

          {!isPublishing && !publishError && !saveEditError && !restoreError && copyError && (
            <>
              <span className="text-[var(--chat-destructive-text)]" role="status">
                {copyError}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss copy error"
                onClick={() => setCopyError(null)}
                className="ms-auto h-6 w-6 shrink-0 text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)]"
              >
                <X size={11} />
              </Button>
            </>
          )}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
