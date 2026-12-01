'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Pencil,
} from 'lucide-react';
import { cn } from '@shared/lib/utils';
import { useDialogKeyboard } from '@agiworkforce/ui';

export interface LightboxImage {
  src: string;
  alt?: string;
  downloadFilename?: string;
}

interface ImageLightboxProps {
  images: LightboxImage[];
  initialIndex?: number;
  onClose: () => void;
  /** Offered for a picture that can be changed from here, such as a generated image. */
  onEdit?: () => void;
}

const ZOOM_STEP = 0.25;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const DEFAULT_ZOOM = 1;

export function ImageLightbox({ images, initialIndex = 0, onClose, onEdit }: ImageLightboxProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const count = images.length;
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(initialIndex, 0), Math.max(count - 1, 0)),
  );

  const current = images[Math.min(index, Math.max(count - 1, 0))];
  const canNavigate = count > 1;

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      setIndex(((next % count) + count) % count);
      setZoom(DEFAULT_ZOOM);
    },
    [count],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && canNavigate) {
        setIndex((i) => (i - 1 + count) % count);
        setZoom(DEFAULT_ZOOM);
      } else if (e.key === 'ArrowRight' && canNavigate) {
        setIndex((i) => (i + 1) % count);
        setZoom(DEFAULT_ZOOM);
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(z + ZOOM_STEP, MAX_ZOOM));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(z - ZOOM_STEP, MIN_ZOOM));
      } else if (e.key === '0') {
        setZoom(DEFAULT_ZOOM);
      }
    },
    [canNavigate, count],
  );

  useDialogKeyboard({ open: true, onClose, panelRef });

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [handleKeyDown]);

  const handleDownload = useCallback(() => {
    if (!current) return;
    const link = document.createElement('a');
    link.href = current.src;
    // A stored file names itself (with the right extension) in Content-Disposition;
    // only an inline image needs a name made here.
    link.download =
      current.downloadFilename ??
      (current.src.startsWith('/api/files/') ? '' : `image-${Date.now()}.png`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [current]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget) {
        onClose();
      }
    },
    [onClose],
  );

  if (!current || typeof document === 'undefined') return null;

  const viewer = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Image preview"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/80 backdrop-blur-sm"
      onClick={handleBackdropClick}
    >
      <div className="absolute top-4 right-4 z-[var(--z-control)] flex items-center gap-2">
        {canNavigate && (
          <span
            className="mr-1 min-w-[3.5rem] text-center text-xs font-medium text-white/70"
            aria-live="polite"
          >
            {index + 1} of {count}
          </span>
        )}

        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(z - ZOOM_STEP, MIN_ZOOM))}
          disabled={zoom <= MIN_ZOOM}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full',
            'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
            'disabled:opacity-30 disabled:cursor-not-allowed',
          )}
          aria-label="Zoom out"
        >
          <ZoomOut className="h-4 w-4" />
        </button>

        <span className="min-w-[3rem] text-center text-xs font-medium text-white/70">
          {Math.round(zoom * 100)}%
        </span>

        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(z + ZOOM_STEP, MAX_ZOOM))}
          disabled={zoom >= MAX_ZOOM}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full',
            'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
            'disabled:opacity-30 disabled:cursor-not-allowed',
          )}
          aria-label="Zoom in"
        >
          <ZoomIn className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => setZoom(DEFAULT_ZOOM)}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full',
            'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
          )}
          aria-label="Reset zoom"
        >
          <RotateCcw className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px bg-white/20" />

        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className={cn(
              'flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium',
              'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
            )}
            aria-label="Edit image"
          >
            <Pencil className="h-4 w-4" />
            Edit
          </button>
        )}

        <button
          type="button"
          onClick={handleDownload}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full',
            'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
          )}
          aria-label="Download image"
        >
          <Download className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onClose}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full',
            'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
          )}
          aria-label="Close preview"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Previous / next. Rendered outside the image container so they stay put
          while the image scrolls under zoom. */}
      {canNavigate && (
        <>
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            className={cn(
              'absolute left-4 top-1/2 z-[var(--z-control)] -translate-y-1/2',
              'flex h-11 w-11 items-center justify-center rounded-full',
              'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
            )}
            aria-label="Previous image"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            className={cn(
              'absolute right-4 top-1/2 z-[var(--z-control)] -translate-y-1/2',
              'flex h-11 w-11 items-center justify-center rounded-full',
              'bg-white/10 text-[color:var(--scrim-on-fill)] hover:bg-white/20 transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
            )}
            aria-label="Next image"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}

      <div className="flex max-h-[90vh] max-w-[90vw] items-center justify-center overflow-auto">
        <img
          key={current.src}
          src={current.src}
          alt={current.alt ?? 'Image preview'}
          className="transition-transform duration-quick ease-standard"
          style={{
            transform: `scale(${zoom})`,
            maxWidth: '90vw',
            maxHeight: '85vh',
            objectFit: 'contain',
          }}
          draggable={false}
        />
      </div>
    </div>
  );

  // The transcript positions each row with a transform, which makes that row
  // the containing block of a fixed descendant: mounted in place, this viewer
  // is sized to the message and later rows paint over it.
  return createPortal(viewer, document.body);
}
