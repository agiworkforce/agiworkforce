import { type AgiThemeMode } from '@agiworkforce/design-tokens';
import { Download, FileSpreadsheet } from 'lucide-react';
import { type RefObject } from 'react';
import { Button, useUiTranslation } from '@agiworkforce/ui';
import { toUserMessage } from '../../lib/network-error';
import { toCsv, type TabularData } from '../../lib/tabular';
import { cn } from '../../lib/utils';
import { downloadTextFile } from '../markdown/downloadTextFile';
import { chartChrome } from './chart-spec';
import { useDocumentTheme } from './chartTheme';

const EXPORT_SCALE = 2;

const ACTION_BUTTON_CLASS =
  'h-8 w-8 p-0 text-[var(--chat-text-muted)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';
const ACTIONS_CLASS =
  'flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-quick group-hover/chart:opacity-100 group-focus-within/chart:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100';

export type ChartView = 'chart' | 'table';

export function chartFileName(name: string, extension: 'png' | 'csv' = 'png'): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'chart'}.${extension}`;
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

export function ChartViewControls({
  view,
  onViewChange,
  dataId,
  chartName,
  canvasRef,
  onExportError,
  isDark,
  data,
}: {
  view: ChartView;
  onViewChange: (view: ChartView) => void;
  dataId: string;
  chartName: string;
  canvasRef: RefObject<HTMLElement | null>;
  onExportError: (message: string | null) => void;
  isDark?: boolean;
  /** Every row of the chart's data. When given, the actions offer a CSV download of all of it. */
  data?: TabularData;
}) {
  const { t } = useUiTranslation('chat');
  const documentMode = useDocumentTheme();
  const mode: AgiThemeMode = isDark === undefined ? documentMode : isDark ? 'dark' : 'light';
  const downloadLabel = t('chart.downloadPng', 'Download {{name}} as PNG', { name: chartName });
  const csvLabel = t('chart.downloadCsv', 'Download {{name}} data as CSV', { name: chartName });
  const viewOptions = [
    { id: 'chart', label: t('chart.viewChart', 'Chart') },
    { id: 'table', label: t('chart.viewTable', 'Table') },
  ] as const;

  return (
    <div className="flex shrink-0 items-center gap-1">
      <div
        role="group"
        aria-label={t('chart.view', 'Chart view')}
        data-testid="chart-artifact-view"
        className="inline-flex rounded-lg border border-[var(--chat-border-subtle)] p-0.5"
      >
        {viewOptions.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={view === option.id}
            aria-controls={option.id === 'table' ? dataId : undefined}
            onClick={() => onViewChange(option.id)}
            className={cn(
              'rounded-md px-2.5 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11',
              view === option.id
                ? 'bg-[var(--chat-surface-hover)] text-[var(--chat-text-primary)]'
                : 'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-primary)]',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {(view === 'chart' || data) && (
        <div className={ACTIONS_CLASS} data-testid="chart-artifact-actions">
          {view === 'chart' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (!canvasRef.current) return;
                onExportError(null);
                downloadChartPng(
                  canvasRef.current,
                  chartChrome(mode).surface,
                  chartFileName(chartName),
                ).catch((error: unknown) =>
                  onExportError(toUserMessage(error, 'The chart could not be downloaded.')),
                );
              }}
              aria-label={downloadLabel}
              title={downloadLabel}
              className={ACTION_BUTTON_CLASS}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {data && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onExportError(null);
                downloadTextFile(
                  toCsv(data),
                  chartFileName(chartName, 'csv'),
                  'text/csv;charset=utf-8',
                );
              }}
              aria-label={csvLabel}
              title={csvLabel}
              className={ACTION_BUTTON_CLASS}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
