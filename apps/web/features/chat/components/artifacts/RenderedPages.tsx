'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Spinner } from '@agiworkforce/ui';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { filePagePreviewPath, type FilePagePreviewManifest } from '@agiworkforce/cloud-contracts';
import { cn } from '@shared/lib/utils';

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const DEFAULT_ZOOM_INDEX = 2;
const PAGE_WIDTH_REM = 56;
const LAZY_LOAD_MARGIN = '800px';

type PageUrls = Record<number, string | null>;

function usePageImages(fileId: string): { urls: PageUrls; load: (page: number) => void } {
  const [urls, setUrls] = useState<PageUrls>({});
  const requested = useRef(new Set<number>());
  const created = useRef<string[]>([]);

  useEffect(() => {
    const objectUrls = created.current;
    return () => {
      for (const url of objectUrls) URL.revokeObjectURL(url);
      objectUrls.length = 0;
    };
  }, []);

  const load = useCallback(
    (page: number) => {
      if (requested.current.has(page)) return;
      requested.current.add(page);
      fetch(filePagePreviewPath(fileId, page), { credentials: 'same-origin' })
        .then((response) =>
          response.ok ? response.blob() : Promise.reject(new Error(`HTTP ${response.status}`)),
        )
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          created.current.push(url);
          setUrls((held) => ({ ...held, [page]: url }));
        })
        .catch(() => setUrls((held) => ({ ...held, [page]: null })));
    },
    [fileId],
  );

  return { urls, load };
}

type PageImages = ReturnType<typeof usePageImages>;

function PageImage({
  images,
  page,
  width,
  height,
  label,
  lazy = false,
  className,
}: {
  images: PageImages;
  page: number;
  width: number;
  height: number;
  label: string;
  lazy?: boolean;
  className?: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const { load } = images;

  useEffect(() => {
    const element = frame.current;
    if (!lazy || !element || typeof IntersectionObserver === 'undefined') {
      load(page);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          load(page);
          observer.disconnect();
        }
      },
      { rootMargin: LAZY_LOAD_MARGIN },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [lazy, load, page]);

  const url = images.urls[page];
  const loadError = url === null;
  return (
    <div
      ref={frame}
      className={cn('relative w-full overflow-hidden bg-muted', className)}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      {url ? (
        <img src={url} alt={label} draggable={false} className="block h-full w-full" />
      ) : loadError ? (
        <p className="flex h-full items-center justify-center px-3 text-center text-xs text-muted-foreground">
          This page could not be loaded.
        </p>
      ) : (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size="sm" aria-label={label} />
        </span>
      )}
    </div>
  );
}

function ZoomControls({ index, onChange }: { index: number; onChange: (index: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onChange(index - 1)}
        disabled={index <= 0}
        aria-label="Zoom out"
        className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--chat-surface-hover)] disabled:opacity-30 sm:h-8 sm:w-8"
      >
        <ZoomOut className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="w-10 text-center text-xs tabular-nums text-muted-foreground">
        {Math.round(ZOOM_STEPS[index]! * 100)}%
      </span>
      <button
        type="button"
        onClick={() => onChange(index + 1)}
        disabled={index >= ZOOM_STEPS.length - 1}
        aria-label="Zoom in"
        className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--chat-surface-hover)] disabled:opacity-30 sm:h-8 sm:w-8"
      >
        <ZoomIn className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function clampZoom(index: number): number {
  return Math.min(Math.max(index, 0), ZOOM_STEPS.length - 1);
}

export interface RenderedPagesProps {
  fileId: string;
  title: string;
  manifest: FilePagePreviewManifest;
  layout: 'deck' | 'pages';
  className?: string;
}

function RenderedDeck({ fileId, title, manifest, className }: Omit<RenderedPagesProps, 'layout'>) {
  const images = usePageImages(fileId);
  const [current, setCurrent] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(DEFAULT_ZOOM_INDEX);
  const total = manifest.pages.length;
  const shown = manifest.pages[Math.min(current, total - 1)]!;
  const go = (next: number) => setCurrent(Math.min(Math.max(next, 0), total - 1));
  const zoom = ZOOM_STEPS[zoomIndex]!;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      go(current + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      go(current - 1);
    }
  };

  return (
    <div
      className={cn(
        'flex h-full w-full flex-col gap-3 overflow-hidden p-3 outline-none',
        className,
      )}
      tabIndex={0}
      role="group"
      aria-label={`${title}, slide ${shown.page} of ${manifest.totalPages}`}
      onKeyDown={onKeyDown}
      data-testid="rendered-deck"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="rounded-full bg-muted px-2.5 py-0.5 text-xs tabular-nums text-muted-foreground"
          data-testid="rendered-page-indicator"
        >
          Slide {shown.page} / {manifest.totalPages}
        </span>
        <ZoomControls index={zoomIndex} onChange={(next) => setZoomIndex(clampZoom(next))} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <div
          className="mx-auto"
          style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * PAGE_WIDTH_REM}rem` }}
        >
          <PageImage
            key={shown.page}
            images={images}
            page={shown.page}
            width={shown.width}
            height={shown.height}
            label={`${title}, slide ${shown.page}`}
            className="rounded-lg border border-border/40"
          />
        </div>
      </div>
      <nav aria-label="Slides" className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => go(current - 1)}
          disabled={current === 0}
          aria-label="Previous slide"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--chat-surface-hover)] disabled:opacity-30 sm:h-8 sm:w-8"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <ol
          className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1"
          data-testid="rendered-thumbnails"
        >
          {manifest.pages.map((entry, position) => (
            <li key={entry.page} className="w-28 shrink-0">
              <button
                type="button"
                onClick={() => go(position)}
                aria-current={position === current ? 'true' : undefined}
                aria-label={`Slide ${entry.page}`}
                className={cn(
                  'block w-full overflow-hidden rounded-md border-2 transition-colors',
                  position === current
                    ? 'border-[var(--chat-accent-primary)]'
                    : 'border-transparent hover:border-[var(--chat-border-strong)]',
                )}
              >
                <PageImage
                  images={images}
                  page={entry.page}
                  width={entry.width}
                  height={entry.height}
                  label=""
                  lazy
                />
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => go(current + 1)}
          disabled={current >= total - 1}
          aria-label="Next slide"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--chat-surface-hover)] disabled:opacity-30 sm:h-8 sm:w-8"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </nav>
      {manifest.totalPages > total ? (
        <p className="text-center text-xs text-muted-foreground">
          Showing the first {total} of {manifest.totalPages} slides. Download the file to see the
          rest.
        </p>
      ) : null}
    </div>
  );
}

function RenderedStack({ fileId, title, manifest, className }: Omit<RenderedPagesProps, 'layout'>) {
  const images = usePageImages(fileId);
  const [zoomIndex, setZoomIndex] = useState(DEFAULT_ZOOM_INDEX);
  const [current, setCurrent] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const frames = useRef(new Map<number, HTMLLIElement>());
  const zoom = ZOOM_STEPS[zoomIndex]!;

  const trackCurrentPage = useCallback(() => {
    const root = scroller.current;
    if (!root) return;
    const rootTop = root.getBoundingClientRect().top;
    const threshold = root.clientHeight * 0.4;
    let visible = manifest.pages[0]?.page ?? 1;
    for (const entry of manifest.pages) {
      const frame = frames.current.get(entry.page);
      if (frame && frame.getBoundingClientRect().top - rootTop <= threshold) visible = entry.page;
    }
    setCurrent(visible);
  }, [manifest.pages]);

  return (
    <div
      className={cn('flex h-full w-full flex-col bg-muted/20', className)}
      data-testid="rendered-pages"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border bg-background px-3 py-1">
        <span
          className="rounded-full bg-muted px-2.5 py-0.5 text-xs tabular-nums text-muted-foreground"
          data-testid="rendered-page-indicator"
        >
          Page {current} / {manifest.totalPages}
        </span>
        <ZoomControls index={zoomIndex} onChange={(next) => setZoomIndex(clampZoom(next))} />
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto" onScroll={trackCurrentPage}>
        <ol
          className="mx-auto flex flex-col gap-3 p-3"
          style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * PAGE_WIDTH_REM}rem` }}
        >
          {manifest.pages.map((entry) => (
            <li
              key={entry.page}
              ref={(element) => {
                if (element) frames.current.set(entry.page, element);
                else frames.current.delete(entry.page);
              }}
            >
              <PageImage
                images={images}
                page={entry.page}
                width={entry.width}
                height={entry.height}
                label={`${title}, page ${entry.page}`}
                lazy
                className="rounded-sm border border-border/40 shadow-sm"
              />
            </li>
          ))}
        </ol>
        {manifest.totalPages > manifest.pages.length ? (
          <p className="px-3 pb-4 text-center text-xs text-muted-foreground">
            Showing the first {manifest.pages.length} of {manifest.totalPages} pages. Download the
            file to read the rest.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function RenderedPages({ layout, ...props }: RenderedPagesProps) {
  return layout === 'deck' ? <RenderedDeck {...props} /> : <RenderedStack {...props} />;
}
