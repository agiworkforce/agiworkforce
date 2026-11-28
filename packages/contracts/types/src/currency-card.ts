import {
  ANSWER_UI_CARD_KIND,
  ANSWER_UI_NUMBER_LOCALE,
  parseAnswerUiTemplate,
  walkAnswerUiBlocks,
  type AnswerUiBlock,
  type AnswerUiCardBody,
} from './answer-ui';
import type { InteractiveCard } from './interactive-cards';

export const CURRENCY_TOOL_NAME = 'convert_currency';
export const CURRENCY_RATE_DATE_LABEL = 'Rate date';
export const CURRENCY_TABLE_NAME_COLUMN = 'Currency';
export const CURRENCY_TABLE_AMOUNT_COLUMN = 'Amount';

const AMOUNT_INPUT_ID = 'amount';
const RATE_BLOCK_ID = 'rate';
const SOURCE_BLOCK_ID = 'source';
const AMOUNT_LABEL_RE = /^Amount in ([A-Z]{3})$/;
const PAIR_TEXT_RE = /^ ([A-Z]{3}) = $/;
const TAIL_TEXT_RE = /^ ([A-Z]{3})$/;
const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const REGIONAL_INDICATOR_A = 0x1f1e6;
const EURO_CODE = 'EUR';
const EURO_REGION = 'EU';
const FUND_PREFIX = 'X';
const DEFAULT_FRACTION_DIGITS = 2;

const RATE_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
};

/** "2026-11-27" reads as "Nov 27, 2026". Anything else is already in words and is kept. */
export function currencyRateDateText(date: string): string {
  const match = ISO_DAY_RE.exec(date.trim());
  if (!match) return date;
  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(day.getTime())) return date;
  try {
    return new Intl.DateTimeFormat(ANSWER_UI_NUMBER_LOCALE, RATE_DATE_OPTIONS).format(day);
  } catch {
    return date;
  }
}

export function currencyRateText(value: number): string {
  return value >= 100 ? value.toFixed(2) : value >= 1 ? value.toFixed(4) : value.toPrecision(4);
}

function currencyFormat(code: string, options: Intl.NumberFormatOptions = {}) {
  try {
    return new Intl.NumberFormat(ANSWER_UI_NUMBER_LOCALE, {
      style: 'currency',
      currency: code,
      ...options,
    });
  } catch {
    return null;
  }
}

export function currencyFractionDigits(code: string): number {
  return currencyFormat(code)?.resolvedOptions().maximumFractionDigits ?? DEFAULT_FRACTION_DIGITS;
}

/** The amount as the target currency writes it: "€227.80", "¥39,885". */
export function currencyAmountText(amount: number, code: string): string {
  return (
    currencyFormat(code)?.format(amount) ??
    `${new Intl.NumberFormat(ANSWER_UI_NUMBER_LOCALE).format(amount)} ${code}`
  );
}

function amountWithCode(amount: number, code: string): string {
  const text =
    currencyFormat(code, Number.isInteger(amount) ? { minimumFractionDigits: 0 } : {})?.format(
      amount,
    ) ?? new Intl.NumberFormat(ANSWER_UI_NUMBER_LOCALE).format(amount);
  return text.includes(code) ? text : `${text} ${code}`;
}

export function currencyName(code: string): string {
  const DisplayNames = (Intl as { DisplayNames?: typeof Intl.DisplayNames }).DisplayNames;
  if (typeof DisplayNames !== 'function') return code;
  try {
    const name = new DisplayNames([ANSWER_UI_NUMBER_LOCALE], { type: 'currency' }).of(code);
    return name && name !== code ? name : code;
  } catch {
    return code;
  }
}

/** A currency code's first two letters name its country; the euro uses the EU flag. */
export function currencyFlag(code: string): string | null {
  if (!/^[A-Z]{3}$/.test(code) || code.startsWith(FUND_PREFIX)) return null;
  const region = code === EURO_CODE ? EURO_REGION : code.slice(0, 2);
  return String.fromCodePoint(
    ...[...region].map((letter) => REGIONAL_INDICATOR_A + letter.charCodeAt(0) - 65),
  );
}

/** Thousands separators for a field that is not being edited; text that is not a number is kept. */
export function groupedNumberText(raw: string, fractionDigits = DEFAULT_FRACTION_DIGITS): string {
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (trimmed === '' || !Number.isFinite(value)) return raw;
  return new Intl.NumberFormat(ANSWER_UI_NUMBER_LOCALE, {
    minimumFractionDigits: Number.isInteger(value) ? 0 : fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/** What a person types into an amount field, with any separators they typed removed. */
export function plainNumberInput(text: string): string {
  const kept = text.replace(/[^\d.]/g, '');
  const point = kept.indexOf('.');
  return point === -1
    ? kept
    : `${kept.slice(0, point + 1)}${kept.slice(point + 1).replace(/\./g, '')}`;
}

export function convertCurrencyField(raw: string, factor: number, fractionDigits: number): string {
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (trimmed === '' || !Number.isFinite(value)) return '';
  return String(Number((value * factor).toFixed(fractionDigits)));
}

export interface CurrencyPair {
  from: string;
  to: string;
  amount: number;
  rate: number;
  date: string;
  source: string;
}

type AnswerUiCardLike = {
  kind: string;
  producedBy: { toolName: string };
  body: AnswerUiCardBody;
};

function flatBlocks(body: AnswerUiCardBody): AnswerUiBlock[] {
  const blocks: AnswerUiBlock[] = [];
  walkAnswerUiBlocks(body.blocks, (block) => blocks.push(block));
  return blocks;
}

function readoutPair(
  template: string | undefined,
): { from: string; to: string; rate: number } | null {
  if (!template) return null;
  const [lead, pair, product, tail, ...rest] = parseAnswerUiTemplate(template);
  if (rest.length > 0 || lead?.kind !== 'ref' || lead.id !== AMOUNT_INPUT_ID) return null;
  if (pair?.kind !== 'text' || tail?.kind !== 'text') return null;
  const from = PAIR_TEXT_RE.exec(pair.text)?.[1];
  const to = TAIL_TEXT_RE.exec(tail.text)?.[1];
  const expression = product?.kind === 'expression' ? product.expression : null;
  if (
    !from ||
    !to ||
    expression?.kind !== 'bin' ||
    expression.op !== '*' ||
    expression.left.kind !== 'ref' ||
    expression.left.id !== AMOUNT_INPUT_ID ||
    expression.right.kind !== 'num'
  ) {
    return null;
  }
  const rate = expression.right.value;
  return Number.isFinite(rate) && rate > 0 ? { from, to, rate } : null;
}

/**
 * Reads a convert_currency card back into its pair, from either stored layout:
 * a lone amount field, or the two-way converter. Anything else returns null
 * and renders as a plain answer UI card.
 */
export function currencyPairOf(card: AnswerUiCardLike): CurrencyPair | null {
  if (card.kind !== ANSWER_UI_CARD_KIND || card.producedBy.toolName !== CURRENCY_TOOL_NAME) {
    return null;
  }
  const blocks = flatBlocks(card.body);
  const input = blocks.find((block) => block.type === 'input' && block.id === AMOUNT_INPUT_ID);
  if (input?.type !== 'input' || input.inputType !== 'number') return null;
  const from = AMOUNT_LABEL_RE.exec(input.label)?.[1];
  const pair = readoutPair(input.readout);
  const amount = Number(input.value);
  if (!from || pair?.from !== from || pair.to === from) return null;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const rates = card.body.blocks.find(
    (block) => block.type === 'keyvalue' && block.id === RATE_BLOCK_ID,
  );
  const date =
    rates?.type === 'keyvalue'
      ? rates.items.find((item) => item.label === CURRENCY_RATE_DATE_LABEL)?.value
      : undefined;
  const source = card.body.blocks.find(
    (block) => block.type === 'text' && block.id === SOURCE_BLOCK_ID,
  );
  if (!date || source?.type !== 'text') return null;
  return { from, to: pair.to, amount, rate: pair.rate, date, source: source.markdown };
}

const pairCardBodies = new WeakMap<AnswerUiCardBody, AnswerUiCardBody | null>();

/**
 * A single-pair card as stored, with its rate date in words. Null for anything
 * else. The same stored body always yields the same object, so a renderer's
 * memoised controls and values survive a re-render.
 */
export function currencyPairCardBody(card: AnswerUiCardLike): AnswerUiCardBody | null {
  if (card.producedBy.toolName !== CURRENCY_TOOL_NAME) return null;
  const known = pairCardBodies.get(card.body);
  if (known !== undefined) return known;
  const body = humanizedPairBody(card);
  pairCardBodies.set(card.body, body);
  return body;
}

function humanizedPairBody(card: AnswerUiCardLike): AnswerUiCardBody | null {
  if (!currencyPairOf(card)) return null;
  return {
    ...card.body,
    blocks: card.body.blocks.map((block) =>
      block.type === 'keyvalue' && block.id === RATE_BLOCK_ID
        ? {
            ...block,
            items: block.items.map((item) =>
              item.label === CURRENCY_RATE_DATE_LABEL
                ? { ...item, value: currencyRateDateText(item.value) }
                : item,
            ),
          }
        : block,
    ),
  };
}

export interface CurrencyTableRow {
  code: string;
  flag: string | null;
  name: string;
  amount: string;
  rate: string;
}

export interface CurrencyConverterView {
  from: string;
  to: string;
  rate: number;
  fromDigits: number;
  toDigits: number;
  fromValue: string;
  toValue: string;
}

export interface CurrencyTableView {
  label: string;
  lead: string;
  rateColumn: string;
  rows: CurrencyTableRow[];
  converter: CurrencyConverterView;
  source: string;
}

function tableView(pairs: readonly CurrencyPair[]): CurrencyTableView {
  const [first] = pairs as [CurrencyPair, ...CurrencyPair[]];
  const { from, amount } = first;
  const toDigits = currencyFractionDigits(first.to);
  return {
    label: `${from} to ${pairs.map((pair) => pair.to).join(', ')}`,
    lead: `As of ${currencyRateDateText(first.date)}, ${amountWithCode(amount, from)} is approximately:`,
    rateColumn: `Rate per ${from}`,
    rows: pairs.map((pair) => ({
      code: pair.to,
      flag: currencyFlag(pair.to),
      name: currencyName(pair.to),
      amount: currencyAmountText(amount * pair.rate, pair.to),
      rate: currencyRateText(pair.rate),
    })),
    converter: {
      from,
      to: first.to,
      rate: first.rate,
      fromDigits: currencyFractionDigits(from),
      toDigits,
      fromValue: String(amount),
      toValue: convertCurrencyField(String(amount), first.rate, toDigits),
    },
    source: first.source,
  };
}

export type CurrencyCardRun<T> =
  | { type: 'card'; card: T }
  | { type: 'currency-table'; key: string; cards: T[]; view: CurrencyTableView };

function pairOfCard(card: InteractiveCard): CurrencyPair | null {
  return card.recognized && card.kind === ANSWER_UI_CARD_KIND ? currencyPairOf(card) : null;
}

function joins(run: readonly CurrencyPair[], next: CurrencyPair): boolean {
  const first = run[0];
  return (
    first !== undefined &&
    next.from === first.from &&
    next.amount === first.amount &&
    next.date === first.date &&
    run.every((pair) => pair.to !== next.to)
  );
}

/**
 * Consecutive currency cards from one turn that convert the same amount from
 * the same currency on the same rate date become one table. Every other card,
 * a lone conversion included, stays as it is.
 */
export function groupCurrencyCards<T extends InteractiveCard>(
  cards: readonly T[],
): CurrencyCardRun<T>[] {
  const runs: CurrencyCardRun<T>[] = [];
  let pending: Array<{ card: T; pair: CurrencyPair }> = [];
  const flush = () => {
    if (pending.length >= 2) {
      runs.push({
        type: 'currency-table',
        key: pending.map(({ card }) => card.cardId).join('|'),
        cards: pending.map(({ card }) => card),
        view: tableView(pending.map(({ pair }) => pair)),
      });
    } else {
      for (const { card } of pending) runs.push({ type: 'card', card });
    }
    pending = [];
  };
  for (const card of cards) {
    const pair = pairOfCard(card);
    if (!pair) {
      flush();
      runs.push({ type: 'card', card });
      continue;
    }
    if (
      pending.length > 0 &&
      !joins(
        pending.map((entry) => entry.pair),
        pair,
      )
    ) {
      flush();
    }
    pending.push({ card, pair });
  }
  flush();
  return runs;
}
