import { type AgiThemeMode } from '@agiworkforce/design-tokens';
import { BarChart3 } from 'lucide-react';
import { Suspense, lazy, useId, useMemo, useRef, useState } from 'react';
import type { TabularData } from '../../lib/tabular';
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
import { ChartViewControls, type ChartView } from './ChartControls';

/** recharts is heavier than every other artifact renderer in this package and a
 *  chart is rare, so the drawing surface is a separate chunk. */
const ChartCanvas = lazy(() => import('./ChartCanvas'));

const CHART_HEIGHT_PX = 320;

const CELL_CLASS = 'border-b border-[var(--chat-border-subtle)] px-3 py-2';

export interface ChartArtifactProps {
  artifact: Artifact;
  className?: string;
  isDark?: boolean;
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
  const documentMode = useDocumentTheme();
  const mode: AgiThemeMode = isDark === undefined ? documentMode : isDark ? 'dark' : 'light';

  const reducedMotion = useReducedMotion();
  const parsed = useMemo(() => parseChartArtifact(artifact.content), [artifact.content]);
  const exportData = useMemo<TabularData | undefined>(() => {
    if (!parsed.ok) return undefined;
    const { rows: plotted, exportRows, series: columns, xKey, xLabel } = parsed.spec;
    const cell = (value: string | number | undefined) => (value === undefined ? '' : String(value));
    return {
      columns: [xLabel ?? xKey, ...columns.map((entry) => entry.name ?? entry.dataKey)],
      rows: (exportRows ?? plotted).map((row) => [
        cell(row[xKey]),
        ...columns.map((entry) => cell(row[entry.dataKey])),
      ]),
      numericColumns: [false, ...columns.map(() => true)],
      source: 'json',
    };
  }, [parsed]);
  const palette = useMemo(() => chartSeriesPalette(mode), [mode]);
  const chrome = useMemo(() => chartChrome(mode), [mode]);
  const summaryId = useId();
  const dataId = useId();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [view, setView] = useState<ChartView>('chart');

  if (!parsed.ok) {
    return (
      <ChartFallback reason={parsed.reason} content={artifact.content} className={className} />
    );
  }

  const { kind, rows, series, totalRows, yLabel } = parsed.spec;
  const heading = parsed.spec.title || artifact.title?.trim() || yLabel || '';
  const chartName = heading || `${kind} chart`;
  const axisTitle = yLabel && yLabel !== heading ? yLabel : null;
  const showData = view === 'table';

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
        <ChartViewControls
          view={view}
          onViewChange={setView}
          dataId={dataId}
          chartName={chartName}
          canvasRef={canvasRef}
          onExportError={setExportError}
          {...(exportData ? { data: exportData } : {})}
          {...(isDark === undefined ? {} : { isDark })}
        />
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

      <div ref={canvasRef} className="mt-3" style={{ height: CHART_HEIGHT_PX }} hidden={showData}>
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
          Plotting the first {CHART_ROW_CAP} of {totalRows} points. Download the CSV for all{' '}
          {totalRows} rows.
        </p>
      )}
    </div>
  );
}
