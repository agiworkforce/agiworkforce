import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ITINERARY_CARD_KIND } from '@/lib/places/itinerary-tool';
import { ANSWER_UI_CARD_KIND } from '@/lib/services/answer-ui-tool-service';
import { PRODUCT_COMPARISON_CARD_KIND } from '@/lib/services/product-comparison-tool-service';
import { QUIZ_CARD_KIND } from '@/lib/services/quiz-tool-service';
import { STOCK_QUOTE_CARD_KIND } from '@/lib/services/stock-quote/stock-quote-tool-service';
import { TRANSLATION_CARD_KIND } from '@/lib/services/translation-tool-service';
import type { CloudChatSurface } from '@/lib/free-chat-surface-policy';

import {
  applyClarifyCardCapability,
  applyCurrencyToolCapability,
  applyItineraryToolCapability,
  applyMapSearchCardCapability,
  applyQuizToolCapability,
  applyStockQuoteToolCapability,
  applyTimeToolCapability,
  applyTranslationToolCapability,
  applyWeatherToolCapability,
  clientDrawsCardKind,
  liveCardFacts,
  productComparisonOffer,
  type ChatCompletionRequest,
} from './request-processor';

const ALL_KINDS = [
  ANSWER_UI_CARD_KIND,
  'clarify.v1',
  'map-search.v1',
  QUIZ_CARD_KIND,
  STOCK_QUOTE_CARD_KIND,
  TRANSLATION_CARD_KIND,
  ITINERARY_CARD_KIND,
  PRODUCT_COMPARISON_CARD_KIND,
];

const SEARCH_TOOL = [{ type: 'function', function: { name: 'web_search', parameters: {} } }];

type Offer = (request: ChatCompletionRequest, surface: CloudChatSurface) => string | null;

type CommonParams = {
  surface: CloudChatSurface;
  toolsCapable: boolean;
  userMessage: string;
  stableTools: boolean;
};

function toolName(tool: unknown): string {
  return (tool as { function?: { name?: string } }).function?.name ?? '';
}

function toolOffer(
  apply: (request: ChatCompletionRequest, params: CommonParams) => unknown,
): Offer {
  return (request, surface) => {
    apply(request, { surface, toolsCapable: true, userMessage: 'hello', stableTools: true });
    return request.tools?.map(toolName)[0] ?? null;
  };
}

const LIVE_DATA = ['weather', 'time', 'currency', 'stock'];

const OFFERS: Record<string, Offer> = {
  clarify: toolOffer((r, p) => applyClarifyCardCapability(r, { ...p, hasAttachment: false })),
  map: toolOffer((r, p) => applyMapSearchCardCapability(r, { ...p, placesSearchOffered: false })),
  weather: toolOffer(applyWeatherToolCapability),
  time: toolOffer(applyTimeToolCapability),
  currency: toolOffer(applyCurrencyToolCapability),
  quiz: toolOffer(applyQuizToolCapability),
  stock: toolOffer(applyStockQuoteToolCapability),
  translation: toolOffer(applyTranslationToolCapability),
  itinerary: toolOffer(applyItineraryToolCapability),
  comparison: (request, surface) =>
    productComparisonOffer(request, {
      surface,
      toolsCapable: true,
      userMessage: 'hello',
      tools: SEARCH_TOOL,
      stableTools: true,
    })?.name ?? null,
};

function chat(supported: readonly string[] | undefined): ChatCompletionRequest {
  return {
    model: 'auto',
    messages: [{ role: 'user', content: 'hello' }],
    stream: true,
    ...(supported ? { x_interactive_cards: { supported: [...supported], canRespond: true } } : {}),
  };
}

function offersFor(surface: CloudChatSurface, supported: readonly string[] | undefined) {
  return Object.fromEntries(
    Object.entries(OFFERS).map(([name, offer]) => [name, offer(chat(supported), surface)]),
  );
}

function cardOffers(surface: CloudChatSurface, supported: readonly string[] | undefined) {
  return Object.entries(offersFor(surface, supported)).filter(
    ([name]) => !LIVE_DATA.includes(name),
  );
}

function offeredNames(surface: CloudChatSurface, supported: readonly string[]): string[] {
  return Object.entries(offersFor(surface, supported))
    .filter(([, tool]) => tool !== null)
    .map(([name]) => name);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('card tool offers', () => {
  it('gives desktop exactly the offers web gets, for every card tool', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    const web = offersFor('web', ALL_KINDS);
    expect(web).toEqual(
      Object.fromEntries(Object.keys(OFFERS).map((k) => [k, expect.any(String)])),
    );
    expect(offersFor('desktop', ALL_KINDS)).toEqual(web);
  });

  it('gives desktop the live card list web gets, recipe and news included', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    const params = { toolsCapable: true, placesAvailable: true };
    const web = liveCardFacts(chat(ALL_KINDS), { ...params, surface: 'web' });
    expect(web).toEqual(
      expect.arrayContaining(['stocks', 'quiz', 'translation', 'world_time', 'recipe', 'news']),
    );
    expect(liveCardFacts(chat(ALL_KINDS), { ...params, surface: 'desktop' })).toEqual(web);
  });

  it.each(['web', 'desktop', 'mobile', 'chrome', 'vscode', 'cli', 'api'] as const)(
    'offers no card tool on %s when the client declares no kinds',
    (surface) => {
      vi.stubEnv('FMP_API_KEY', 'test-key');
      vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
      expect(cardOffers(surface, undefined).filter(([, tool]) => tool)).toEqual([]);
      expect(cardOffers(surface, []).filter(([, tool]) => tool)).toEqual([]);
      const facts = liveCardFacts(chat([]), {
        surface,
        toolsCapable: true,
        placesAvailable: true,
      });
      expect(facts.filter((fact) => !fact.endsWith('_lookup'))).toEqual(
        surface === 'web' || surface === 'desktop' ? ['recipe', 'news'] : [],
      );
    },
  );

  it('offers a card tool only for the kind the client declared', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    const cardsOf = (kinds: string[]) =>
      cardOffers('desktop', kinds)
        .filter(([, tool]) => tool)
        .map(([name]) => name);
    expect(cardsOf([QUIZ_CARD_KIND])).toEqual(['quiz']);
    expect(cardsOf([TRANSLATION_CARD_KIND])).toEqual(['translation']);
    expect(cardsOf([ANSWER_UI_CARD_KIND])).toEqual([]);
  });

  it('offers nothing on a turn that cannot call tools', () => {
    const request = chat(ALL_KINDS);
    applyWeatherToolCapability(request, {
      surface: 'desktop',
      toolsCapable: false,
      userMessage: 'weather in Paris',
      stableTools: true,
    });
    expect(request.tools).toBeUndefined();
  });

  it('offers nothing to a request that does not stream', () => {
    const request = { ...chat(ALL_KINDS), stream: false };
    applyTimeToolCapability(request, {
      surface: 'desktop',
      toolsCapable: true,
      userMessage: 'what time is it in Tokyo',
      stableTools: true,
    });
    expect(request.tools).toBeUndefined();
  });

  it('keeps the API surface out even when it declares kinds', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    expect(offeredNames('api', ALL_KINDS)).toEqual([]);
  });
});

describe('capability overview of live data', () => {
  const params = { toolsCapable: true, placesAvailable: false };
  const LOOKUPS = ['weather_lookup', 'stocks_lookup', 'currency_lookup', 'world_time_lookup'];

  it('names live weather, stocks, currency and time as lookups on the CLI, which draws no card', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    expect(liveCardFacts(chat(undefined), { ...params, surface: 'cli' })).toEqual(LOOKUPS);
    expect(liveCardFacts(chat([]), { ...params, surface: 'vscode' })).toEqual(LOOKUPS);
  });

  it('names them as cards on web when the client draws the kinds', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    expect(
      liveCardFacts(chat([ANSWER_UI_CARD_KIND, STOCK_QUOTE_CARD_KIND]), {
        ...params,
        surface: 'web',
      }),
    ).toEqual(['weather', 'stocks', 'currency', 'world_time', 'recipe', 'news']);
  });

  it('names each as a card or a lookup by its own kind', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    expect(
      liveCardFacts(chat([ANSWER_UI_CARD_KIND]), { ...params, surface: 'web' }).slice(0, 4),
    ).toEqual(['weather', 'stocks_lookup', 'currency', 'world_time']);
  });

  it('leaves stocks out with no market data provider, and everything out when tools are off', () => {
    vi.stubEnv('FMP_API_KEY', '');
    vi.stubEnv('AGI_STOCK_SAMPLE', '');
    expect(liveCardFacts(chat([]), { ...params, surface: 'cli' })).toEqual([
      'weather_lookup',
      'currency_lookup',
      'world_time_lookup',
    ]);
    expect(liveCardFacts(chat([]), { ...params, toolsCapable: false, surface: 'cli' })).toEqual([]);
    expect(liveCardFacts(chat([]), { ...params, surface: 'api' })).toEqual([]);
  });
});

describe('live data tool offers', () => {
  it.each(['web', 'desktop', 'mobile', 'chrome', 'vscode', 'cli'] as const)(
    'offers weather, time, currency and stock quotes on %s whether or not the client draws cards',
    (surface) => {
      vi.stubEnv('FMP_API_KEY', 'test-key');
      vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
      expect(offeredNames(surface, [])).toEqual(expect.arrayContaining(LIVE_DATA));
      expect(offeredNames(surface, ['clarify.v1'])).toEqual(expect.arrayContaining(LIVE_DATA));
      expect(offeredNames(surface, ALL_KINDS)).toEqual(expect.arrayContaining(LIVE_DATA));
    },
  );

  it('gives the CLI the live data tools and nothing that needs a card', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    expect(offeredNames('cli', [])).toEqual(LIVE_DATA);
  });

  it('leaves the stock tool out when no market data provider is configured', () => {
    vi.stubEnv('FMP_API_KEY', '');
    vi.stubEnv('AGI_STOCK_SAMPLE', '');
    expect(offeredNames('cli', [])).toEqual(['weather', 'time', 'currency']);
  });

  it('keeps the API surface and a turn that cannot call tools out', () => {
    vi.stubEnv('FMP_API_KEY', 'test-key');
    vi.stubEnv('AGI_FMP_DISPLAY_LICENSE', '1');
    expect(offeredNames('api', [])).toEqual([]);
    const request = chat([]);
    applyWeatherToolCapability(request, {
      surface: 'cli',
      toolsCapable: false,
      userMessage: 'weather in Paris',
      stableTools: true,
    });
    expect(request.tools).toBeUndefined();
  });

  it('answers whether the client draws a kind from its declared list alone', () => {
    expect(clientDrawsCardKind(['stock-quote.v1'], STOCK_QUOTE_CARD_KIND)).toBe(true);
    expect(clientDrawsCardKind(['answer-ui.v1'], STOCK_QUOTE_CARD_KIND)).toBe(false);
    expect(clientDrawsCardKind([], ANSWER_UI_CARD_KIND)).toBe(false);
    expect(clientDrawsCardKind(undefined, ANSWER_UI_CARD_KIND)).toBe(false);
  });
});

describe('card tool surface rule', () => {
  const source = readFileSync(join(__dirname, 'request-processor.ts'), 'utf8');

  it('keeps one surface rule instead of a copy in each offer', () => {
    expect(source).not.toMatch(/params\.surface !== 'web'/);
    expect(source).not.toMatch(/params\.surface !== 'desktop'/);
    expect(source.match(/const CARD_TOOL_SURFACES\b/g)).toHaveLength(1);
    expect(source.match(/CARD_TOOL_SURFACES\.has\(/g)?.length).toBeLessThanOrEqual(3);
  });
});
