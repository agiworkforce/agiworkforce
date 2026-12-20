import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  useUiTranslation,
} from '@agiworkforce/ui';

import { reportClientFailure } from '../../lib/client-failures';
import { sanitizeSvg } from '../../lib/sanitize-svg';
import { MERMAID_CONFIG, bakeDiagramPresentation } from './mermaid-render';
import { useScrollEdges } from '../ScrollEdgeCue';
import { mermaidExternalResource } from './mermaidExternalResources';
import { renderMermaidSource } from './mermaidRenderQueue';
import { useRichBlockCopy } from './RichBlockCard';

type RenderState =
  | { phase: 'idle' }
  | { phase: 'rendering' }
  | { phase: 'ready'; svg: string }
  | { phase: 'failed'; reason: string };

const SVG_CACHE_LIMIT = 32;
const svgCache = new Map<string, string>();

function rememberSvg(source: string, svg: string): void {
  svgCache.delete(source);
  svgCache.set(source, svg);
  while (svgCache.size > SVG_CACHE_LIMIT) {
    const oldest = svgCache.keys().next().value;
    if (oldest === undefined) break;
    svgCache.delete(oldest);
  }
}

export function clearMermaidSvgCache(): void {
  svgCache.clear();
}

const SVG_VIEWBOX_SIZE = /viewBox="[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)"/;

function viewBoxSize(svg: string): { width: number; height: number } | null {
  const match = SVG_VIEWBOX_SIZE.exec(svg);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
    ? { width, height }
    : null;
}

function cachedDiagramHeight(source: string): number | null {
  const svg = svgCache.get(source);
  return svg ? (viewBoxSize(svg)?.height ?? null) : null;
}

let mermaidModule: Promise<typeof import('mermaid')> | null = null;

function loadMermaid(): Promise<typeof import('mermaid')> {
  mermaidModule ??= import('mermaid').then((module) => {
    module.default.initialize(MERMAID_CONFIG);
    return module;
  });
  return mermaidModule;
}

/**
 * A diagram source is only worth compiling once it is structurally closed.
 * While a fence is still streaming it arrives a token at a time, and mermaid
 * throws on every intermediate state; compiling each one both wastes work and
 * floods the console with errors for source that is not wrong, only unfinished.
 */
function looksComplete(source: string): boolean {
  const trimmed = source.trim();
  if (trimmed.length === 0) return false;
  const opens = (trimmed.match(/[[({]/g) ?? []).length;
  const closes = (trimmed.match(/[\])}]/g) ?? []).length;
  if (opens !== closes) return false;
  return /\n/.test(trimmed) || /^(pie|gitGraph|timeline|mindmap)/.test(trimmed);
}

/**
 * An SVG with no shape or label in it draws nothing. Mermaid can hand one back while a streamed
 * source is still changing under it; shown, it is a blank space, and cached, it stays blank
 * until a reload.
 */
const SVG_DRAWABLE_ELEMENT =
  /<(?:path|rect|circle|ellipse|line|polyline|polygon|text|image|use)\b/i;

/**
 * fit: the reading column, as tall as a screen allows, scrolling inside for the rest.
 * natural: the drawn size, scrolling in both directions; how the expanded view opens.
 * window: the whole diagram inside the expanded view, scaled down to be seen at once.
 */
type DrawingSize = 'fit' | 'window' | 'natural';

function MermaidDrawing({
  svg,
  size,
  interactive,
  label,
  onClipped,
}: {
  svg: string;
  size: DrawingSize;
  interactive: boolean;
  label: string;
  onClipped?: (clipped: boolean) => void;
}) {
  const { ref, edges } = useScrollEdges<HTMLDivElement>();
  const naturalWidth = viewBoxSize(svg)?.width;
  const clipped = edges.top || edges.bottom;
  useEffect(() => {
    onClipped?.(clipped);
  }, [clipped, onClipped]);
  return (
    <div className="relative">
      <div
        ref={ref}
        className="mermaid-diagram"
        data-interactive={interactive}
        data-size={size}
        style={
          naturalWidth
            ? ({ '--mermaid-natural-width': `${Math.ceil(naturalWidth)}px` } as React.CSSProperties)
            : undefined
        }
        role={interactive ? 'region' : undefined}
        aria-label={interactive ? label : undefined}
        tabIndex={interactive ? 0 : undefined}
        // llm-guardrail-allow: Mermaid output is passed through the package sanitizeSvg before entering state.svg.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {edges.start ? (
        <span aria-hidden="true" data-scroll-cue="start" className="mermaid-scroll-cue" />
      ) : null}
      {edges.end ? (
        <span aria-hidden="true" data-scroll-cue="end" className="mermaid-scroll-cue" />
      ) : null}
      {edges.top ? (
        <span aria-hidden="true" data-scroll-cue="top" className="mermaid-scroll-cue" />
      ) : null}
      {edges.bottom ? (
        <span aria-hidden="true" data-scroll-cue="bottom" className="mermaid-scroll-cue" />
      ) : null}
    </div>
  );
}

export type MermaidRenderResult = { svg: string } | { error: string } | null;

export interface MermaidDiagramProps {
  source: string;
  isStreaming?: boolean;
  className?: string;
  /** Hides the "Show source" toggle for embeds that must not nest interactive
   *  controls inside their own click target (e.g. a card thumbnail). */
  interactive?: boolean;
  onRenderResult?: (result: MermaidRenderResult) => void;
}

export const MermaidDiagram: React.FC<MermaidDiagramProps> = ({
  source,
  isStreaming = false,
  className,
  interactive = true,
  onRenderResult,
}) => {
  const { t } = useUiTranslation('chat');
  const { copy, copyState } = useRichBlockCopy();
  const [state, setState] = useState<RenderState>(() => {
    const cached = svgCache.get(source);
    return cached ? { phase: 'ready', svg: cached } : { phase: 'idle' };
  });
  const [showSource, setShowSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fitWindow, setFitWindow] = useState(false);
  const [clipped, setClipped] = useState(false);
  const [inlineHeight, setInlineHeight] = useState(0);
  const inlineHostRef = useRef<HTMLDivElement>(null);
  const reactId = useId();
  const diagramId = useMemo(() => `mermaid-${reactId.replace(/[:]/g, '')}`, [reactId]);
  const renderHostRef = useRef<HTMLDivElement>(null);
  const onRenderResultRef = useRef(onRenderResult);
  onRenderResultRef.current = onRenderResult;

  useEffect(() => {
    const report = onRenderResultRef.current;
    if (!report) return;
    if (state.phase === 'ready') report({ svg: state.svg });
    else if (state.phase === 'failed') report({ error: state.reason });
    else report(null);
  }, [state]);

  // While streaming, defer until the source looks structurally closed: mermaid
  // throws on every intermediate state. Once the turn is finished the source is
  // final, so always attempt it - an unparseable diagram must report a failure
  // rather than sit in a pending state forever.
  const ready = isStreaming ? looksComplete(source) : source.trim().length > 0;

  useEffect(() => {
    if (!ready) return;
    const cached = svgCache.get(source);
    if (cached) {
      setState({ phase: 'ready', svg: cached });
      return;
    }

    let cancelled = false;
    const renderHost = renderHostRef.current;
    if (!renderHost) return;
    setState({ phase: 'rendering' });

    void (async () => {
      try {
        const { default: mermaid } = await loadMermaid();
        const externalResource = await mermaidExternalResource(mermaid.mermaidAPI, source);
        if (cancelled) return;
        if (externalResource) {
          setState({ phase: 'failed', reason: externalResource });
          return;
        }
        const { svg } = await renderMermaidSource(mermaid, diagramId, source, renderHost);
        if (cancelled) return;
        const sanitized = sanitizeSvg(bakeDiagramPresentation(svg));
        // A render that succeeds but sanitizes down to nothing (malformed
        // markup, an unexpected root element) must not present as 'ready' with
        // an empty container - that is the empty-output-with-source-available
        // case the source fallback exists to prevent.
        if (!sanitized || !SVG_DRAWABLE_ELEMENT.test(sanitized)) {
          // While streaming, a later source replaces this one, and the end of the turn renders
          // again; only a finished source that still draws nothing is a failure.
          if (isStreaming) {
            setState({ phase: 'idle' });
            return;
          }
          reportClientFailure({ failure: 'mermaid_render', detail: 'render' });
          setState({ phase: 'failed', reason: 'The rendered diagram had no displayable content' });
          return;
        }
        rememberSvg(source, sanitized);
        setState({ phase: 'ready', svg: sanitized });
      } catch (error) {
        if (cancelled) return;
        reportClientFailure({ failure: 'mermaid_render', detail: 'parse' });
        const reason = error instanceof Error ? error.message : 'Unknown diagram error';
        setState({ phase: 'failed', reason: reason.split('\n')[0] ?? reason });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [diagramId, isStreaming, ready, source]);

  const sourceBlock = (
    <pre className="mermaid-source">
      <code>{source}</code>
    </pre>
  );
  const renderHost = <div ref={renderHostRef} aria-hidden="true" className="sr-only" />;
  const copySource = interactive ? (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => void copy(source)}
      aria-label={t('markdown.copyDiagramSource', 'Copy diagram source')}
    >
      {copyState === 'copied'
        ? t('markdown.diagramCopied', 'Source copied')
        : copyState === 'failed'
          ? t('markdown.diagramCopyFailed', 'Copy failed')
          : t('markdown.copyDiagramSource', 'Copy diagram source')}
    </Button>
  ) : null;

  if (state.phase === 'ready') {
    const drawing = (size: DrawingSize) => (
      <MermaidDrawing
        key={source}
        svg={state.svg}
        size={size}
        interactive={interactive}
        label={t('markdown.diagramTitle', 'Diagram')}
        onClipped={size === 'fit' ? setClipped : undefined}
      />
    );
    return (
      <figure className={className} data-mermaid="ready">
        {renderHost}
        <div
          ref={inlineHostRef}
          aria-hidden={expanded || undefined}
          style={expanded && inlineHeight > 0 ? { height: inlineHeight } : undefined}
        >
          {expanded ? null : drawing('fit')}
        </div>
        {interactive ? (
          <>
            <figcaption className="mermaid-caption flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={showSource}
                onClick={() => setShowSource((v) => !v)}
              >
                {showSource
                  ? t('markdown.hideDiagramSource', 'Hide source')
                  : t('markdown.showDiagramSource', 'Show source')}
              </button>
              {copySource}
              <Dialog open={expanded} onOpenChange={setExpanded}>
                <DialogTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-clipped={clipped || undefined}
                    onClick={() =>
                      setInlineHeight(
                        inlineHostRef.current?.getBoundingClientRect().height ||
                          cachedDiagramHeight(source) ||
                          0,
                      )
                    }
                  >
                    {t('markdown.expandDiagram', 'Expand diagram')}
                  </Button>
                </DialogTrigger>
                <DialogContent
                  hideCloseButton
                  disableAnimation
                  aria-describedby={undefined}
                  className="inset-4 mx-auto flex w-auto max-w-6xl max-h-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border border-[var(--chat-border)] bg-[var(--chat-bg)] p-0 backdrop-blur-none"
                >
                  <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-[var(--chat-border-subtle)] px-4 py-2">
                    <DialogTitle className="text-sm font-medium">
                      {t('markdown.diagramTitle', 'Diagram')}
                    </DialogTitle>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setFitWindow((fit) => !fit)}
                      >
                        {fitWindow
                          ? t('markdown.diagramActualSize', 'Actual size')
                          : t('markdown.diagramFitWindow', 'Fit to window')}
                      </Button>
                      {copySource}
                      <DialogClose asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={t('markdown.closeExpandedDiagram', 'Close expanded diagram')}
                        >
                          {t('markdown.closeDiagram', 'Close')}
                        </Button>
                      </DialogClose>
                    </div>
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto overscroll-contain p-4">
                    {expanded ? drawing(fitWindow ? 'window' : 'natural') : null}
                  </div>
                </DialogContent>
              </Dialog>
            </figcaption>
            {showSource ? sourceBlock : null}
          </>
        ) : null}
      </figure>
    );
  }

  if (state.phase === 'failed') {
    return (
      <figure className={className} data-mermaid="failed">
        {renderHost}
        <p role="status" className="mermaid-error">
          This diagram could not be drawn: {state.reason}. Its source is kept below.
        </p>
        {copySource}
        {sourceBlock}
      </figure>
    );
  }

  const reservedHeight = cachedDiagramHeight(source);

  return (
    <figure
      className={className}
      data-mermaid={ready ? 'rendering' : 'pending'}
      style={reservedHeight ? { minHeight: reservedHeight } : undefined}
    >
      {renderHost}
      {ready ? (
        <p role="status" className="mermaid-pending">
          Drawing diagram…
        </p>
      ) : null}
      {sourceBlock}
    </figure>
  );
};
