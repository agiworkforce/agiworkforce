import { z } from 'zod';
import { AnswerUiCardBodySchema } from './answer-ui';
import { ManagedMediaImageAspectRatioSchema } from './managed-media';
import {
  isAllowedMapSearchProviderUrl,
  isAllowedPlaceDirectionsUrl,
  isGoogleMapsLinkUrl,
} from './map-urls';
import { cardForStorage } from './places-storage';
import {
  capInteractiveCards,
  CLARIFY_HEADER_MAX_LENGTH,
  CLARIFY_MAX_OPTIONS,
  CLARIFY_MAX_QUESTIONS,
  CLARIFY_MIN_OPTIONS,
  CLARIFY_OTHER_MAX_LENGTH,
  IMAGE_CARD_MAX_IMAGES,
  IMAGE_TOOL_PROMPT_MAX_LENGTH,
  INTERACTIVE_CARDS_MAX_PER_MESSAGE,
  INTERACTIVE_CARDS_METADATA_KEY,
  INTERACTIVE_CARD_MAX_SERIALIZED_LENGTH,
  INTERACTIVE_CARD_SCHEMA_VERSION,
  ITINERARY_DAY_LABEL_MAX_LENGTH,
  ITINERARY_MAX_STOPS,
  ITINERARY_NOTE_MAX_LENGTH,
  MAP_SEARCH_MAX_PLACES,
  MAP_SEARCH_MAX_ZOOM,
  MAP_SEARCH_MIN_ZOOM,
  MAP_SEARCH_QUERY_MAX_LENGTH,
  MAP_SEARCH_UNRESOLVED_STOP_MAX_LENGTH,
  PLACES_CARD_ADDRESS_MAX_LENGTH,
  PLACES_CARD_ATTRIBUTION_MAX_LENGTH,
  PLACES_CARD_CATEGORY_MAX_LENGTH,
  PLACES_CARD_LOCAL_TIME_MAX_LENGTH,
  PLACES_CARD_MAX_PHOTOS_PER_PLACE,
  PLACES_CARD_MAX_PLACES,
  PLACES_CARD_MAX_RATING,
  PLACES_CARD_MIN_RATING,
  PLACES_CARD_NAME_MAX_LENGTH,
  PLACES_CARD_PHOTO_REFERENCE_MAX_LENGTH,
  PLACES_CARD_PLACE_ID_MAX_LENGTH,
  PLACES_SEARCH_NEAR_MAX_LENGTH,
  PLACES_SEARCH_QUERY_MAX_LENGTH,
  PLACE_PRICE_LEVELS,
  PRODUCT_COMPARISON_BEST_FOR_MAX_LENGTH,
  PRODUCT_COMPARISON_MAX_PRODUCTS,
  PRODUCT_COMPARISON_MAX_SOURCES,
  PRODUCT_COMPARISON_MAX_SPECS,
  PRODUCT_COMPARISON_MERCHANT_MAX_LENGTH,
  PRODUCT_COMPARISON_MIN_PRODUCTS,
  PRODUCT_COMPARISON_NAME_MAX_LENGTH,
  PRODUCT_COMPARISON_SPEC_LABEL_MAX_LENGTH,
  PRODUCT_COMPARISON_SPEC_VALUE_MAX_LENGTH,
  PRODUCT_COMPARISON_TITLE_MAX_LENGTH,
  isKnownInteractiveCardKind,
  type InteractiveCard,
  STOCK_QUOTE_CHART_RANGES,
  STOCK_QUOTE_MAX_CHART_POINTS,
  STOCK_QUOTE_MAX_STATS,
  STOCK_QUOTE_SYMBOL_PATTERN,
  QUIZ_EXPLANATION_MAX_LENGTH,
  QUIZ_HINT_MAX_LENGTH,
  QUIZ_MAX_OPTIONS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_OPTIONS,
  QUIZ_OPTION_MAX_LENGTH,
  QUIZ_PROMPT_MAX_LENGTH,
  QUIZ_TITLE_MAX_LENGTH,
  TRANSLATION_CARD_LIMITS,
  WEB_IMAGES_MAX_IMAGES,
  WEB_IMAGES_QUERY_MAX_LENGTH,
  WEB_IMAGES_TITLE_MAX_LENGTH,
  WEB_IMAGE_MAX_DIMENSION_PX,
  WEB_IMAGE_TITLE_MAX_LENGTH,
} from '@agiworkforce/types';

export { isAllowedMapSearchProviderUrl, isAllowedPlaceDirectionsUrl };

const HttpsUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => value.startsWith('https://'), { message: 'https only' });

const IsoDate = z.string().datetime({ offset: true });

const FallbackSchema = z
  .object({
    headline: z.string().min(1).max(200),
    text: z.string().min(1).max(8_000),
    markdown: z.string().max(16_000).optional(),
  })
  .strict();

const InteractionSchema = z
  .object({
    runId: z.string().uuid(),
    awaitingResponse: z.boolean(),
    expiresAt: IsoDate,
    executionMode: z.literal('cloud_managed'),
  })
  .strict();

export const InteractiveCardEnvelopeSchema = z.object({
  schemaVersion: z.number().int().positive().max(9_999),
  cardId: z.string().min(1).max(128),
  kind: z.string().min(1).max(64),
  createdAt: IsoDate,
  fallback: FallbackSchema,
  interaction: InteractionSchema.optional(),
  producedBy: z
    .object({ toolCallId: z.string().min(1).max(128), toolName: z.string().min(1).max(200) })
    .strict(),
  body: z.unknown(),
});

const ClarifyOptionSchema = z
  .object({
    id: z.string().min(1).max(64),
    label: z.string().min(1).max(80),
    description: z.string().max(200),
  })
  .strict();

const ClarifyQuestionSchema = z
  .object({
    id: z.string().min(1).max(64),
    header: z.string().min(1).max(CLARIFY_HEADER_MAX_LENGTH),
    question: z.string().min(1).max(300),
    options: z.array(ClarifyOptionSchema).min(CLARIFY_MIN_OPTIONS).max(CLARIFY_MAX_OPTIONS),
    multiSelect: z.boolean(),
    isOther: z.boolean(),
    isSecret: z.boolean(),
  })
  .strict();

export const ClarifyCardBodySchema = z
  .object({
    prompt: z.string().max(600).optional(),
    questions: z.array(ClarifyQuestionSchema).min(1).max(CLARIFY_MAX_QUESTIONS),
    state: z.discriminatedUnion('status', [
      z.object({ status: z.literal('pending') }).strict(),
      z
        .object({
          status: z.literal('answered'),
          answeredAt: IsoDate,
          answers: z
            .array(
              z.discriminatedUnion('kind', [
                z
                  .object({
                    questionId: z.string().min(1).max(64),
                    kind: z.literal('options'),
                    optionIds: z.array(z.string().min(1).max(64)).max(CLARIFY_MAX_OPTIONS),
                    labels: z.array(z.string().max(80)).max(CLARIFY_MAX_OPTIONS),
                  })
                  .strict(),
                z
                  .object({
                    questionId: z.string().min(1).max(64),
                    kind: z.literal('other'),
                    text: z.string().max(CLARIFY_OTHER_MAX_LENGTH),
                  })
                  .strict(),
                z
                  .object({ questionId: z.string().min(1).max(64), kind: z.literal('skipped') })
                  .strict(),
              ]),
            )
            .max(CLARIFY_MAX_QUESTIONS),
        })
        .strict(),
      z
        .object({
          status: z.literal('dismissed'),
          dismissedAt: IsoDate,
          freeText: z.string().max(2_000).optional(),
        })
        .strict(),
      z
        .object({
          status: z.literal('expired'),
          reason: z.enum(['checkpoint_gone', 'turn_failed', 'superseded']),
        })
        .strict(),
    ]),
  })
  .strict()
  /**
   * Every answer must name a question that exists, and every selected option
   * must exist on that question. Without this a resumed turn could re-render an
   * option the user never saw.
   */
  .superRefine((body, ctx) => {
    if (body.state.status !== 'answered') return;
    const byId = new Map(body.questions.map((question) => [question.id, question]));
    for (const answer of body.state.answers) {
      const question = byId.get(answer.questionId);
      if (!question) {
        ctx.addIssue({
          code: 'custom',
          path: ['state', 'answers'],
          message: `answer for unknown question ${answer.questionId}`,
        });
        continue;
      }
      if (answer.kind === 'other' && !question.isOther) {
        ctx.addIssue({
          code: 'custom',
          path: ['state', 'answers'],
          message: `free text on non-other question ${question.id}`,
        });
      }
      if (answer.kind === 'options') {
        if (!question.multiSelect && answer.optionIds.length > 1) {
          ctx.addIssue({
            code: 'custom',
            path: ['state', 'answers'],
            message: `multiple answers to single-select ${question.id}`,
          });
        }
        const known = new Set(question.options.map((option) => option.id));
        for (const selected of answer.optionIds) {
          if (!known.has(selected)) {
            ctx.addIssue({
              code: 'custom',
              path: ['state', 'answers'],
              message: `unknown option ${selected} on ${question.id}`,
            });
          }
        }
      }
    }
  });

export const PlaceIdentitySchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('resolved'),
      provider: z.string().min(1).max(64),
      providerPlaceId: z.string().min(1).max(512),
      query: z.string().min(1).max(300).optional(),
      displayName: z.string().min(1).max(200).optional(),
      formattedAddress: z.string().min(1).max(500).optional(),
      lat: z.number().gte(-90).lte(90).optional(),
      lng: z.number().gte(-180).lte(180).optional(),
      resolvedAt: IsoDate,
      attribution: z
        .object({
          providerLabel: z.string().min(1).max(80),
          providerUrl: HttpsUrlSchema.optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      status: z.literal('unresolved'),
      query: z.string().min(1).max(300),
      reason: z.enum([
        'no_match',
        'ambiguous',
        'outside_region',
        'provider_error',
        'rate_limited',
        'not_permitted_in_this_chat',
        'not_looked_up',
      ]),
      approximate: z
        .object({ lat: z.number().gte(-90).lte(90), lng: z.number().gte(-180).lte(180) })
        .strict()
        .optional(),
    })
    .strict(),
]);

const MediaRefSchema = z
  .object({
    fileId: z.string().min(1).max(128),
    width: z.number().int().positive().max(4_096),
    height: z.number().int().positive().max(4_096),
    alt: z.string().max(300),
  })
  .strict();

const SourceSchema = z.object({ url: HttpsUrlSchema, title: z.string().min(1).max(120) }).strict();

const IMAGE_CARD_URL_PATTERN =
  /^\/api\/files\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const ImageCardImageSchema = z
  .object({ assetId: z.string().uuid(), url: z.string().regex(IMAGE_CARD_URL_PATTERN) })
  .strict()
  .refine(
    (image) =>
      IMAGE_CARD_URL_PATTERN.exec(image.url)?.[1]?.toLowerCase() === image.assetId.toLowerCase(),
    { message: 'url does not name the asset' },
  );

export const ImageCardBodySchema = z
  .object({
    operation: z.enum(['generate', 'edit']),
    prompt: z.string().min(1).max(IMAGE_TOOL_PROMPT_MAX_LENGTH),
    images: z.array(ImageCardImageSchema).min(1).max(IMAGE_CARD_MAX_IMAGES),
    aspectRatio: ManagedMediaImageAspectRatioSchema.optional(),
    model: z.string().min(1).max(200).optional(),
  })
  .strict();

export function isAllowedItineraryRouteUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.origin === 'https://www.google.com' &&
      url.pathname === '/maps/dir/' &&
      url.searchParams.get('api') === '1' &&
      Boolean(url.searchParams.get('origin')) &&
      Boolean(url.searchParams.get('destination'))
    );
  } catch {
    return false;
  }
}

export const ItineraryCardBodySchema = z
  .object({
    title: z.string().min(1).max(200),
    summary: z.string().max(2_000),
    summarySources: z.array(SourceSchema).max(16),
    region: z
      .object({ label: z.string().min(1).max(200), timeZone: z.string().min(1).max(64) })
      .strict(),
    places: z.array(PlaceIdentitySchema).min(1).max(ITINERARY_MAX_STOPS),
    stops: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            pin: z.number().int().positive().max(ITINERARY_MAX_STOPS),
            placeIndex: z.number().int().gte(0).lt(ITINERARY_MAX_STOPS),
            dayLabel: z.string().min(1).max(ITINERARY_DAY_LABEL_MAX_LENGTH).optional(),
            startTimeLabel: z.string().max(24),
            note: z.string().max(ITINERARY_NOTE_MAX_LENGTH),
            thumbnail: MediaRefSchema.optional(),
            sources: z.array(SourceSchema).max(8),
          })
          .strict(),
      )
      .min(1)
      .max(ITINERARY_MAX_STOPS),
    route: z.discriminatedUnion('status', [
      z
        .object({
          status: z.literal('available'),
          travelMode: z.enum(['driving', 'walking', 'bicycling', 'transit']),
          legs: z
            .array(
              z
                .object({
                  label: z.string().min(1).max(120),
                  url: HttpsUrlSchema.max(4_096),
                  stopIds: z.array(z.string().min(1).max(64)).min(2),
                })
                .strict(),
            )
            .min(1)
            .max(8),
        })
        .strict(),
      z
        .object({
          status: z.literal('unavailable'),
          reason: z.enum([
            'unresolved_stops',
            'too_few_stops',
            'provider_unavailable',
            'not_permitted_in_this_chat',
          ]),
          unresolvedStopCount: z.number().int().gte(0).max(ITINERARY_MAX_STOPS),
        })
        .strict(),
    ]),
    overview: MediaRefSchema.optional(),
  })
  .strict()
  /**
   * THE INVARIANTS THAT WOULD HAVE PREVENTED THE WRONG-CITY LINK. Enforced at
   * the untrusted boundary, on every surface, independently of any UI code. The
   * type makes the wrong RENDER impossible; this makes the wrong PAYLOAD
   * impossible, so a producer bug fails validation instead of shipping.
   */
  .superRefine((body, ctx) => {
    for (const stop of body.stops) {
      if (stop.placeIndex >= body.places.length) {
        ctx.addIssue({ code: 'custom', path: ['stops'], message: 'placeIndex out of range' });
      }
    }
    const unresolved = body.places.filter((place) => place.status === 'unresolved').length;
    if (body.route.status === 'available' && unresolved > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['route'],
        message: `route marked available with ${unresolved} unresolved place(s)`,
      });
    }
    if (
      body.route.status === 'unavailable' &&
      body.route.reason === 'unresolved_stops' &&
      body.route.unresolvedStopCount !== unresolved
    ) {
      ctx.addIssue({ code: 'custom', path: ['route'], message: 'unresolved count mismatch' });
    }
    // A position the model gave is kept only for a place nobody looked up: a looked-up place that
    // failed has no position, and a provider's position is never stored.
    for (const [index, place] of body.places.entries()) {
      if (place.status === 'unresolved' && place.approximate && place.reason !== 'not_looked_up') {
        ctx.addIssue({
          code: 'custom',
          path: ['places', index, 'approximate'],
          message: 'an approximate position belongs only to a place that was not looked up',
        });
      }
    }
    // A plan drawn without a places provider looked nothing up, so it cannot also carry a checked
    // place or a route built from one.
    const notLookedUp = body.places.filter(
      (place) => place.status === 'unresolved' && place.reason === 'not_looked_up',
    ).length;
    if (
      notLookedUp > 0 &&
      (notLookedUp !== body.places.length ||
        body.route.status !== 'unavailable' ||
        body.route.reason !== 'provider_unavailable')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['places'],
        message: 'a plan with places not looked up mixes them with checked places or a route',
      });
    }
    if (body.route.status === 'available') {
      const stopIds = new Set(body.stops.map((stop) => stop.id));
      for (const [index, leg] of body.route.legs.entries()) {
        if (!isAllowedItineraryRouteUrl(leg.url)) {
          ctx.addIssue({
            code: 'custom',
            path: ['route', 'legs', index, 'url'],
            message: 'route URL is not a directions link',
          });
        }
        if (leg.stopIds.some((stopId) => !stopIds.has(stopId))) {
          ctx.addIssue({
            code: 'custom',
            path: ['route', 'legs', index, 'stopIds'],
            message: 'route leg names an unknown stop',
          });
        }
      }
    }
  });

const MapSearchActionSchema = z
  .object({
    provider: z.enum(['google_maps', 'openstreetmap']),
    label: z.string().min(1).max(80),
    url: HttpsUrlSchema,
  })
  .strict();

const LatitudeSchema = z.number().finite().min(-85.05112878).max(85.05112878);
const LongitudeSchema = z.number().finite().min(-180).max(180);

const MapSearchPlaceSchema = z
  .object({
    label: z.string().min(1).max(160),
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    kind: z.string().min(1).max(40).optional(),
    confident: z.boolean().optional(),
  })
  .strict();

const MapSearchViewSchema = z
  .object({
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    zoom: z.number().int().min(MAP_SEARCH_MIN_ZOOM).max(MAP_SEARCH_MAX_ZOOM),
    attribution: z.string().min(1).max(160),
  })
  .strict();

export const MapSearchCardBodySchema = z
  .object({
    title: z.string().min(1).max(200),
    query: z.string().min(1).max(MAP_SEARCH_QUERY_MAX_LENGTH),
    actions: z.array(MapSearchActionSchema).min(1).max(2),
    view: MapSearchViewSchema.optional(),
    places: z.array(MapSearchPlaceSchema).max(MAP_SEARCH_MAX_PLACES).optional(),
    unresolvedStops: z
      .array(z.string().min(1).max(MAP_SEARCH_UNRESOLVED_STOP_MAX_LENGTH))
      .min(1)
      .max(MAP_SEARCH_MAX_PLACES)
      .optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    if (!body.view && body.places && body.places.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['places'], message: 'places require a view' });
    }
    if (body.unresolvedStops && !body.places?.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['unresolvedStops'],
        message: 'unresolved stops require located places',
      });
    }
    if (new Set(body.actions.map((action) => action.provider)).size !== body.actions.length) {
      ctx.addIssue({ code: 'custom', path: ['actions'], message: 'duplicate map provider' });
    }
    for (const [index, action] of body.actions.entries()) {
      if (!isAllowedMapSearchProviderUrl(action.url, action.provider)) {
        ctx.addIssue({
          code: 'custom',
          path: ['actions', index, 'url'],
          message: 'map provider URL mismatch',
        });
      }
    }
  });

const PlacesCardPhotoSchema = z
  .object({
    reference: z.string().min(1).max(PLACES_CARD_PHOTO_REFERENCE_MAX_LENGTH),
    attribution: z.string().min(1).max(PLACES_CARD_ATTRIBUTION_MAX_LENGTH).optional(),
    authorUrl: HttpsUrlSchema.refine(isGoogleMapsLinkUrl).optional(),
    sourceUrl: HttpsUrlSchema.refine(isGoogleMapsLinkUrl).optional(),
  })
  .strict();

const PlacesCardPlaceSchema = z
  .object({
    placeId: z.string().min(1).max(PLACES_CARD_PLACE_ID_MAX_LENGTH),
    name: z.string().min(1).max(PLACES_CARD_NAME_MAX_LENGTH).optional(),
    latitude: LatitudeSchema.optional(),
    longitude: LongitudeSchema.optional(),
    address: z.string().min(1).max(PLACES_CARD_ADDRESS_MAX_LENGTH).optional(),
    rating: z.number().finite().min(PLACES_CARD_MIN_RATING).max(PLACES_CARD_MAX_RATING).optional(),
    reviewCount: z.number().int().nonnegative().optional(),
    category: z.string().min(1).max(PLACES_CARD_CATEGORY_MAX_LENGTH).optional(),
    priceLevel: z.enum(PLACE_PRICE_LEVELS).optional(),
    openNow: z.boolean().optional(),
    directionsUrl: HttpsUrlSchema.optional(),
    websiteUrl: HttpsUrlSchema.optional(),
    photos: z.array(PlacesCardPhotoSchema).max(PLACES_CARD_MAX_PHOTOS_PER_PLACE).optional(),
  })
  .strict();

export const PlacesCardBodySchema = z
  .object({
    query: z.string().min(1).max(PLACES_SEARCH_QUERY_MAX_LENGTH),
    near: z.string().min(1).max(PLACES_SEARCH_NEAR_MAX_LENGTH).optional(),
    openNowRequested: z.boolean(),
    localTime: z.string().min(1).max(PLACES_CARD_LOCAL_TIME_MAX_LENGTH).optional(),
    attribution: z.string().min(1).max(PLACES_CARD_ATTRIBUTION_MAX_LENGTH),
    termsUrl: HttpsUrlSchema.optional(),
    places: z.array(PlacesCardPlaceSchema).max(PLACES_CARD_MAX_PLACES),
  })
  .strict();

export const McpAppCardBodySchema = z
  .object({
    payloadId: z.string().uuid(),
    connectorId: z.string().min(1).max(200),
    toolName: z.string().min(1).max(128),
    resourceUri: z
      .string()
      .min(1)
      .max(4_096)
      .refine((value) => value.startsWith('ui://')),
  })
  .strict();

const ProductComparisonProductSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().min(1).max(PRODUCT_COMPARISON_NAME_MAX_LENGTH),
    bestFor: z.string().min(1).max(PRODUCT_COMPARISON_BEST_FOR_MAX_LENGTH).optional(),
    price: z
      .object({
        amount: z.number().finite().nonnegative(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        sourceUrl: HttpsUrlSchema,
      })
      .strict()
      .optional(),
    merchant: z.string().min(1).max(PRODUCT_COMPARISON_MERCHANT_MAX_LENGTH).optional(),
    buyUrl: HttpsUrlSchema.optional(),
    specs: z
      .array(z.string().max(PRODUCT_COMPARISON_SPEC_VALUE_MAX_LENGTH))
      .max(PRODUCT_COMPARISON_MAX_SPECS),
    sources: z.array(SourceSchema).min(1).max(PRODUCT_COMPARISON_MAX_SOURCES),
  })
  .strict();

export const ProductComparisonCardBodySchema = z
  .object({
    title: z.string().min(1).max(PRODUCT_COMPARISON_TITLE_MAX_LENGTH),
    specLabels: z
      .array(z.string().min(1).max(PRODUCT_COMPARISON_SPEC_LABEL_MAX_LENGTH))
      .max(PRODUCT_COMPARISON_MAX_SPECS),
    products: z
      .array(ProductComparisonProductSchema)
      .min(PRODUCT_COMPARISON_MIN_PRODUCTS)
      .max(PRODUCT_COMPARISON_MAX_PRODUCTS),
    checkedAt: IsoDate,
  })
  .strict()
  .superRefine((body, ctx) => {
    const ids = new Set<string>();
    for (const [index, product] of body.products.entries()) {
      if (ids.has(product.id)) {
        ctx.addIssue({ code: 'custom', path: ['products', index, 'id'], message: 'duplicate id' });
      }
      ids.add(product.id);
      if (product.specs.length !== body.specLabels.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['products', index, 'specs'],
          message: 'specs do not line up with the spec labels',
        });
      }
      const price = product.price;
      if (price && !product.sources.some((source) => source.url === price.sourceUrl)) {
        ctx.addIssue({
          code: 'custom',
          path: ['products', index, 'price', 'sourceUrl'],
          message: 'price source is not one of the product sources',
        });
      }
    }
  });

const FiniteNumber = z.number().finite();
const StockPointSchema = z.tuple([z.number().int().nonnegative(), FiniteNumber]);

export const StockQuoteCardBodySchema = z
  .object({
    symbol: z.string().regex(STOCK_QUOTE_SYMBOL_PATTERN),
    name: z.string().min(1).max(120),
    exchange: z.string().min(1).max(40).optional(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    logoUrl: HttpsUrlSchema.optional(),
    price: FiniteNumber,
    change: FiniteNumber,
    changePercent: FiniteNumber,
    asOf: IsoDate,
    session: z.enum(['regular', 'pre', 'post', 'closed']),
    extended: z
      .object({
        session: z.enum(['pre', 'post']),
        price: FiniteNumber,
        change: FiniteNumber,
        changePercent: FiniteNumber,
        asOf: IsoDate,
      })
      .strict()
      .optional(),
    previousClose: FiniteNumber.optional(),
    chart: z
      .object({
        range: z.enum(STOCK_QUOTE_CHART_RANGES),
        timeZone: z.string().min(1).max(64),
        points: z.array(StockPointSchema).min(2).max(STOCK_QUOTE_MAX_CHART_POINTS),
        regularStart: z.number().int().nonnegative().optional(),
        regularEnd: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    stats: z
      .array(
        z.object({ label: z.string().min(1).max(40), value: z.string().min(1).max(60) }).strict(),
      )
      .max(STOCK_QUOTE_MAX_STATS),
    source: z.object({ name: z.string().min(1).max(80), url: HttpsUrlSchema }).strict(),
    sample: z.literal(true).optional(),
  })
  .strict();

const QuizIdSchema = z.string().regex(/^[a-z0-9_-]{1,32}$/i);

export const QuizCardBodySchema = z
  .object({
    title: z.string().min(1).max(QUIZ_TITLE_MAX_LENGTH),
    description: z.string().min(1).max(QUIZ_PROMPT_MAX_LENGTH).optional(),
    initialMode: z.enum(['quiz', 'flashcards']),
    questions: z
      .array(
        z
          .object({
            id: QuizIdSchema,
            prompt: z.string().min(1).max(QUIZ_PROMPT_MAX_LENGTH),
            options: z
              .array(
                z
                  .object({ id: QuizIdSchema, text: z.string().min(1).max(QUIZ_OPTION_MAX_LENGTH) })
                  .strict(),
              )
              .min(QUIZ_MIN_OPTIONS)
              .max(QUIZ_MAX_OPTIONS),
            correctOptionId: QuizIdSchema,
            explanation: z.string().min(1).max(QUIZ_EXPLANATION_MAX_LENGTH),
            hint: z.string().min(1).max(QUIZ_HINT_MAX_LENGTH).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(QUIZ_MAX_QUESTIONS),
  })
  .strict()
  .superRefine((body, ctx) => {
    const questionIds = new Set<string>();
    body.questions.forEach((question, index) => {
      if (questionIds.has(question.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', index, 'id'],
          message: 'duplicate question id',
        });
      }
      questionIds.add(question.id);
      const optionIds = question.options.map((option) => option.id);
      if (new Set(optionIds).size !== optionIds.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', index, 'options'],
          message: 'duplicate option id',
        });
      }
      if (!optionIds.includes(question.correctOptionId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', index, 'correctOptionId'],
          message: 'the correct option is not one of the options',
        });
      }
    });
  });

const TranslationText = (max: number) => z.string().trim().min(1).max(max);

export const TranslationCardBodySchema = z
  .object({
    sourceLanguage: TranslationText(TRANSLATION_CARD_LIMITS.languageLength),
    translations: z
      .array(
        z
          .object({
            language: TranslationText(TRANSLATION_CARD_LIMITS.languageLength),
            text: TranslationText(TRANSLATION_CARD_LIMITS.textLength),
            pronunciation: TranslationText(TRANSLATION_CARD_LIMITS.textLength).optional(),
            register: TranslationText(TRANSLATION_CARD_LIMITS.registerLength).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(TRANSLATION_CARD_LIMITS.maxTranslations),
  })
  .strict();

const WebImageDimension = z.number().int().positive().max(WEB_IMAGE_MAX_DIMENSION_PX);

export const WebImagesCardBodySchema = z
  .object({
    query: z.string().trim().min(1).max(WEB_IMAGES_QUERY_MAX_LENGTH),
    title: z.string().trim().min(1).max(WEB_IMAGES_TITLE_MAX_LENGTH).optional(),
    images: z
      .array(
        z
          .object({
            imageUrl: HttpsUrlSchema,
            sourceUrl: HttpsUrlSchema,
            title: z.string().trim().min(1).max(WEB_IMAGE_TITLE_MAX_LENGTH),
            width: WebImageDimension.optional(),
            height: WebImageDimension.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(WEB_IMAGES_MAX_IMAGES),
  })
  .strict();

export function parseInteractiveCardDelta(payload: unknown): InteractiveCard | null {
  const envelope = InteractiveCardEnvelopeSchema.safeParse(
    (payload as { card?: unknown } | null | undefined)?.card,
  );
  if (!envelope.success) return null;
  if (JSON.stringify(envelope.data).length > INTERACTIVE_CARD_MAX_SERIALIZED_LENGTH) return null;

  const { kind, body: rawBody, ...common } = envelope.data;

  if (envelope.data.schemaVersion > INTERACTIVE_CARD_SCHEMA_VERSION) {
    return { ...common, recognized: false, kind };
  }
  if (!isKnownInteractiveCardKind(kind)) return { ...common, recognized: false, kind };

  const parsed =
    kind === 'answer-ui.v1'
      ? AnswerUiCardBodySchema.safeParse(rawBody)
      : kind === 'clarify.v1'
        ? ClarifyCardBodySchema.safeParse(rawBody)
        : kind === 'image.v1'
          ? ImageCardBodySchema.safeParse(rawBody)
          : kind === 'itinerary.v1'
            ? ItineraryCardBodySchema.safeParse(rawBody)
            : kind === 'map-search.v1'
              ? MapSearchCardBodySchema.safeParse(rawBody)
              : kind === 'places.v1'
                ? PlacesCardBodySchema.safeParse(rawBody)
                : kind === 'product-comparison.v1'
                  ? ProductComparisonCardBodySchema.safeParse(rawBody)
                  : kind === 'stock-quote.v1'
                    ? StockQuoteCardBodySchema.safeParse(rawBody)
                    : kind === 'quiz.v1'
                      ? QuizCardBodySchema.safeParse(rawBody)
                      : kind === 'translation.v1'
                        ? TranslationCardBodySchema.safeParse(rawBody)
                        : kind === 'web-images.v1'
                          ? WebImagesCardBodySchema.safeParse(rawBody)
                          : McpAppCardBodySchema.safeParse(rawBody);
  if (!parsed.success) return { ...common, recognized: false, kind };

  return { ...common, recognized: true, kind, body: parsed.data } as InteractiveCard;
}

/**
 * The cards a stored message holds, in the form a chat may keep: Places content other than the
 * place ID is dropped here, so a message written before that rule is shown, sent on and saved
 * again without it. The stored row is left as it is.
 */
export function readPersistedInteractiveCards(metadata: unknown): InteractiveCard[] {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return [];
  const raw = (metadata as Record<string, unknown>)[INTERACTIVE_CARDS_METADATA_KEY];
  if (!Array.isArray(raw)) return [];
  const cards: InteractiveCard[] = [];
  for (const entry of raw) {
    const card = parseInteractiveCardDelta({ card: entry });
    if (card) cards.push(cardForStorage(card));
  }
  return capInteractiveCards(cards, INTERACTIVE_CARDS_MAX_PER_MESSAGE);
}
