import { ChevronLeft, ChevronRight, Maximize2, Presentation } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { cn } from '../../lib/utils';
import type { Artifact } from '../../lib/types';
import { splitSlides } from '../../lib/presentation-slides';
import { MarkdownLite } from '../MessageBubble';

export interface PresentationArtifactProps {
  artifact: Artifact;
  className?: string;
}

const MAX_DOTS = 16;

export function PresentationArtifact({ artifact, className }: PresentationArtifactProps) {
  const slides = useMemo(() => splitSlides(artifact.content), [artifact.content]);

  const [currentSlide, setCurrentSlide] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const slideIndex = Math.min(currentSlide, Math.max(slides.length - 1, 0));

  const goTo = useCallback(
    (index: number) => {
      setCurrentSlide(Math.max(0, Math.min(slides.length - 1, index)));
    },
    [slides.length],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          goTo(slideIndex - 1);
          break;
        case 'ArrowRight':
          e.preventDefault();
          goTo(slideIndex + 1);
          break;
        case 'Home':
          e.preventDefault();
          goTo(0);
          break;
        case 'End':
          e.preventDefault();
          goTo(slides.length - 1);
          break;
        default:
          break;
      }
    },
    [goTo, slideIndex, slides.length],
  );

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      } else if (el.requestFullscreen) {
        void el.requestFullscreen().catch(() => {});
      }
    } catch {
      return;
    }
  }, []);

  if (slides.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center p-8 text-muted-foreground"
        data-testid="presentation-artifact-empty"
      >
        <Presentation className="h-8 w-8 mb-2 opacity-50" aria-hidden="true" />
        <p className="text-sm">No slides found</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        '@container flex flex-col h-[450px] bg-muted border rounded-xl overflow-hidden relative group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
        className,
      )}
      data-testid="presentation-artifact"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="region"
      aria-roledescription="slide deck"
      aria-label={artifact.title || 'Presentation'}
    >
      {/* Slide canvas. The deck is hosted inside the artifacts split pane,
          which is as narrow as 280px while the window stays wide, so every
          padding step below queries the deck (@container on the root), never
          the viewport. */}
      <div className="flex-1 relative p-4 @[30rem]:p-8 flex flex-col justify-center items-center overflow-hidden">
        <div
          className="w-full max-w-4xl aspect-[16/9] bg-card border border-border rounded-xl p-4 @[30rem]:p-8 @[40rem]:p-12 flex flex-col relative z-[var(--z-control)]"
          role="group"
          aria-roledescription="slide"
          aria-label={`Slide ${slideIndex + 1} of ${slides.length}`}
        >
          <div className="flex-1 flex flex-col justify-center leading-relaxed overflow-auto">
            <MarkdownLite content={slides[slideIndex] ?? ''} className="text-sm text-foreground" />
          </div>
          <div className="mt-8 pt-4 border-t border-border flex justify-between items-center text-xs text-muted-foreground font-medium">
            <span>{artifact.title || 'Presentation'}</span>
            <span className="tabular-nums">
              {slideIndex + 1} / {slides.length}
            </span>
          </div>
        </div>

        {/* Navigation controls (visible on hover/focus) */}
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-popover border border-border rounded-full px-4 py-2 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 focus-within:opacity-100 transition-[opacity,transform] duration-moved shadow-e2 z-[var(--z-content-sticky)]">
          <button
            type="button"
            onClick={() => goTo(slideIndex - 1)}
            disabled={slideIndex === 0}
            aria-label="Previous slide"
            className="h-8 w-8 rounded-full hover:bg-accent text-foreground disabled:opacity-30 flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          {slides.length <= MAX_DOTS ? (
            <div className="flex items-center gap-1.5 px-1" data-testid="presentation-dots">
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Go to slide ${i + 1}`}
                  aria-current={i === slideIndex ? 'true' : undefined}
                  className={cn(
                    'h-1.5 rounded-full transition-[width,background-color]',
                    i === slideIndex
                      ? 'w-4 bg-foreground'
                      : 'w-1.5 bg-foreground/30 hover:bg-foreground/60',
                  )}
                />
              ))}
            </div>
          ) : (
            <span className="text-xs font-medium text-foreground w-16 text-center tabular-nums">
              {slideIndex + 1} / {slides.length}
            </span>
          )}

          <button
            type="button"
            onClick={() => goTo(slideIndex + 1)}
            disabled={slideIndex === slides.length - 1}
            aria-label="Next slide"
            className="h-8 w-8 rounded-full hover:bg-accent text-foreground disabled:opacity-30 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="w-px h-4 bg-border mx-1" />

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="h-8 w-8 rounded-full hover:bg-accent text-foreground flex items-center justify-center transition-colors"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
