import 'server-only';

import { z } from 'zod';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import {
  CURRENCY_RATE_DATE_LABEL,
  CURRENCY_TOOL_NAME,
  INTERACTIVE_CARD_SCHEMA_VERSION,
  currencyRateDateText,
  currencyRateText,
  type InteractiveCard,
} from '@agiworkforce/types';

export { CURRENCY_TOOL_NAME };
const FRANKFURTER = 'https://api.frankfurter.dev/v1/';
const TIMEOUT_MS = 6000;
const TREND_DAYS = 30;

export function isCurrencyTool(name: string): boolean {
  return name === CURRENCY_TOOL_NAME;
}

/** AGI_CURRENCY_TOOL=0 turns the tool off. Frankfurter is free, keyless and allows commercial use. */
export function currencyToolEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['AGI_CURRENCY_TOOL'] !== '0';
}

const CODES =
  'usd|eur|gbp|jpy|inr|cny|rmb|aud|cad|chf|hkd|sgd|sek|nok|dkk|nzd|krw|mxn|brl|zar|try|pln|czk|huf|ils|thb|idr|myr|php|ron|bgn|isk';
const CURRENCY_INTENT_RE = new RegExp(
  `\\b(?:exchange\\s+rates?|currency|convert\\b[^.?!]{0,40}\\b(?:${CODES}|dollars?|euros?|pounds?|yen|rupees?|yuan|francs?|pesos?|won|reais|rand|kronor|zloty)|(?:${CODES})\\s*(?:to|in|into|vs\\.?|/)\\s*(?:${CODES}))\\b|\\b\\d[\\d,.]*\\s*(?:${CODES}|dollars?|euros?|pounds?|yen|rupees?)\\s+(?:to|in|into)\\b`,
  'i',
);

export function hasCurrencyIntent(userMessage: string): boolean {
  return CURRENCY_INTENT_RE.test(userMessage);
}

export function createCurrencyToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: CURRENCY_TOOL_NAME,
      description:
        'Convert between two currencies at the latest central-bank reference rate and show a ' +
        'converter card the user can type amounts into, with a 30-day trend. Call it for any ' +
        'exchange-rate or currency-conversion question instead of searching the web. Rates are ' +
        'daily reference rates, not live trading prices.',
      parameters: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'ISO 4217 code to convert from, such as USD.' },
          to: { type: 'string', description: 'ISO 4217 code to convert to, such as EUR.' },
          amount: { type: 'number', description: 'Amount to convert. Default 1.' },
        },
        required: ['from', 'to'],
        additionalProperties: false,
      },
    },
  };
}

const InputSchema = z
  .object({
    from: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{3}$/)),
    to: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{3}$/)),
    amount: z.number().finite().positive().max(1e12).optional(),
  })
  .strict();

const LatestSchema = z.object({ date: z.string(), rates: z.record(z.string(), z.number()) });
const SeriesSchema = z.object({ rates: z.record(z.string(), z.record(z.string(), z.number())) });

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function getJson(
  url: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok)
    throw Object.assign(new Error(`rates ${response.status}`), { status: response.status });
  return response.json();
}

function amountText(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
}

export type CurrencyToolOutcome =
  | {
      ok: true;
      content: string;
      /** The same figures for a client that draws no card: no card trailer, source and date stated. */
      plainContent: string;
      card: InteractiveCard;
      rate: number;
      date: string;
    }
  | { ok: false; content: string };

export async function executeCurrencyTool(
  args: unknown,
  context: { toolCallId: string; signal?: AbortSignal; now?: () => Date; fetchImpl?: typeof fetch },
): Promise<CurrencyToolOutcome> {
  const input = InputSchema.safeParse(args);
  if (!input.success) {
    return {
      ok: false,
      content: 'convert_currency needs two ISO currency codes, such as from USD to EUR.',
    };
  }
  const { from, to } = input.data;
  const amount = input.data.amount ?? 1;
  if (from === to) return { ok: false, content: 'Both currencies are the same; answer directly.' };
  const fetchImpl = context.fetchImpl ?? fetch;
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;
  const now = (context.now ?? (() => new Date()))();
  const start = isoDay(new Date(now.getTime() - TREND_DAYS * 86_400_000));

  let rate: number;
  let date: string;
  let trend: Array<{ x: string; y: number }> = [];
  try {
    const [latestRaw, seriesRaw] = await Promise.all([
      getJson(`${FRANKFURTER}latest?from=${from}&to=${to}`, signal, fetchImpl),
      getJson(`${FRANKFURTER}${start}..?from=${from}&to=${to}`, signal, fetchImpl).catch(
        () => null,
      ),
    ]);
    const latest = LatestSchema.parse(latestRaw);
    const value = latest.rates[to];
    if (value === undefined) throw Object.assign(new Error('missing'), { status: 404 });
    rate = value;
    date = latest.date;
    const series = SeriesSchema.safeParse(seriesRaw);
    if (series.success) {
      trend = Object.entries(series.data.rates)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, rates]) => ({ x: day.slice(5), y: Number((rates[to] ?? NaN).toFixed(6)) }))
        .filter((point) => Number.isFinite(point.y));
    }
  } catch (error) {
    const status = (error as { status?: number }).status;
    return status === 404 || status === 422
      ? {
          ok: false,
          content: `No reference rate is published for ${from} to ${to}. Say so, and search the web if the user needs a market rate.`,
        }
      : {
          ok: false,
          content:
            'The exchange-rate service could not be reached. Say so; do not give a rate from memory.',
        };
  }

  const first = trend[0]?.y;
  const change = first ? ((rate - first) / first) * 100 : null;
  const blocks: unknown[] = [
    {
      type: 'columns',
      id: 'converter',
      blocks: [
        {
          type: 'input',
          id: 'amount',
          label: `Amount in ${from}`,
          inputType: 'number',
          value: String(amount),
          readout: `{amount} ${from} = {= amount * ${rate}} ${to}`,
        },
        {
          type: 'input',
          id: 'amount_back',
          label: `Amount in ${to}`,
          inputType: 'number',
          value: String(Number((amount * rate).toFixed(2))),
          readout: `{amount_back} ${to} = {= amount_back / ${rate}} ${from}`,
        },
      ],
    },
    {
      type: 'keyvalue',
      id: 'rate',
      items: [
        { label: `1 ${from}`, value: `${currencyRateText(rate)} ${to}` },
        { label: `1 ${to}`, value: `${currencyRateText(1 / rate)} ${from}` },
        ...(change !== null
          ? [
              {
                label: `${TREND_DAYS}-day change`,
                value: `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`,
              },
            ]
          : []),
        { label: CURRENCY_RATE_DATE_LABEL, value: currencyRateDateText(date) },
      ],
    },
  ];
  if (trend.length >= 3) {
    blocks.push({
      type: 'disclosure',
      id: 'trend_view',
      summary: `Last ${TREND_DAYS} days`,
      open: false,
      blocks: [
        {
          type: 'chart',
          id: 'trend',
          title: `${from} to ${to}, last ${TREND_DAYS} days`,
          chart: 'line',
          series: [{ name: `${from}/${to}`, points: trend.slice(-40) }],
        },
      ],
    });
  }
  blocks.push({
    type: 'text',
    id: 'source',
    markdown:
      'Central-bank reference rates via Frankfurter, published once a working day. Banks and card networks add their own margin.',
  });
  const body = { title: `${from} to ${to}`, blocks };
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: 'answer-ui.v1',
      createdAt: now.toISOString(),
      fallback: {
        headline: body.title,
        text: `${amountText(amount)} ${from} = ${amountText(amount * rate)} ${to} (rate ${currencyRateText(rate)}, ${currencyRateDateText(date)})`,
      },
      producedBy: { toolCallId: context.toolCallId, toolName: CURRENCY_TOOL_NAME },
      body,
    },
  });
  if (!card?.recognized || card.kind !== 'answer-ui.v1') {
    return { ok: false, content: 'The converter card could not be rendered.' };
  }
  return {
    ok: true,
    content:
      JSON.stringify({
        from,
        to,
        amount,
        converted: Number((amount * rate).toFixed(4)),
        rate,
        date,
        change30d: change,
      }) +
      '\n\nThe user sees a converter card that works in both directions, this rate and a 30-day ' +
      'trend behind a toggle. Give the converted ' +
      'amount in one sentence with the rate date, and note that banks add a margin. Do not repeat the card.',
    plainContent:
      JSON.stringify({
        from,
        to,
        amount,
        converted: Number((amount * rate).toFixed(4)),
        rate,
        date,
        change30d: change,
      }) +
      "\n\nThis user's app draws no converter card, so give the converted amount in your answer " +
      'with the rate and its date, say the rate is a central-bank reference rate from Frankfurter, ' +
      'and note that banks add a margin.',
    card,
    rate,
    date,
  };
}
