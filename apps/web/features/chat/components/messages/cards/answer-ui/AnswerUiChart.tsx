'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { ChartSpecView, ChartViewControls, summarizeChart } from '@agiworkforce/unified-chat';
import type { ChartView } from '@agiworkforce/unified-chat';
import {
  formatAnswerUiNumber,
  type AnswerUiChartBlock,
  type AnswerUiControlBlock,
  type AnswerUiValues,
  type ChartRow,
} from '@agiworkforce/types';
import { answerUiChartSpec } from '@agiworkforce/unified-chat/answer-ui';

export const ANSWER_UI_CHART_HEIGHT_PX = 240;
const CHART_LOADING_LABEL = 'Drawing chart';
const CHART_FAILED_LABEL = 'This chart could not be drawn. The data table below has its values.';
function cellValue(value: ChartRow[string] | undefined): string {
  if (typeof value === 'number') return formatAnswerUiNumber(value);
  return value ?? '';
}

export function AnswerUiChart({
  block,
  controls,
  values,
}: {
  block: AnswerUiChartBlock;
  controls: ReadonlyMap<string, AnswerUiControlBlock>;
  values: AnswerUiValues;
}) {
  const titleId = useId();
  const summaryId = useId();
  const dataId = useId();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ChartView>('chart');
  const [exportError, setExportError] = useState<string | null>(null);
  const spec = useMemo(() => answerUiChartSpec(block, controls, values), [block, controls, values]);
  const resetKey = useMemo(() => JSON.stringify(spec.rows), [spec.rows]);

  return (
    <figure
      data-testid="answer-ui-chart"
      data-chart-kind={block.chart}
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      className="group/chart min-w-0 rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)] p-3"
    >
      <div className="flex items-start justify-between gap-2 pb-2">
        <figcaption
          id={titleId}
          className="min-w-0 px-1 pt-1 text-sm font-semibold text-[color:var(--chat-text-primary)] wrap-anywhere"
        >
          {block.title}
        </figcaption>
        <ChartViewControls
          view={view}
          onViewChange={setView}
          dataId={dataId}
          chartName={block.title}
          canvasRef={canvasRef}
          onExportError={setExportError}
        />
      </div>
      {exportError ? (
        <p role="alert" className="px-1 pb-2 text-sm text-danger-text">
          {exportError}
        </p>
      ) : null}
      <p id={summaryId} className="sr-only">
        {summarizeChart(spec)}
      </p>
      <div ref={canvasRef} hidden={view === 'table'}>
        <ChartSpecView
          spec={spec}
          height={ANSWER_UI_CHART_HEIGHT_PX}
          resetKey={resetKey}
          formatValue={formatAnswerUiNumber}
          loadingLabel={CHART_LOADING_LABEL}
          fallback={
            <p className="flex h-full items-center justify-center px-4 text-center text-sm text-[color:var(--chat-text-secondary)]">
              {CHART_FAILED_LABEL}
            </p>
          }
        />
      </div>
      <div id={dataId} hidden={view !== 'table'} className="overflow-x-auto">
        <table data-testid="answer-ui-chart-table" className="w-full text-start text-sm">
          <caption className="sr-only">{block.title}</caption>
          <thead>
            <tr className="border-b border-[var(--chat-border-subtle)]">
              <th
                scope="col"
                className="px-3 py-2 text-start font-medium text-[color:var(--chat-text-secondary)]"
              >
                {block.xLabel ?? (block.chart === 'scatter' ? 'x' : 'Label')}
              </th>
              {spec.series.map((series) => (
                <th
                  key={series.dataKey}
                  scope="col"
                  className="px-3 py-2 text-end font-medium text-[color:var(--chat-text-secondary)]"
                >
                  {series.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {spec.rows.map((row, index) => (
              <tr
                key={`${index}:${String(row[spec.xKey])}`}
                className="border-b border-[var(--chat-border-subtle)] last:border-b-0"
              >
                <th
                  scope="row"
                  className="px-3 py-2 text-start font-normal text-[color:var(--chat-text-primary)]"
                >
                  {cellValue(row[spec.xKey])}
                </th>
                {spec.series.map((series) => (
                  <td
                    key={series.dataKey}
                    className="px-3 py-2 text-end tabular-nums text-[color:var(--chat-text-primary)]"
                  >
                    {cellValue(row[series.dataKey])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
