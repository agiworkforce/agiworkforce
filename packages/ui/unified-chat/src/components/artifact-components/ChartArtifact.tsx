import { type AgiThemeMode } from '@agiworkforce/design-tokens';
import { BarChart3, Download, Table2 } from 'lucide-react';
import { Suspense, lazy, useId, useMemo, useRef, useState } from 'react';
import { Button, useUiTranslation } from '@agiworkforce/ui';
import { toUserMessage } from '../../lib/network-error';
import { cn } from '../../lib/utils';
import type { Artifact } from '../../lib/types';
import {
  CHART_ROW_CAP,
  chartChrome,
  chartSeriesPalette,
  parseChartArtifact,
  summarizeChart,
} from './chart-spec';
import { useDocumentTheme, useReducedMotion } from './chartTheme';
import { ChartErrorBoundary } from './ChartSpecView';

/** recharts is heavier than every other artifact renderer in this package and a
 *  chart is rare, so the drawing surface is a separate chunk. */
const ChartCanvas = lazy(() => import('./ChartCanvas'));

const CHART_HEIGHT_PX = 320;
const EXPORT_SCALE = 2;

const ACTION_BUTTON_CLASS =
  'h-8 w-8 p-0 text-[var(--chat-text-muted)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';
const ACTIONS_CLASS =
  'flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-quick group-hover/chart:opacity-100 group-focus-within/chart:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100';
const CELL_CLASS = 'border-b border-[var(--chat-border-subtle)] px-3 py-2';

export interface ChartArtifactProps {
  artifact: Artifact;
  className?: string;
  isDark?: boolean;
}

function chartFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'chart'}.png`;
}

async function downloadChartPng(
  container: HTMLElement,
  background: string,
  fileName: string,
): Promise<void> {
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('The chart has not been drawn yet.');
  const { width, height } = svg.getBoundingClientRect();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.style.fontFamily = getComputedStyle(container).fontFamily;
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const source = new XMLSerializer().serializeToString(clone);
  const svgUrl = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The chart could not be converted to an image.'));
      image.src = svgUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * EXPORT_SCALE);
    canvas.height = Math.round(height * EXPORT_SCALE);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The chart could not be converted to an image.');
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('The chart could not be converted to an image.');
    const pngUrl = URL.createObjectURL(png);
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(pngUrl), 60_000);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function ChartFallback({
  reason,
  content,
  className,
}: {
  reason: string;
  content: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-lg border border-[var(--chat-border-subtle)] whitespace-normal font-[family-name:var(--chat-font-sans)]',
        className,
      )}
      data-testid="chart-artifact-fallback"
    >
      <div className="flex items-center gap-2 px-3 py-2 text-[var(--chat-text-secondary)]">
        <BarChart3 className="h-4 w-4" aria-hidden="true" />
        <span className="text-sm">{reason}</span>
      </div>
      <pre className="max-h-[400px] overflow-auto whitespace-pre-wrap break-words px-3 pb-3 text-sm text-[var(--chat-text-primary)]">
        {content}
      </pre>
    </div>
  );
}

export function ChartArtifact({ artifact, className, isDark }: ChartArtifactProps) {
  const { t } = useUiTranslation('chat');
  const documentMode = useDocumentTheme();
  const mode: AgiThemeMode = isDark === undefined ? documentMode : isDark ? 'dark' : 'light';

  const reducedMotion = useReducedMotion();
  const parsed = useMemo(() => parseChartArtifact(artifact.content), [artifact.content]);
  const palette = useMemo(() => chartSeriesPalette(mode), [mode]);
  const chrome = useMemo(() => chartChrome(mode), [mode]);
  const summaryId = useId();
  const dataId = useId();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [showData, setShowData] = useState(false);

  if (!parsed.ok) {
    return (
      <ChartFallback reason={parsed.reason} content={artifact.content} className={className} />
    );
  }

  const { kind, rows, series, totalRows, yLabel } = parsed.spec;
  const heading = parsed.spec.title || artifact.title?.trim() || yLabel || '';
  const chartName = heading || `${kind} chart`;
  const axisTitle = yLabel && yLabel !== heading ? yLabel : null;
  const downloadLabel = t('chart.downloadPng', 'Download {{name}} as PNG', { name: chartName });
  const dataLabel = showData
    ? t('chart.hideData', 'Hide chart data')
    : t('chart.showData', 'Show chart data');

  return (
    <div
      className={cn(
        'group/chart flex min-w-0 flex-col whitespace-normal font-[family-name:var(--chat-font-sans)] text-[var(--chat-text-primary)]',
        className,
      )}
      data-testid="chart-artifact"
      data-chart-kind={kind}
      role="figure"
      aria-label={chartName}
      aria-describedby={summaryId}
    >
      <p id={summaryId} className="sr-only" data-testid="chart-artifact-summary">
        {summarizeChart(parsed.spec, artifact.title)}
      </p>
      <div className="flex items-start justify-between gap-2">
        {heading ? (
          <h3
            className="min-w-0 pt-1 text-base font-medium leading-6 wrap-anywhere"
            data-testid="chart-artifact-title"
          >
            {heading}
          </h3>
        ) : (
          <span aria-hidden="true" />
        )}
        <div className={ACTIONS_CLASS} data-testid="chart-artifact-actions">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowData((open) => !open)}
            aria-label={dataLabel}
            title={dataLabel}
            aria-expanded={showData}
            aria-controls={dataId}
            className={ACTION_BUTTON_CLASS}
          >
            <Table2 className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (!canvasRef.current) return;
              setExportError(null);
              downloadChartPng(canvasRef.current, chrome.surface, chartFileName(chartName)).catch(
                (error: unknown) =>
                  setExportError(toUserMessage(error, 'The chart could not be downloaded.')),
              );
            }}
            aria-label={downloadLabel}
            title={downloadLabel}
            className={ACTION_BUTTON_CLASS}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      {axisTitle ? (
        <p className="text-sm text-[var(--chat-text-secondary)]" data-testid="chart-axis-title">
          {axisTitle}
        </p>
      ) : null}
      {exportError ? (
        <p role="alert" className="mt-1 text-sm text-danger-text">
          {exportError}
        </p>
      ) : null}

      <div ref={canvasRef} className="mt-3" style={{ height: CHART_HEIGHT_PX }}>
        <ChartErrorBoundary
          resetKey={artifact.content}
          fallback={
            <ChartFallback
              reason="This chart could not be drawn from the data provided."
              content={artifact.content}
              className="h-full border-0 rounded-none"
            />
          }
        >
          <Suspense
            fallback={
              <div
                className="flex h-full items-center justify-center text-sm text-[var(--chat-text-muted)]"
                data-testid="chart-artifact-loading"
              >
                Drawing chart…
              </div>
            }
          >
            <ChartCanvas
              spec={parsed.spec}
              palette={palette}
              chrome={chrome}
              animate={!reducedMotion}
            />
          </Suspense>
        </ChartErrorBoundary>
      </div>

      <div id={dataId} hidden={!showData} className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-sm" aria-label={`${chartName} data`}>
          <thead>
            <tr>
              <th
                scope="col"
                className={cn(
                  CELL_CLASS,
                  'text-start font-medium text-[var(--chat-text-secondary)]',
                )}
              >
                {parsed.spec.xLabel ?? parsed.spec.xKey}
              </th>
              {series.map((entry) => (
                <th
                  key={entry.dataKey}
                  scope="col"
                  className={cn(
                    CELL_CLASS,
                    'text-end font-medium text-[var(--chat-text-secondary)]',
                  )}
                >
                  {entry.name ?? entry.dataKey}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <th scope="row" className={cn(CELL_CLASS, 'text-start font-normal')}>
                  {row[parsed.spec.xKey]}
                </th>
                {series.map((entry) => (
                  <td key={entry.dataKey} className={cn(CELL_CLASS, 'text-end tabular-nums')}>
                    {row[entry.dataKey]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalRows > rows.length && (
        <p
          className="mt-2 text-sm text-[var(--chat-text-muted)]"
          data-testid="chart-truncation-note"
        >
          Plotting the first {CHART_ROW_CAP} of {totalRows} points. Download the JSON for the full
          data.
        </p>
      )}
    </div>
  );
}
