import { STOCK_QUOTE_CHART_PATH, StockQuoteCardBodySchema } from '@agiworkforce/cloud-contracts';
import type { StockQuoteChart, StockQuoteChartRange } from '@agiworkforce/types';
import { api } from '@/services/api';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';

export interface StockQuoteChartLoad {
  /** False once the request was aborted or the account that asked is no longer signed in. */
  readonly isCurrent: () => boolean;
  /** The chart for the requested range, or null when the server sent none that fits it. */
  readonly chart: Promise<StockQuoteChart | null>;
}

/**
 * Starts loading one range of a stock quote's chart from the signed-in account. Returns null
 * when no account is signed in, so nothing is requested.
 */
export function startStockQuoteChartLoad(input: {
  symbol: string;
  range: StockQuoteChartRange;
  signal: AbortSignal;
}): StockQuoteChartLoad | null {
  const accountEpoch = captureCloudAccountEpoch();
  if (!accountEpoch) return null;
  const chart = api
    .get<{ chart?: unknown }>(
      `${STOCK_QUOTE_CHART_PATH}?symbol=${encodeURIComponent(input.symbol)}&range=${input.range}`,
      { signal: input.signal, accountEpoch },
    )
    .then((response) => {
      const result = StockQuoteCardBodySchema.shape.chart.safeParse(response.chart);
      return result.data?.range === input.range ? result.data : null;
    });
  return {
    isCurrent: () => !input.signal.aborted && isCloudAccountEpochCurrent(accountEpoch),
    chart,
  };
}
