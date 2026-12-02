'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Spinner,
} from '@agiworkforce/ui';
import { ChevronDown, ChevronLeft, ChevronRight, Play, ZoomIn, ZoomOut } from 'lucide-react';
import { filePagePreviewPath, type FilePagePreviewManifest } from '@agiworkforce/cloud-contracts';
import { cn } from '@shared/lib/utils';

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const DEFAULT_ZOOM_INDEX = 2;
const PAGE_WIDTH_REM = 56;
const LAZY_LOAD_MARGIN = '800px';
const VISIBLE_PAGE_THRESHOLD = 0.4;

const DECK_ZOOMS = [
  { id: 'fit', label: 'Fit', scale: 1 },
  { id: '125', label: '125%', scale: 1.25 },
  { id: '150', label: '150%', scale: 1.5 },
  { id: '200', label: '200%', scale: 2 },
] as const;

type DeckZoomId = (typeof DECK_ZOOMS)[number]['id'];
type ManifestPage = FilePagePreviewManifest['pages'][number];
type PageUrls = Record<number, string | null>;
type VisiblePageRule = 'threshold' | 'progress';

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

function probeLine(root: HTMLElement, rule: VisiblePageRule): number {
  if (rule === 'threshold') return root.clientHeight * VISIBLE_PAGE_THRESHOLD;
  const range = root.scrollHeight - root.clientHeight;
  return range > 0 ? (root.scrollTop / range) * root.clientHeight : 0;
}

function useVisiblePage(pages: readonly ManifestPage[], rule: VisiblePageRule) {
  const scroller = useRef<HTMLDivElement>(null);
  const frames = useRef(new Map<number, HTMLLIElement>());
  const [current, setCurrent] = useState(pages[0]?.page ?? 1);

  const track = useCallback(() => {
    const root = scroller.current;
    if (!root) return;
    const rootTop = root.getBoundingClientRect().top;
    const probe = probeLine(root, rule);
    let visible = pages[0]?.page ?? 1;
    for (const entry of pages) {
      const frame = frames.current.get(entry.page);
      if (frame && frame.getBoundingClientRect().top - rootTop <= probe) visible = entry.page;
    }
    setCurrent(visible);
  }, [pages, rule]);

  const frameRef = (page: number) => (element: HTMLLIElement | null) => {
    if (element) frames.current.set(page, element);
    else frames.current.delete(page);
  };

  const reveal = useCallback((page: number) => {
    const root = scroller.current;
    const frame = frames.current.get(page);
    if (root && frame) {
      root.scrollTop += frame.getBoundingClientRect().top - root.getBoundingClientRect().top;
    }
    setCurrent(page);
  }, []);

  return { scroller, frameRef, current, track, reveal };
}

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
        <p className="flex h-full items-center justify-center px-3 text-center text-sm text-muted-foreground">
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

function DeckZoomMenu({
  value,
  onChange,
}: {
  value: DeckZoomId;
  onChange: (value: DeckZoomId) => void;
}) {
  const selected = DECK_ZOOMS.find((zoom) => zoom.id === value) ?? DECK_ZOOMS[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1 px-2 text-sm text-muted-foreground pointer-coarse:h-11"
          aria-label={`Zoom: ${selected.label}`}
        >
          {selected.label}
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const zoom = DECK_ZOOMS.find((candidate) => candidate.id === next);
            if (zoom) onChange(zoom.id);
          }}
        >
          {DECK_ZOOMS.map((zoom) => (
            <DropdownMenuRadioItem key={zoom.id} value={zoom.id}>
              {zoom.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function useStageFullscreen(stage: HTMLElement | null, onExit: () => void): void {
  useEffect(() => {
    if (!stage || typeof stage.requestFullscreen !== 'function') return;
    let entered = false;
    const onChange = () => {
      if (document.fullscreenElement === stage) entered = true;
      else if (entered) onExit();
    };
    document.addEventListener('fullscreenchange', onChange);
    stage.requestFullscreen().catch(() => {
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => undefined);
      }
    });
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement === stage)
        void document.exitFullscreen().catch(() => undefined);
    };
  }, [onExit, stage]);
}

function SlideShow({
  images,
  pages,
  totalPages,
  title,
  index,
  onIndexChange,
  onExit,
}: {
  images: PageImages;
  pages: readonly ManifestPage[];
  totalPages: number;
  title: string;
  index: number;
  onIndexChange: (index: number) => void;
  onExit: () => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const attachStage = useCallback((node: HTMLDivElement | null) => {
    stageRef.current = node;
    setStage(node);
  }, []);
  useStageFullscreen(stage, onExit);

  const total = pages.length;
  const shown = pages[Math.min(index, total - 1)]!;
  const go = (next: number) => onIndexChange(Math.min(Math.max(next, 0), total - 1));
  const { load } = images;
  const following = pages[index + 1]?.page;

  useEffect(() => {
    if (following !== undefined) load(following);
  }, [following, load]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowRight' ||
      event.key === 'ArrowDown' ||
      event.key === 'PageDown' ||
      event.key === ' '
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp'
          ? -1
          : null;
    if (step !== null) {
      event.preventDefault();
      go(index + step);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      go(event.key === 'Home' ? 0 : total - 1);
    }
  };

  const advance = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget || event.target instanceof HTMLImageElement) {
      go(index + 1);
    }
  };

  return (
    <DialogContent
      ref={attachStage}
      disableAnimation
      closeLabel="Stop presenting"
      aria-describedby={undefined}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        stageRef.current?.focus();
      }}
      onKeyDown={onKeyDown}
      className="inset-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 shadow-none backdrop-blur-none outline-none"
      data-testid="rendered-deck-presenting"
    >
      <DialogTitle className="sr-only">Presenting {title}</DialogTitle>
      <div
        role="presentation"
        className="flex min-h-0 flex-1 items-center justify-center px-4 pt-14"
        onClick={advance}
      >
        <div
          className="w-full"
          style={{
            maxWidth: `calc((100dvh - 8rem) * ${shown.width} / ${shown.height})`,
          }}
        >
          <PageImage
            key={shown.page}
            images={images}
            page={shown.page}
            width={shown.width}
            height={shown.height}
            label={`${title}, slide ${shown.page}`}
          />
        </div>
      </div>
      <div className="flex items-center justify-center gap-2 py-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          aria-label="Previous slide"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </Button>
        <span
          className="min-w-16 text-center text-sm tabular-nums text-muted-foreground"
          data-testid="rendered-deck-presenting-indicator"
        >
          {shown.page} / {totalPages}
        </span>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => go(index + 1)}
          disabled={index >= total - 1}
          aria-label="Next slide"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Button>
      </div>
    </DialogContent>
  );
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
  const view = useVisiblePage(manifest.pages, 'progress');
  const [zoomId, setZoomId] = useState<DeckZoomId>('fit');
  const [presenting, setPresenting] = useState(false);
  const [showIndex, setShowIndex] = useState(0);
  const zoom = (DECK_ZOOMS.find((candidate) => candidate.id === zoomId) ?? DECK_ZOOMS[0]).scale;
  const total = manifest.pages.length;
  const { reveal } = view;

  const startPresenting = () => {
    setShowIndex(
      Math.max(
        0,
        manifest.pages.findIndex((entry) => entry.page === view.current),
      ),
    );
    setPresenting(true);
  };

  const shownPage = manifest.pages[Math.min(showIndex, total - 1)]?.page;
  const stopPresenting = useCallback(() => setPresenting(false), []);
  const wasPresenting = useRef(false);

  useEffect(() => {
    if (presenting) {
      wasPresenting.current = true;
      return;
    }
    if (!wasPresenting.current) return;
    wasPresenting.current = false;
    if (shownPage !== undefined) reveal(shownPage);
  }, [presenting, reveal, shownPage]);

  return (
    <div className={cn('flex h-full w-full flex-col', className)} data-testid="rendered-deck">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <span
          className="text-sm tabular-nums text-muted-foreground"
          data-testid="rendered-page-indicator"
        >
          Slide {view.current} / {manifest.totalPages}
        </span>
        <div className="flex items-center gap-1">
          <DeckZoomMenu value={zoomId} onChange={setZoomId} />
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 px-2 text-sm pointer-coarse:h-11"
            onClick={startPresenting}
            data-testid="rendered-deck-present"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Present
          </Button>
        </div>
      </div>
      <div
        ref={view.scroller}
        tabIndex={0}
        role="group"
        aria-label={`${title}, ${manifest.totalPages} slides`}
        className="min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onScroll={view.track}
        data-testid="rendered-deck-scroller"
      >
        <ol
          className="mx-auto flex flex-col gap-3 px-3 pb-3"
          style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * PAGE_WIDTH_REM}rem` }}
          data-testid="rendered-slides"
        >
          {manifest.pages.map((entry) => (
            <li key={entry.page} ref={view.frameRef(entry.page)}>
              <PageImage
                images={images}
                page={entry.page}
                width={entry.width}
                height={entry.height}
                label={`${title}, slide ${entry.page}`}
                lazy
                className="rounded-lg border border-border/40"
              />
            </li>
          ))}
        </ol>
        {manifest.totalPages > total ? (
          <p className="px-3 pb-4 text-center text-sm text-muted-foreground">
            Showing the first {total} of {manifest.totalPages} slides. Download the file to see the
            rest.
          </p>
        ) : null}
      </div>
      <Dialog
        open={presenting}
        onOpenChange={(open) => {
          if (!open) stopPresenting();
        }}
      >
        {presenting ? (
          <SlideShow
            images={images}
            pages={manifest.pages}
            totalPages={manifest.totalPages}
            title={title}
            index={showIndex}
            onIndexChange={setShowIndex}
            onExit={stopPresenting}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

function RenderedStack({ fileId, title, manifest, className }: Omit<RenderedPagesProps, 'layout'>) {
  const images = usePageImages(fileId);
  const view = useVisiblePage(manifest.pages, 'threshold');
  const [zoomIndex, setZoomIndex] = useState(DEFAULT_ZOOM_INDEX);
  const zoom = ZOOM_STEPS[zoomIndex]!;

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
          Page {view.current} / {manifest.totalPages}
        </span>
        <ZoomControls index={zoomIndex} onChange={(next) => setZoomIndex(clampZoom(next))} />
      </div>
      <div ref={view.scroller} className="min-h-0 flex-1 overflow-auto" onScroll={view.track}>
        <ol
          className="mx-auto flex flex-col gap-3 p-3"
          style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * PAGE_WIDTH_REM}rem` }}
        >
          {manifest.pages.map((entry) => (
            <li key={entry.page} ref={view.frameRef(entry.page)}>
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
