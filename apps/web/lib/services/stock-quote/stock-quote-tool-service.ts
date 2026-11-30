import 'server-only';

import { z } from 'zod';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import {
  INTERACTIVE_CARD_SCHEMA_VERSION,
  STOCK_QUOTE_SYMBOL_PATTERN,
  type InteractiveCard,
  type StockQuoteCardBody,
  type StockQuoteChart,
} from '@agiworkforce/types';
import { deployEnvironment, isPlatformHosted } from '@/lib/server/hosting';
import { createFmpStockProvider } from './fmp-stock-provider';
import { createSampleStockProvider } from './sample-stock-provider';
import { thinPoints, type StockQuoteProvider, type StockSnapshot } from './stock-quote-provider';

export const STOCK_QUOTE_TOOL_NAME = 'get_stock_quote';
export const STOCK_QUOTE_CARD_KIND = 'stock-quote.v1';
const STOCK_TIMEOUT_MS = 8000;

export function isStockQuoteTool(name: string): boolean {
  return name === STOCK_QUOTE_TOOL_NAME;
}

export const FMP_DISPLAY_LICENSE_ENV = 'AGI_FMP_DISPLAY_LICENSE';

/**
 * FMP's individual plans forbid showing its data to anyone else, so the key alone never
 * turns the provider on: AGI_FMP_DISPLAY_LICENSE=1 records that a commercial display
 * licence is held and is set only after one is. Without the licence, AGI_STOCK_SAMPLE=1
 * gives made-up sample prices for a local or test run, never on a Vercel production or preview
 * deployment, and the card says "Sample data".
 * Otherwise there is no provider and the tool is not offered.
 */
/**
 * Made-up prices run only where no customer can see them. A named deployment environment
 * (AGI_DEPLOY_ENV, or Vercel's VERCEL_ENV) must be development; with none named, the host
 * must show no platform marker at all, as a developer's machine or a local build does.
 */
function sampleStockAllowed(env: NodeJS.ProcessEnv): boolean {
  const named = deployEnvironment(env);
  return named !== undefined ? named === 'development' : !isPlatformHosted(env);
}

export function resolveStockQuoteProvider(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): StockQuoteProvider | null {
  const key = env['FMP_API_KEY'];
  if (key && env[FMP_DISPLAY_LICENSE_ENV] === '1') return createFmpStockProvider(key, fetchImpl);
  if (env['AGI_STOCK_SAMPLE'] === '1' && sampleStockAllowed(env)) {
    return createSampleStockProvider();
  }
  return null;
}

const STOCK_INTENT_RE =
  /\b(?:stocks?|shares?|share\s+price|ticker|market\s+cap(?:italization)?|trading\s+at|nasdaq|nyse|pre-?market|after[- ]hours|52[- ]week|p\/e|dividend\s+yield|etf)\b|\$[A-Z]{1,5}\b/i;

export function hasStockQuoteIntent(userMessage: string): boolean {
  return STOCK_INTENT_RE.test(userMessage);
}

const StockQuoteToolInputSchema = z
  .object({
    symbol: z
      .string()
      .trim()
      .transform((value) => value.replace(/^\$/, '').toUpperCase())
      .pipe(z.string().regex(STOCK_QUOTE_SYMBOL_PATTERN)),
  })
  .strict();

export function createStockQuoteToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: STOCK_QUOTE_TOOL_NAME,
      description:
        'Get the live quote for one listed stock or ETF and show it as a stock card: price and ' +
        'change, after-hours price, an intraday chart, and key stats (market cap, P/E, EPS, ' +
        'ranges, volume). Call it whenever the user asks how a stock is doing, its price, or ' +
        'its key numbers, once per ticker, before searching the web. Use the exchange ticker, ' +
        'such as NVDA for Nvidia. For why it moved, also search the news.',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            maxLength: 15,
            description: 'The ticker symbol, such as NVDA, AAPL or SPY.',
          },
        },
        required: ['symbol'],
        additionalProperties: false,
      },
    },
  };
}

function money(value: number, currency: string, compact = false): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      ...(compact
        ? { notation: 'compact', maximumFractionDigits: 2 }
        : { maximumFractionDigits: 2 }),
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

function compact(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(
    value,
  );
}

export function stockStats(snapshot: StockSnapshot): StockQuoteCardBody['stats'] {
  const c = snapshot.currency;
  const stats: StockQuoteCardBody['stats'] = [];
  const add = (label: string, value: string | undefined) => {
    if (value) stats.push({ label, value });
  };
  add('Market cap', snapshot.marketCap ? money(snapshot.marketCap, c, true) : undefined);
  add(
    'P/E ratio',
    snapshot.peRatio !== undefined && snapshot.peRatio > 0
      ? snapshot.peRatio.toFixed(2)
      : undefined,
  );
  add('EPS', snapshot.eps !== undefined ? money(snapshot.eps, c) : undefined);
  add('Open', snapshot.open !== undefined ? money(snapshot.open, c) : undefined);
  add(
    'Day range',
    snapshot.dayLow !== undefined && snapshot.dayHigh !== undefined
      ? `${money(snapshot.dayLow, c)} – ${money(snapshot.dayHigh, c)}`
      : undefined,
  );
  add(
    '52W range',
    snapshot.yearLow !== undefined && snapshot.yearHigh !== undefined
      ? `${money(snapshot.yearLow, c)} – ${money(snapshot.yearHigh, c)}`
      : undefined,
  );
  add('Volume', snapshot.volume !== undefined ? compact(snapshot.volume) : undefined);
  add('Avg volume', snapshot.avgVolume !== undefined ? compact(snapshot.avgVolume) : undefined);
  add(
    'Dividend yield',
    snapshot.dividendYieldPercent !== undefined && snapshot.dividendYieldPercent > 0
      ? `${snapshot.dividendYieldPercent.toFixed(2)}%`
      : undefined,
  );
  add(
    'Previous close',
    snapshot.previousClose !== undefined ? money(snapshot.previousClose, c) : undefined,
  );
  return stats.slice(0, 12);
}

const round = (value: number, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

/** What the card contract needs: a time, a change and a session, none of them guessed. */
export type CompleteStockSnapshot = StockSnapshot &
  Required<Pick<StockSnapshot, 'asOf' | 'change' | 'changePercent' | 'session'>>;

export function isCompleteSnapshot(snapshot: StockSnapshot): snapshot is CompleteStockSnapshot {
  return (
    snapshot.asOf !== undefined &&
    snapshot.change !== undefined &&
    snapshot.changePercent !== undefined &&
    snapshot.session !== undefined
  );
}

/**
 * The card has no way to say "time unknown" or "change unknown", so a quote
 * missing either goes to the model as text, saying what is missing.
 */
export function incompleteQuoteContent(
  snapshot: StockSnapshot,
  provider: Pick<StockQuoteProvider, 'name'>,
): string {
  const missing = [
    snapshot.asOf === undefined ? 'its time' : null,
    snapshot.change === undefined || snapshot.changePercent === undefined
      ? 'its change since the previous close'
      : null,
  ].filter((part): part is string => part !== null);
  return (
    `${provider.name} gave ${snapshot.symbol} at ${money(snapshot.price, snapshot.currency)} ` +
    `without ${missing.join(' or ')}. Tell the user the price and that ${missing.join(' and ')} ` +
    'is not known; do not call it live or current, and do not work out a change from memory.'
  );
}

export function stockQuoteCardBody(
  snapshot: CompleteStockSnapshot,
  chart: StockQuoteChart | null,
  provider: Pick<StockQuoteProvider, 'name' | 'url' | 'sample'>,
): StockQuoteCardBody {
  return {
    symbol: snapshot.symbol,
    name: snapshot.name.slice(0, 120),
    ...(snapshot.exchange ? { exchange: snapshot.exchange.slice(0, 40) } : {}),
    currency: snapshot.currency,
    ...(snapshot.logoUrl ? { logoUrl: snapshot.logoUrl } : {}),
    price: round(snapshot.price),
    change: round(snapshot.change),
    changePercent: round(snapshot.changePercent),
    asOf: snapshot.asOf.toISOString(),
    session: snapshot.session,
    ...(snapshot.extended
      ? {
          extended: {
            session: snapshot.extended.session,
            price: round(snapshot.extended.price),
            change: round(snapshot.extended.change),
            changePercent: round(snapshot.extended.changePercent),
            asOf: snapshot.extended.asOf.toISOString(),
          },
        }
      : {}),
    ...(snapshot.previousClose !== undefined
      ? { previousClose: round(snapshot.previousClose) }
      : {}),
    ...(chart
      ? {
          chart: {
            ...chart,
            points: chart.points.map(([t, p]): [number, number] => [t, round(p, 2)]),
          },
        }
      : {}),
    stats: stockStats(snapshot),
    source: { name: provider.name, url: provider.url },
    ...(provider.sample ? { sample: true as const } : {}),
  };
}

/**
 * Saved messages keep about 3,000 characters of cards, and a card trimmed past
 * that is dropped when the chat is reopened. The card is fitted here instead:
 * the day chart loses points first, and goes only if that is not enough.
 */
export const STOCK_CARD_PERSISTED_MAX_CHARS = 2_100;
const MIN_FITTED_POINTS = 24;

export function fitStockCardBody(
  body: StockQuoteCardBody,
  maxChars = STOCK_CARD_PERSISTED_MAX_CHARS,
): StockQuoteCardBody {
  let fitted = body;
  const size = (value: StockQuoteCardBody) => JSON.stringify(value).length;
  while (
    size(fitted) > maxChars &&
    fitted.chart &&
    fitted.chart.points.length > MIN_FITTED_POINTS
  ) {
    const target = Math.max(MIN_FITTED_POINTS, Math.floor(fitted.chart.points.length * 0.75));
    fitted = {
      ...fitted,
      chart: { ...fitted.chart, points: thinPoints(fitted.chart.points, target) },
    };
  }
  if (size(fitted) > maxChars && fitted.chart) {
    const { chart: _dropped, ...rest } = fitted;
    fitted = rest;
  }
  return fitted;
}

function signed(value: number, digits = 2): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;
}

export function stockFallbackText(body: StockQuoteCardBody): string {
  const lines = [
    `${body.name} (${body.symbol}): ${money(body.price, body.currency)} ` +
      `${signed(body.change)} (${signed(body.changePercent)}%)`,
  ];
  if (body.sample) lines.push('Sample data: made-up prices for testing.');
  if (body.extended) {
    lines.push(
      `${body.extended.session === 'pre' ? 'Pre-market' : 'After hours'}: ` +
        `${money(body.extended.price, body.currency)} (${signed(body.extended.changePercent)}%)`,
    );
  }
  for (const stat of body.stats.slice(0, 3)) lines.push(`${stat.label}: ${stat.value}`);
  return lines.join('\n');
}

export type StockQuoteToolOutcome =
  | {
      ok: true;
      content: string;
      /** The same figures for a client that draws no card: no card trailer, source and time stated. */
      plainContent: string;
      card: InteractiveCard;
      body: StockQuoteCardBody;
    }
  | { ok: false; content: string };

export async function executeStockQuoteTool(
  args: unknown,
  context: {
    toolCallId: string;
    signal?: AbortSignal;
    provider?: StockQuoteProvider | null;
    now?: () => Date;
  },
): Promise<StockQuoteToolOutcome> {
  const input = StockQuoteToolInputSchema.safeParse(args);
  if (!input.success) {
    return { ok: false, content: 'get_stock_quote needs a ticker symbol, such as NVDA.' };
  }
  const provider = context.provider === undefined ? resolveStockQuoteProvider() : context.provider;
  if (!provider) {
    return {
      ok: false,
      content:
        'Live stock quotes are not available. Search the web for the price and say when it is from.',
    };
  }
  const symbol = input.data.symbol;
  const timeout = AbortSignal.timeout(STOCK_TIMEOUT_MS);
  const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;

  let snapshot: StockSnapshot | null;
  let chart: StockQuoteChart | null = null;
  try {
    [snapshot, chart] = await Promise.all([
      provider.snapshot(symbol, signal),
      provider.chart(symbol, '1D', signal).catch(() => null),
    ]);
  } catch {
    return {
      ok: false,
      content:
        'The market data service could not be reached. Say so plainly, and do not give a price ' +
        'from memory; search the web if the user needs a figure.',
    };
  }
  if (!snapshot) {
    return {
      ok: false,
      content: `No quote was found for "${symbol}". Check the ticker or ask the user which company they mean.`,
    };
  }

  if (!isCompleteSnapshot(snapshot)) {
    return { ok: false, content: incompleteQuoteContent(snapshot, provider) };
  }

  const body = fitStockCardBody(stockQuoteCardBody(snapshot, chart, provider));
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: STOCK_QUOTE_CARD_KIND,
      createdAt: (context.now ?? (() => new Date()))().toISOString(),
      fallback: { headline: `${body.name} (${body.symbol})`, text: stockFallbackText(body) },
      producedBy: { toolCallId: context.toolCallId, toolName: STOCK_QUOTE_TOOL_NAME },
      body,
    },
  });
  if (!card?.recognized || card.kind !== STOCK_QUOTE_CARD_KIND) {
    return { ok: false, content: 'The stock card could not be rendered.' };
  }

  const { chart: _chart, ...forModel } = body;
  return {
    ok: true,
    content:
      JSON.stringify(forModel) +
      '\n\nThe user can already see this as a stock card with the price, chart and stats. ' +
      'Do not repeat the stats as a list. Answer the question in a sentence or two using these ' +
      'figures and their time' +
      (body.sample
        ? '. These are SAMPLE prices for testing, not real market data: say so plainly.'
        : '; for why it moved, search the news.'),
    plainContent:
      JSON.stringify(forModel) +
      "\n\nThis user's app draws no stock card, so give the quote in your answer: the price, " +
      'the change and its percent, and the time it is as of (asOf), and name the source ' +
      `(${body.source.name}). Use these figures, not memory` +
      (body.sample
        ? '. These are SAMPLE prices for testing, not real market data: say so plainly.'
        : '; for why it moved, search the news.'),
    card,
    body,
  };
}
