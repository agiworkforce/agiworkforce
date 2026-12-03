'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { MANAGED_MEDIA_KEEP_PATH } from '@agiworkforce/cloud-contracts';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import {
  X,
  Download,
  Share2,
  Copy,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  MoreHorizontal,
  Send,
  Library,
} from 'lucide-react';
import { Spinner, useDialogKeyboard, useMenuKeyboard, useUiTranslation } from '@agiworkforce/ui';
import { useCapability } from '@agiworkforce/unified-chat';
import { cn } from '@shared/lib/utils';
import {
  getImageAspectOptionsForModel,
  getImageModelLabel,
  IMAGE_MODELS,
  normalizeImageAspectRatioForModel,
  buildReframeEdit,
  readImageFileAsBase64,
  readImageUrlAsBase64,
  selectEditCapableImageModel,
  type ImageAspectRatio,
  type ImageEditRequest,
  type ImageRevisionRequest,
} from '../lib/imageGenerationOptions';
import { useMediaModelAvailability } from '@features/chat/hooks/use-media-model-availability';
import { useChatStore, type ImageVersion } from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { RegionSelector } from './RegionSelector';
import { ImageLightbox } from './ImageLightbox';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';
import { toast } from 'sonner';

const MEDIA_ASSET_URL_PATTERN =
  /^\/api\/files\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i;

function mediaAssetIdFromUrl(url: string | undefined): string | null {
  return url ? (MEDIA_ASSET_URL_PATTERN.exec(url)?.[1] ?? null) : null;
}

async function keepTemporaryChatMedia(assetId: string): Promise<void> {
  const response = await fetch(MANAGED_MEDIA_KEEP_PATH, {
    method: 'POST',
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id: assetId }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(data?.error?.message || 'This image could not be saved to your Library.');
  }
}

export type { ImageAspectRatio, ImageRevisionRequest } from '../lib/imageGenerationOptions';

interface ImageGenerationCardProps {
  /** undefined = currently generating (state A); string = image ready (state B+) */
  imageUrl?: string;
  /** Authoritative request state from the owning chat message. */
  isGenerating?: boolean;
  /** The original prompt used to generate this image */
  prompt?: string;
  /** Aspect ratio that was requested */
  aspectRatio?: ImageAspectRatio;
  /** Model id that was requested */
  modelId?: string;
  /** Bounded ISO instant before which retry remains an explicit disabled control. */
  retryAt?: string;
  previousVersions?: ImageVersion[];
  /** The message above already says why there is no image, so the card adds no stop line of its own. */
  reasonShown?: boolean;
  /**
   * Called when the user requests a re-generation from within the card
   * (aspect-ratio change or edit description).
   * The parent is responsible for injecting the in-place update and calling
   * the API; it returns a Promise<string> that resolves to the new imageUrl.
   */
  onRegenerate?: (opts: ImageRevisionRequest) => Promise<string>;
}

const IMAGE_EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const TRANSPARENCY_CHECKERBOARD_CLASS =
  'bg-[conic-gradient(var(--chat-surface-hover)_25%,var(--chat-surface-base)_0_50%,var(--chat-surface-hover)_0_75%,var(--chat-surface-base)_0)] bg-[length:16px_16px]';

export function imageDownloadFilename(filenameBase: string, mimeType: string): string {
  const extension = IMAGE_EXTENSION_BY_MIME[mimeType.toLowerCase()] ?? 'img';
  return `${filenameBase}.${extension}`;
}

function saveByLink(href: string, download: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = download;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function downloadImage(url: string, filenameBase = 'image') {
  if (typeof fetch !== 'function' || typeof URL.createObjectURL !== 'function') {
    saveByLink(url, filenameBase);
    return;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    saveByLink(objectUrl, imageDownloadFilename(filenameBase, blob.type));
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  } catch (caught) {
    toast.error(toUserMessage(caught, 'That image could not be downloaded. Try again.'));
  }
}

async function pngBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image copy failed with HTTP ${res.status}`);
  const blob = await res.blob();
  if (blob.type === 'image/png') return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image copy could not draw the image');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (png) => (png ? resolve(png) : reject(new Error('Image copy could not encode PNG'))),
      'image/png',
    ),
  );
}

async function copyImage(url: string): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob(url) })]);
}

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Explicit lookup, not string-interpolated class names: Tailwind's build-time
 * scanner only sees literal class strings in source, so `aspect-[${ratio}]`
 * would silently produce no rule at runtime. Every ratio the picker offers
 * (see IMAGE_ASPECT_OPTIONS in ../lib/imageGenerationOptions) is enumerated
 * here; 'auto' and any unrecognized value fall back to 3:2.
 */
const IMAGE_ASPECT_CLASSES: Readonly<Record<string, string>> = {
  '1:1': 'aspect-square',
  '2:3': 'aspect-[2/3]',
  '3:4': 'aspect-[3/4]',
  '4:5': 'aspect-[4/5]',
  '9:16': 'aspect-[9/16]',
  '9:21': 'aspect-[9/21]',
  '3:2': 'aspect-[3/2]',
  '4:3': 'aspect-[4/3]',
  '5:4': 'aspect-[5/4]',
  '16:9': 'aspect-video',
  '21:9': 'aspect-[21/9]',
};
// Written as a literal (not indexed from the map above) so its type stays
// `string` under noUncheckedIndexedAccess; keep it in sync with the '3:2' entry.
const DEFAULT_IMAGE_ASPECT_CLASS = 'aspect-[3/2]';

function imageAspectClass(aspectRatio: ImageAspectRatio | undefined): string {
  if (!aspectRatio) return DEFAULT_IMAGE_ASPECT_CLASS;
  return IMAGE_ASPECT_CLASSES[aspectRatio] ?? DEFAULT_IMAGE_ASPECT_CLASS;
}

function GeneratingCard({
  aspectRatio,
  capHeight,
  modelId,
}: { aspectRatio?: ImageAspectRatio; capHeight?: boolean; modelId?: string } = {}) {
  const modelLabel = getImageModelLabel(modelId);
  const startedAt = useRef(Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div
      className={cn(
        'relative mt-3 flex items-center justify-center overflow-hidden rounded-2xl',
        'w-full max-w-[420px]',
        imageAspectClass(aspectRatio),
        // ResultCard's <img> is `w-full` with `style={{ maxHeight: 420 }}`, a
        // tall portrait aspect (e.g. 9:16) renders far shorter than its raw
        // ratio implies once that cap applies. Mirroring the same cap here
        // (only for the transcript placeholder, not the EditPanel's freer
        // regenerate view) keeps state A and state B the same box size, so a
        // portrait placeholder doesn't overshoot and then collapse when the
        // real image lands.
        capHeight && 'max-h-[420px]',
        'bg-muted',
      )}
      style={{
        backgroundImage:
          'radial-gradient(circle, color-mix(in srgb, var(--color-muted-foreground) 14%, transparent) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
      role="status"
      aria-label="Generating image"
      aria-live="polite"
    >
      <div className="absolute inset-0 animate-pulse motion-reduce:animate-none bg-gradient-to-br from-foreground/[0.02] via-transparent to-foreground/[0.04]" />

      <div className="relative z-[var(--z-control)] flex flex-col items-center gap-2.5">
        <Spinner aria-hidden="true" className="h-10 w-10 text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">Generating image</span>
        {modelLabel && (
          <span className="text-xs text-muted-foreground">Generating with {modelLabel}</span>
        )}
        <span className="text-xs tabular-nums text-muted-foreground">
          Waiting for the image provider ·{' '}
          <span aria-live="off">{formatElapsed(elapsedSeconds)}</span> elapsed
        </span>
      </div>
    </div>
  );
}

interface ShareModalProps {
  imageUrl: string;
  prompt: string;
  onClose: () => void;
  /**
   * Video reuses this modal, so the noun has to follow the medium, sharing a
   * clip under copy that calls it an image is wrong in the share text, the
   * accessible name, and the preview element alike.
   */
  mediaKind?: 'image' | 'video';
}

export function ShareModal({ imageUrl, prompt, onClose, mediaKind = 'image' }: ShareModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const title = prompt.length > 40 ? prompt.slice(0, 40) + '...' : prompt;

  // The asset is served from a workspace-scoped, authenticated route, so a
  // relative path is meaningless outside the app and an absolute one still
  // only opens for someone signed into this workspace. Copy the absolute form
  // so it at least resolves on the owner's other devices, and say plainly who
  // it works for rather than offering share targets that cannot fetch it.
  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return imageUrl;
    try {
      return new URL(imageUrl, window.location.origin).toString();
    } catch {
      return imageUrl;
    }
  }, [imageUrl]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 4000);
    }
  }, [shareUrl]);

  const handleDownload = useCallback(
    () => void downloadImage(imageUrl, `ai-${mediaKind}-${Date.now()}`),
    [imageUrl, mediaKind],
  );

  useDialogKeyboard({ open: true, onClose, panelRef });

  return (
    <div
      ref={panelRef}
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${mediaKind}`}
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-border/40 bg-card/95 p-6 shadow-e4 backdrop-blur-xl">
        <div className="mb-4 flex items-start justify-between gap-2">
          <h2 className="text-h5 text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-5 overflow-hidden rounded-xl border border-border/30 bg-muted/30">
          {mediaKind === 'video' ? (
            <video
              src={imageUrl}
              controls
              playsInline
              preload="metadata"
              aria-label={`Preview of ${title}`}
              className="h-40 w-full object-cover"
            />
          ) : (
            <img
              src={imageUrl}
              alt="Generated image preview"
              className="h-40 w-full object-cover"
            />
          )}
        </div>

        <div className="flex items-center justify-center gap-6">
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-border/40 bg-muted/50 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={copyFailed ? 'Copying the link failed' : 'Copy link'}
            >
              {copied ? <Check className="h-5 w-5 text-primary" /> : <Copy className="h-5 w-5" />}
            </button>
            <span className="text-xs text-muted-foreground">
              {copyFailed ? 'Copy failed' : copied ? 'Copied' : 'Copy link'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownload}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-border/40 bg-muted/50 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={`Download ${mediaKind}`}
            >
              <Download className="h-5 w-5" />
            </button>
            <span className="text-xs text-muted-foreground">Download</span>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          This link opens only for people signed in to this workspace. To share the {mediaKind} with
          someone else, download it and send the file.
        </p>
      </div>
    </div>
  );
}

interface EditPanelProps {
  imageUrl: string;
  prompt: string;
  aspectRatio: ImageAspectRatio;
  modelId?: string;
  retryBlocked: boolean;
  retryLabel?: string;
  onClose: () => void;
  onShare: () => void;
  onRegenerate?: (opts: ImageRevisionRequest) => Promise<string>;
  /** Called when the panel regenerates and produces a new imageUrl */
  onImageUpdated: (newUrl: string, newAspect: ImageAspectRatio, newPrompt: string) => void;
}

function EditPanel({
  imageUrl,
  prompt,
  aspectRatio,
  modelId,
  retryBlocked,
  retryLabel,
  onClose,
  onShare,
  onRegenerate,
  onImageUpdated,
}: EditPanelProps) {
  const [currentUrl, setCurrentUrl] = useState(imageUrl);
  const [currentPrompt, setCurrentPrompt] = useState(prompt);
  const [currentAspect, setCurrentAspect] = useState<ImageAspectRatio>(() =>
    normalizeImageAspectRatioForModel(modelId, aspectRatio),
  );
  const [editText, setEditText] = useState('');
  const [maskFile, setMaskFile] = useState<File | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectionMask, setSelectionMask] = useState<File | null>(null);
  const [selectionKey, setSelectionKey] = useState(0);
  const activeMask = selecting ? selectionMask : maskFile;
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [showAspectMenu, setShowAspectMenu] = useState(false);
  const [revisionAnnouncement, setRevisionAnnouncement] = useState('');
  const editInputRef = useRef<HTMLInputElement>(null);
  const maskInputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const aspectTriggerRef = useRef<HTMLButtonElement>(null);
  const aspectMenuRef = useRef<HTMLDivElement>(null);
  const closeAspectMenu = useCallback(() => setShowAspectMenu(false), []);
  const aspectOptions = getImageAspectOptionsForModel(modelId);
  const { admissionFor } = useMediaModelAvailability();
  const supportsEdit = modelId ? admissionFor(modelId)?.supports_edit === true : false;
  const canUseImages = useCapability('canUseImages');
  const alternativeEditModel = useMemo(
    () =>
      supportsEdit || !canUseImages
        ? undefined
        : selectEditCapableImageModel(
            IMAGE_MODELS.filter((model) => admissionFor(model.id)?.state === 'enabled'),
            admissionFor,
          ),
    [admissionFor, canUseImages, supportsEdit],
  );
  const editModelId = supportsEdit ? modelId : alternativeEditModel?.id;
  const canEdit = editModelId !== undefined;

  const titleText = currentPrompt.length > 36 ? currentPrompt.slice(0, 36) + '...' : currentPrompt;

  const runRevision = useCallback(
    async (request: ImageRevisionRequest): Promise<boolean> => {
      if (!onRegenerate || retryBlocked) return false;
      setGenerating(true);
      setGenError(null);
      setRevisionAnnouncement('');
      try {
        const newUrl = await onRegenerate(request);
        setCurrentUrl(newUrl);
        setCurrentAspect(request.aspectRatio);
        setCurrentPrompt(request.prompt);
        setRevisionAnnouncement('The new version of this image is ready');
        onImageUpdated(newUrl, request.aspectRatio, request.prompt);
        return true;
      } catch (err) {
        const msg = toUserMessage(err, 'Could not generate a new image. Try again.');
        setGenError(msg.includes('upgrade') || msg.includes('403') ? 'Upgrade required' : msg);
        return false;
      } finally {
        setGenerating(false);
      }
    },
    [onRegenerate, retryBlocked, onImageUpdated],
  );

  const buildEdit = useCallback(
    async (operation: ImageEditRequest['operation']): Promise<ImageEditRequest> => {
      const [sourceImageBase64, maskImageBase64] = await Promise.all([
        readImageUrlAsBase64(currentUrl),
        operation === 'inpaint' && activeMask
          ? readImageFileAsBase64(activeMask)
          : Promise.resolve(undefined),
      ]);
      return {
        operation,
        sourceImageBase64,
        ...(maskImageBase64 ? { maskImageBase64 } : {}),
      };
    },
    [currentUrl, activeMask],
  );

  const clearSelection = useCallback(() => {
    setSelectionMask(null);
    setSelectionKey((key) => key + 1);
  }, []);

  const handleAspectChange = useCallback(
    async (newAspect: ImageAspectRatio) => {
      setShowAspectMenu(false);
      let edit: ImageEditRequest | null = null;
      if (supportsEdit && newAspect !== 'auto') {
        try {
          const prepared = await buildReframeEdit(currentUrl, newAspect);
          if (prepared.kind === 'same-ratio') {
            setCurrentAspect(newAspect);
            return;
          }
          if (prepared.kind === 'unsupported') {
            setGenError('This browser cannot prepare the image for reframing.');
            return;
          }
          edit = prepared.edit;
        } catch (err) {
          setGenError(toUserMessage(err, 'Could not prepare this image for reframing. Try again.'));
          return;
        }
      }
      await runRevision({
        prompt: currentPrompt,
        aspectRatio: newAspect,
        modelId,
        ...(edit ? { edit } : {}),
      });
    },
    [runRevision, currentPrompt, modelId, supportsEdit, currentUrl],
  );

  const handleDescribeEdit = useCallback(async () => {
    const text = editText.trim();
    if (!text || !onRegenerate || retryBlocked) return;
    const combinedPrompt = `${currentPrompt}. Edit: ${text}`;
    if (!canEdit) {
      if (await runRevision({ prompt: combinedPrompt, aspectRatio: currentAspect, modelId })) {
        setEditText('');
      }
      return;
    }
    setGenerating(true);
    setGenError(null);
    let edit: ImageEditRequest;
    try {
      edit = await buildEdit(activeMask ? 'inpaint' : 'edit');
    } catch (err) {
      setGenError(toUserMessage(err, 'Could not prepare this image for editing. Try again.'));
      setGenerating(false);
      return;
    }
    setGenerating(false);
    const revised = await runRevision({
      prompt: combinedPrompt,
      aspectRatio: currentAspect,
      modelId: editModelId,
      edit,
    });
    if (revised) {
      setEditText('');
      setMaskFile(null);
      setSelecting(false);
      clearSelection();
    }
  }, [
    editText,
    onRegenerate,
    retryBlocked,
    canEdit,
    editModelId,
    currentPrompt,
    currentAspect,
    modelId,
    activeMask,
    buildEdit,
    clearSelection,
    runRevision,
  ]);

  const handleVariation = useCallback(async () => {
    if (!onRegenerate || retryBlocked || !canEdit) return;
    setGenerating(true);
    setGenError(null);
    let edit: ImageEditRequest;
    try {
      edit = await buildEdit('variation');
    } catch (err) {
      setGenError(toUserMessage(err, 'Could not prepare this image for editing. Try again.'));
      setGenerating(false);
      return;
    }
    setGenerating(false);
    await runRevision({
      prompt: currentPrompt,
      aspectRatio: currentAspect,
      modelId: editModelId,
      edit,
    });
  }, [
    onRegenerate,
    retryBlocked,
    canEdit,
    buildEdit,
    currentPrompt,
    currentAspect,
    editModelId,
    runRevision,
  ]);

  const handleDownload = useCallback(
    () => void downloadImage(currentUrl, `ai-image-${Date.now()}`),
    [currentUrl],
  );

  // Escape, the Tab boundary and focus return are the dialog contract this
  // panel claims with role="dialog" aria-modal; the aspect popup claims the
  // menu contract separately.
  useDialogKeyboard({ open: true, onClose, panelRef, closeOnEscape: !showAspectMenu });
  useMenuKeyboard({
    open: showAspectMenu,
    onClose: closeAspectMenu,
    panelRef: aspectMenuRef,
    triggerRef: aspectTriggerRef,
    itemSelector: '[role="menuitemradio"]',
  });

  return (
    <>
      <div
        className="fixed inset-0 z-[var(--z-overlay)] bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Revise this image"
        className={cn(
          'flex flex-col border-s border-border/30',
          'bg-card/95 backdrop-blur-xl',
          'fixed inset-y-0 end-0 z-[var(--z-overlay-panel)] w-full sm:max-w-[480px]',
          'animate-in slide-in-from-right duration-moved',
        )}
      >
        <div className="flex items-center justify-between border-b border-border/30 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="truncate text-h5 text-foreground">{titleText} image</h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="relative">
              <button
                ref={aspectTriggerRef}
                type="button"
                onClick={() => setShowAspectMenu((p) => !p)}
                disabled={generating || retryBlocked}
                className={cn(
                  'flex h-7 items-center gap-1 rounded-lg border border-border/40 px-2 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground',
                  (generating || retryBlocked) && 'cursor-not-allowed opacity-50',
                )}
                aria-haspopup="menu"
                aria-expanded={showAspectMenu}
                aria-label="Aspect ratio"
                title="Generate this image with a different aspect ratio"
              >
                {aspectOptions.find((option) => option.id === currentAspect)?.label ?? 'Aspect'}
                <ChevronDown className="h-3 w-3" />
              </button>
              {showAspectMenu && (
                <div
                  ref={aspectMenuRef}
                  role="menu"
                  aria-label="Aspect ratio"
                  className="absolute end-0 top-full z-[var(--z-dropdown)] mt-1 w-44 rounded-xl border border-border/60 bg-popover/95 p-1 shadow-e4 backdrop-blur-xl"
                >
                  {aspectOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={currentAspect === opt.id}
                      onClick={() => void handleAspectChange(opt.id)}
                      disabled={generating || retryBlocked}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                        (generating || retryBlocked) && 'cursor-not-allowed opacity-50',
                        currentAspect === opt.id
                          ? 'bg-primary/10 text-primary'
                          : 'hover:bg-muted/60',
                      )}
                    >
                      <span className="flex-1 text-start">{opt.label}</span>
                      {currentAspect === opt.id && (
                        <Check className="h-3 w-3 shrink-0 text-primary" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onShare}
              className="flex h-7 items-center gap-1 rounded-lg border border-border/40 px-2 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <Share2 className="h-3 w-3" />
              <span>Share</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/40 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
              aria-label="Download"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center overflow-hidden bg-muted/40 p-4">
          {/* The image itself carries the new prompt as its alt text, which a
              screen reader only reaches by navigating to it. This says, at the
              moment it happens, that the request started and that it landed. */}
          <p className="sr-only" role="status" aria-live="polite">
            {generating ? 'Generating a new version of this image' : revisionAnnouncement}
          </p>
          {generating ? (
            <GeneratingCard aspectRatio={currentAspect} modelId={modelId} />
          ) : selecting ? (
            <RegionSelector
              key={selectionKey}
              imageUrl={currentUrl}
              onMaskChange={setSelectionMask}
            />
          ) : (
            <img
              src={currentUrl}
              alt="Generated image"
              className="max-h-full max-w-full rounded-xl object-contain shadow-lg"
            />
          )}
          {genError && (
            <p className="mt-2 text-xs text-[var(--chat-destructive-text)]" role="alert">
              {genError}
            </p>
          )}
        </div>

        <div className="border-t border-border/30 p-3 space-y-2">
          <p className="px-1 text-caption leading-snug text-muted-foreground">
            {canEdit
              ? selecting
                ? 'Paint over the part to change, then describe the change. The area guides the edit, so nearby content may change too. Check the rest of the image.'
                : 'Describing a change edits the image above. Select an area to focus the change on part of it, or pick a new shape to extend it.'
              : 'Describing a change generates a new image from the updated description. The image above is not modified.'}
            {alternativeEditModel ? ` Edits use ${alternativeEditModel.label}.` : ''}
          </p>

          <div className="flex flex-wrap items-center gap-2 px-1">
            <button
              type="button"
              onClick={() => void handleVariation()}
              disabled={!canEdit || generating || retryBlocked}
              title={
                canEdit
                  ? 'A new take on the image above'
                  : 'This image model cannot revise an existing image'
              }
              className={cn(
                'flex h-7 items-center rounded-lg border border-border/40 px-2.5 text-xs text-muted-foreground transition-colors',
                !canEdit || generating || retryBlocked
                  ? 'cursor-not-allowed opacity-50'
                  : 'hover:bg-muted/60 hover:text-foreground',
              )}
            >
              Variation
            </button>

            {canEdit ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (selecting) clearSelection();
                    setSelecting((value) => !value);
                  }}
                  disabled={generating || retryBlocked || (Boolean(maskFile) && !selecting)}
                  title={
                    maskFile && !selecting
                      ? 'Remove the attached mask to paint an area instead'
                      : undefined
                  }
                  aria-pressed={selecting}
                  className={cn(
                    'flex h-7 items-center rounded-lg border px-2.5 text-xs transition-colors',
                    selecting
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border/40 text-muted-foreground',
                    generating || retryBlocked || (maskFile && !selecting)
                      ? 'cursor-not-allowed opacity-50'
                      : 'hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  {selecting ? 'Cancel selection' : 'Select area'}
                </button>
                {selecting && selectionMask ? (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="flex h-7 items-center rounded-lg border border-border/40 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                  >
                    Clear selection
                  </button>
                ) : null}
                <input
                  ref={maskInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label="Mask image"
                  onChange={(e) => {
                    setMaskFile(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => maskInputRef.current?.click()}
                  disabled={generating || retryBlocked || selecting}
                  title={
                    selecting
                      ? 'Cancel the area selection to attach a mask instead'
                      : 'Attach a PNG the same size as this image, transparent where the model should redraw'
                  }
                  className={cn(
                    'flex h-7 items-center rounded-lg border border-border/40 px-2.5 text-xs text-muted-foreground transition-colors',
                    generating || retryBlocked || selecting
                      ? 'cursor-not-allowed opacity-50'
                      : 'hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  {maskFile ? 'Replace mask' : 'Add mask'}
                </button>
                {maskFile ? (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <span className="max-w-[160px] truncate">{maskFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setMaskFile(null)}
                      aria-label="Remove mask"
                      className="rounded-full p-0.5 hover:bg-muted/60 hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ) : null}
              </>
            ) : (
              <span className="text-xs text-muted-foreground">
                This model cannot edit an existing image
              </span>
            )}
          </div>

          {retryBlocked && retryLabel ? (
            <p className="px-1 text-xs font-medium text-warning-text" aria-live="polite">
              {retryLabel} before generating another version.
            </p>
          ) : null}

          <div className="flex items-center gap-2 rounded-xl border border-border/40 bg-[var(--chat-bg-elevated)] px-3 py-2">
            <input
              ref={editInputRef}
              type="text"
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !isImeComposingKey(e.nativeEvent)) {
                  e.preventDefault();
                  void handleDescribeEdit();
                }
              }}
              placeholder={
                canEdit
                  ? 'Describe a change to this image...'
                  : 'Describe a change to generate a new version...'
              }
              disabled={generating || retryBlocked}
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => void handleDescribeEdit()}
              disabled={generating || retryBlocked || !editText.trim()}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-full transition-colors',
                editText.trim() && !generating && !retryBlocked
                  ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                  : 'text-muted-foreground cursor-not-allowed',
              )}
              aria-label={
                canEdit
                  ? 'Apply this change to the image'
                  : 'Generate a new version with this change'
              }
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

const MEDIA_MAX_RETRIES = 2;

interface ResultCardProps {
  imageUrl: string;
  prompt: string;
  modelId?: string;
  aspectRatio?: ImageAspectRatio;
  version?: { index: number; total: number; onPrevious: () => void; onNext: () => void };
  onEdit?: () => void;
  onExpand?: () => void;
  onShare: () => void;
  onKeep?: () => void;
}

function ResultCard({
  imageUrl,
  prompt,
  modelId,
  aspectRatio,
  version,
  onEdit,
  onExpand,
  onShare,
  onKeep,
}: ResultCardProps) {
  const { t } = useUiTranslation('chat');
  const modelLabel = getImageModelLabel(modelId);
  const showModelName = useSettingsStore((state) => state.showModelName);
  const ratioText = aspectRatio && aspectRatio !== 'auto' ? aspectRatio : null;
  const captionText =
    modelLabel && showModelName
      ? `Generated with ${modelLabel}${ratioText ? ` · ${ratioText}` : ''}`
      : ratioText;
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  const imgError = failedImage === imageUrl;
  const imgLoaded = loadedImage === imageUrl;
  const imageRef = useCallback(
    (element: HTMLImageElement | null) => {
      if (element?.complete && element.naturalWidth > 0) setLoadedImage(imageUrl);
    },
    [imageUrl],
  );
  const [imgAttempt, setImgAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const morePanelRef = useRef<HTMLDivElement>(null);
  const closeMore = useCallback(() => setShowMore(false), []);

  const handleCopy = useCallback(async () => {
    try {
      await copyImage(imageUrl);
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 4000);
    }
  }, [imageUrl]);

  const handleDownload = useCallback(
    () => void downloadImage(imageUrl, `ai-image-${Date.now()}`),
    [imageUrl],
  );

  useEffect(() => {
    if (!showMore) return;
    const handler = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setShowMore(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMore]);

  useMenuKeyboard({
    open: showMore,
    onClose: closeMore,
    panelRef: morePanelRef,
    triggerRef: moreTriggerRef,
  });

  return (
    <div className="mt-3 w-full max-w-[420px]">
      <div
        className={cn(
          'group relative overflow-hidden rounded-2xl border border-border/30 bg-muted/20',
          !imgError && !imgLoaded && imageAspectClass(aspectRatio),
        )}
        data-generated-image-state={imgError ? 'failed' : imgLoaded ? 'loaded' : 'loading'}
      >
        {imgError ? (
          <div
            className="flex h-[280px] flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            Image failed to load
            {imgAttempt < MEDIA_MAX_RETRIES ? (
              <button
                type="button"
                onClick={() => {
                  setImgAttempt((current) => current + 1);
                  setFailedImage(null);
                  setLoadedImage(null);
                }}
                className="rounded-full border border-border/60 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            className={cn(
              'block w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              // A transparent image shows the checkerboard image tools use; an
              // opaque one covers it completely.
              imgLoaded && TRANSPARENCY_CHECKERBOARD_CLASS,
            )}
            onClick={onExpand}
            disabled={!onExpand || !imgLoaded}
            aria-label="Open image"
          >
            <img
              key={`${imageUrl}-${imgAttempt}`}
              ref={imageRef}
              src={imageUrl}
              alt={prompt}
              className="w-full object-contain"
              style={{ maxHeight: 420 }}
              onLoad={() => setLoadedImage(imageUrl)}
              onError={() => {
                setFailedImage(imageUrl);
                setLoadedImage(null);
              }}
            />
          </button>
        )}

        {!imgError && !imgLoaded ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Spinner size="sm" aria-label={t('markdown.loadingImage', 'Loading image')} />
          </div>
        ) : null}

        {!imgError && (
          <div className="pointer-events-none absolute inset-0 hidden flex-col justify-end opacity-0 transition-opacity duration-quick [@media(hover:hover)]:flex [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-has-[:focus-visible]:opacity-100">
            <div className="relative flex items-center justify-between px-3 pb-3">
              {onEdit ? (
                <button
                  type="button"
                  onClick={onEdit}
                  className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/75"
                  title="Revise this image"
                >
                  <Pencil className="h-3 w-3" />
                  New version
                </button>
              ) : null}

              <button
                type="button"
                onClick={onShare}
                className="pointer-events-auto ms-auto flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/75"
                aria-label="Share image"
              >
                <Share2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-1.5 flex items-center gap-1">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          aria-label={copyFailed ? 'Copying the image failed' : 'Copy image'}
          title="Copy image"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-primary" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">
            {copyFailed ? 'Copy failed' : copied ? 'Copied' : 'Copy'}
          </span>
        </button>

        <div className="relative" ref={moreRef}>
          <button
            ref={moreTriggerRef}
            type="button"
            onClick={() => setShowMore((p) => !p)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={showMore}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {showMore && (
            <div
              ref={morePanelRef}
              role="menu"
              aria-label="More actions"
              className="absolute bottom-full start-0 z-[var(--z-dropdown)] mb-1 w-40 rounded-xl border border-border/60 bg-popover/95 p-1 shadow-e4 backdrop-blur-xl"
            >
              {modelLabel && (
                <p
                  data-testid="image-model-details"
                  className="truncate px-3 py-1.5 text-caption text-muted-foreground"
                >
                  {`Made with ${modelLabel}`}
                </p>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  handleDownload();
                  setShowMore(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs transition-colors hover:bg-muted/60"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onShare();
                  setShowMore(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs transition-colors hover:bg-muted/60"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
              {onEdit && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onEdit();
                    setShowMore(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs transition-colors hover:bg-muted/60"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  New version
                </button>
              )}
              {onKeep && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onKeep();
                    setShowMore(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs transition-colors hover:bg-muted/60"
                >
                  <Library className="h-3.5 w-3.5" />
                  Save to Library
                </button>
              )}
            </div>
          )}
        </div>

        {version && (
          <div className="flex shrink-0 items-center" role="group" aria-label="Image versions">
            <button
              type="button"
              onClick={version.onPrevious}
              disabled={version.index === 0}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-11"
              aria-label="Previous version"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span
              className="whitespace-nowrap px-1 text-xs tabular-nums text-muted-foreground"
              aria-live="polite"
            >
              {version.index + 1} / {version.total}
            </span>
            <button
              type="button"
              onClick={version.onNext}
              disabled={version.index === version.total - 1}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-11"
              aria-label="Next version"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {captionText && (
          <span className="ms-auto truncate pe-1 text-caption text-muted-foreground">
            {captionText}
          </span>
        )}
      </div>
    </div>
  );
}

export function ImageGenerationCard({
  imageUrl,
  isGenerating = !imageUrl,
  prompt = '',
  aspectRatio: requestedAspectRatio,
  modelId,
  retryAt,
  previousVersions,
  reasonShown = false,
  onRegenerate,
}: ImageGenerationCardProps) {
  const aspectRatio = requestedAspectRatio ?? '1:1';
  const [showEdit, setShowEdit] = useState(false);
  const [showLightbox, setShowLightbox] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [keptAssetId, setKeptAssetId] = useState<string | null>(null);
  const inTemporaryChat = useChatStore((state) => {
    const id = state.activeConversationId;
    return id ? state.conversations.find((c) => c.id === id)?.isTemporary === true : false;
  });
  const retryAspectRatio = normalizeImageAspectRatioForModel(modelId, aspectRatio);
  const [retryClockMs, setRetryClockMs] = useState<number | null>(null);

  useEffect(() => {
    if (!retryAt || !Number.isFinite(Date.parse(retryAt))) return;
    const updateClock = () => setRetryClockMs(Date.now());
    updateClock();
    const interval = window.setInterval(updateClock, 1_000);
    return () => window.clearInterval(interval);
  }, [retryAt]);

  const retryTimestampMs = retryAt ? Date.parse(retryAt) : Number.NaN;
  const retryDeltaMs = retryClockMs === null ? Number.NaN : retryTimestampMs - retryClockMs;
  const retryWindowIsBounded = retryDeltaMs <= 5 * 60_000;
  const retryBlocked =
    Number.isFinite(retryTimestampMs) &&
    (retryClockMs === null || (retryDeltaMs > 0 && retryWindowIsBounded));
  const retrySecondsRemaining =
    retryClockMs === null || !retryBlocked ? 0 : Math.max(1, Math.ceil(retryDeltaMs / 1_000));
  const retryLabel = retryBlocked
    ? retryClockMs === null
      ? 'Try again shortly'
      : `Try again in ${retrySecondsRemaining}s`
    : undefined;

  const [liveUrl, setLiveUrl] = useState(imageUrl);
  const [livePrompt, setLivePrompt] = useState(prompt);
  const [liveAspect, setLiveAspect] = useState<ImageAspectRatio>(() =>
    normalizeImageAspectRatioForModel(modelId, aspectRatio),
  );

  useEffect(() => {
    if (imageUrl) setLiveUrl(imageUrl);
  }, [imageUrl]);
  useEffect(() => {
    if (prompt) setLivePrompt(prompt);
  }, [prompt]);
  useEffect(() => {
    setLiveAspect(normalizeImageAspectRatioForModel(modelId, aspectRatio));
  }, [aspectRatio, modelId]);

  const handleImageUpdated = useCallback(
    (newUrl: string, newAspect: ImageAspectRatio, newPrompt: string) => {
      setLiveUrl(newUrl);
      setLiveAspect(newAspect);
      setLivePrompt(newPrompt);
    },
    [],
  );

  const [viewedVersion, setViewedVersion] = useState<number | null>(null);
  useEffect(() => {
    setViewedVersion(null);
  }, [liveUrl]);

  if (!imageUrl && isGenerating) {
    return <GeneratingCard aspectRatio={aspectRatio} capHeight modelId={modelId} />;
  }

  if (!imageUrl) {
    return (
      <div
        className="mt-3 flex w-full max-w-[420px] items-center justify-between gap-3 rounded-xl border border-border/50 bg-muted/20 px-4 py-3"
        role="status"
        aria-label="Image generation stopped"
      >
        <div>
          {reasonShown ? null : (
            <span className="text-sm text-muted-foreground">
              Image generation stopped before a result was received.
            </span>
          )}
          {retryAspectRatio !== aspectRatio && (
            <p className="mt-1 text-xs text-muted-foreground">
              The saved {aspectRatio} ratio is unavailable for this model. Retry will use Auto.
            </p>
          )}
        </div>
        {onRegenerate && prompt ? (
          <button
            type="button"
            className="shrink-0 rounded-lg border border-border/60 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={retryBlocked}
            aria-live="polite"
            onClick={() => {
              if (retryBlocked) return;
              void onRegenerate({
                prompt,
                aspectRatio: retryAspectRatio,
                modelId,
              }).catch(() => undefined);
            }}
          >
            {retryLabel ?? 'Try again'}
          </button>
        ) : null}
      </div>
    );
  }

  const earlierVersions = previousVersions ?? [];
  const versionCount = earlierVersions.length + 1;
  const versionIndex = viewedVersion ?? versionCount - 1;
  const shownVersion = viewedVersion === null ? undefined : earlierVersions[viewedVersion];
  const selectedUrl = shownVersion?.imageUrl ?? liveUrl ?? imageUrl;
  const selectedPrompt = shownVersion?.prompt ?? livePrompt;
  const selectedAspect = shownVersion?.aspect
    ? (shownVersion.aspect as ImageAspectRatio)
    : liveAspect;
  const selectedAssetId = mediaAssetIdFromUrl(selectedUrl);
  const selectedKeepableAssetId =
    inTemporaryChat && selectedAssetId && selectedAssetId !== keptAssetId ? selectedAssetId : null;

  return (
    <>
      <ResultCard
        imageUrl={selectedUrl}
        prompt={selectedPrompt}
        modelId={shownVersion ? shownVersion.model : modelId}
        {...(shownVersion
          ? shownVersion.aspect
            ? { aspectRatio: shownVersion.aspect as ImageAspectRatio }
            : {}
          : requestedAspectRatio
            ? { aspectRatio: liveAspect }
            : {})}
        {...(versionCount > 1
          ? {
              version: {
                index: versionIndex,
                total: versionCount,
                onPrevious: () => setViewedVersion(Math.max(0, versionIndex - 1)),
                onNext: () =>
                  setViewedVersion(versionIndex + 1 >= versionCount - 1 ? null : versionIndex + 1),
              },
            }
          : {})}
        {...(onRegenerate ? { onEdit: () => setShowEdit(true) } : {})}
        onExpand={() => setShowLightbox(true)}
        onShare={() => setShowShare(true)}
        {...(selectedKeepableAssetId
          ? {
              onKeep: () => {
                void keepTemporaryChatMedia(selectedKeepableAssetId)
                  .then(() => {
                    setKeptAssetId(selectedKeepableAssetId);
                    toast.success('Saved to your Library. It stays after this chat is gone.');
                  })
                  .catch((error: unknown) =>
                    toast.error(
                      toUserMessage(error, 'This image could not be saved to your Library.'),
                    ),
                  );
              },
            }
          : {})}
      />

      {showLightbox && (
        <ImageLightbox
          images={[{ src: selectedUrl, alt: selectedPrompt }]}
          onClose={() => setShowLightbox(false)}
          {...(onRegenerate
            ? {
                onEdit: () => {
                  setShowLightbox(false);
                  setShowEdit(true);
                },
              }
            : {})}
        />
      )}

      {showEdit && (
        <EditPanel
          imageUrl={selectedUrl}
          prompt={selectedPrompt}
          aspectRatio={selectedAspect}
          modelId={modelId}
          retryBlocked={retryBlocked}
          retryLabel={retryLabel}
          onClose={() => setShowEdit(false)}
          onShare={() => {
            setShowEdit(false);
            setShowShare(true);
          }}
          onRegenerate={onRegenerate}
          onImageUpdated={handleImageUpdated}
        />
      )}

      {showShare && (
        <ShareModal
          imageUrl={selectedUrl}
          prompt={selectedPrompt}
          onClose={() => setShowShare(false)}
        />
      )}
    </>
  );
}
