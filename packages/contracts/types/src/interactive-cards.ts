import type { AnswerUiCardBody, AnswerUiValue } from './answer-ui';
import type { PlacePriceLevel } from './places-search';
import type { ChatExecutionMode } from './suite-contracts';
import type { TranslationCardBody } from './translation-card';

export const INTERACTIVE_CARD_SCHEMA_VERSION = 1;

export const INTERACTIVE_CARD_DELTA_KEY = 'x_interactive_card' as const;

export const INTERACTIVE_CARD_REQUEST_KEY = 'x_interactive_cards' as const;

export const INTERACTIVE_CARDS_METADATA_KEY = 'interactiveCards' as const;

export const INTERACTIVE_CARD_MAX_SERIALIZED_LENGTH = 12_000;
export const INTERACTIVE_CARDS_MAX_PER_MESSAGE = 4;

export const KNOWN_INTERACTIVE_CARD_KINDS = [
  'answer-ui.v1',
  'clarify.v1',
  'image.v1',
  'itinerary.v1',
  'map-search.v1',
  'mcp-app.v1',
  'places.v1',
  'product-comparison.v1',
  'quiz.v1',
  'stock-quote.v1',
  'translation.v1',
  'web-images.v1',
] as const;
export type KnownInteractiveCardKind = (typeof KNOWN_INTERACTIVE_CARD_KINDS)[number];

export type InteractiveCardKindWire = string;

export function isKnownInteractiveCardKind(kind: string): kind is KnownInteractiveCardKind {
  return (KNOWN_INTERACTIVE_CARD_KINDS as readonly string[]).includes(kind);
}

/**
 * Kinds the model produces before it writes a word, so the transcript reads in
 * the order the turn happened. Everything else renders after the prose that
 * motivated it. The answer's own cards lead whatever the model wrote before calling the tool, as in the leaders' apps, so a sentence
 * that points at the card ("the quiz is ready above") is true wherever the tool ran.
 */
export const LEADING_INTERACTIVE_CARD_KINDS: readonly KnownInteractiveCardKind[] = [
  'answer-ui.v1',
  'image.v1',
  'itinerary.v1',
  'places.v1',
  'product-comparison.v1',
  'quiz.v1',
  'stock-quote.v1',
  'web-images.v1',
];

/**
 * Kinds that are the answer itself (a plan, a set of places, a comparison). When one shares a
 * placement with utility cards such as weather or currency, it goes first, so a trip plan opens
 * with the plan and not with the converter.
 */
export const PRIMARY_INTERACTIVE_CARD_KINDS: readonly KnownInteractiveCardKind[] = [
  'itinerary.v1',
  'places.v1',
  'product-comparison.v1',
];

/**
 * Kinds the user works in or reads as the answer: they render above the prose whatever the model
 * wrote before calling the tool. Kinds that illustrate a sentence (an image, a stock quote, a
 * map search) stay where the model announced them.
 */
const ABOVE_PROSE_INTERACTIVE_CARD_KINDS: readonly KnownInteractiveCardKind[] = [
  ...PRIMARY_INTERACTIVE_CARD_KINDS,
  'answer-ui.v1',
  'quiz.v1',
  'web-images.v1',
];

export function isPrimaryInteractiveCardKind(kind: string): boolean {
  return (PRIMARY_INTERACTIVE_CARD_KINDS as readonly string[]).includes(kind);
}

/** Kinds that illustrate an answer rather than carry it; a full message gives them up first. */
export const DECORATIVE_INTERACTIVE_CARD_KINDS: readonly KnownInteractiveCardKind[] = [
  'web-images.v1',
];

/** 0 for the answer's own card, 1 for a utility card such as weather or currency, 2 for photos. */
function interactiveCardPriority(kind: string): number {
  if (isPrimaryInteractiveCardKind(kind)) return 0;
  return (DECORATIVE_INTERACTIVE_CARD_KINDS as readonly string[]).includes(kind) ? 2 : 1;
}

/**
 * Adds a card to a message's cards, at most `max`. A card already there is replaced in place. A
 * full message makes room for a card by dropping the newest card of the lowest priority below it,
 * because tools run in any order: the plan the user asked for, or the weather they asked about,
 * often arrives after photo strips. A card with nothing below it is refused. Returns `cards`
 * itself when nothing changed.
 */
export function admitInteractiveCard<T extends { readonly cardId: string; readonly kind: string }>(
  cards: readonly T[],
  card: T,
  max: number = INTERACTIVE_CARDS_MAX_PER_MESSAGE,
): readonly T[] {
  const existing = cards.findIndex((entry) => entry.cardId === card.cardId);
  if (existing >= 0) return cards.map((entry, index) => (index === existing ? card : entry));
  if (cards.length < max) return [...cards, card];
  let dropped = -1;
  let droppedPriority = interactiveCardPriority(card.kind);
  for (let index = cards.length - 1; index >= 0; index -= 1) {
    const entry = cards[index];
    if (!entry) continue;
    const priority = interactiveCardPriority(entry.kind);
    if (priority > droppedPriority) {
      dropped = index;
      droppedPriority = priority;
    }
  }
  if (dropped < 0) return cards;
  return [...cards.slice(0, dropped), ...cards.slice(dropped + 1), card];
}

/** The cards a message keeps, admitted one by one in arrival order by {@link admitInteractiveCard}. */
export function capInteractiveCards<T extends { readonly cardId: string; readonly kind: string }>(
  cards: readonly T[],
  max: number = INTERACTIVE_CARDS_MAX_PER_MESSAGE,
): T[] {
  return [...cards.reduce<readonly T[]>((kept, card) => admitInteractiveCard(kept, card, max), [])];
}

/**
 * The order cards are shown and stored in: the answer's own card, then utility cards, then
 * photos, each in arrival order. Live and reopened replies use it, so they look the same, and a
 * stored reply trimmed from the end loses photos first.
 */
export function orderInteractiveCards<T extends { readonly kind: string }>(
  cards: readonly T[],
): T[] {
  return cards
    .map((card, index) => ({ card, index, priority: interactiveCardPriority(card.kind) }))
    .sort((left, right) => left.priority - right.priority || left.index - right.index)
    .map(({ card }) => card);
}

export function interactiveCardRendersBeforeProse(kind: string): boolean {
  return (LEADING_INTERACTIVE_CARD_KINDS as readonly string[]).includes(kind);
}

export function cardLeadsProse(
  card: { readonly cardId: string; readonly kind: string },
  textOffsets: Readonly<Record<string, number>> | undefined,
): boolean {
  if ((ABOVE_PROSE_INTERACTIVE_CARD_KINDS as readonly string[]).includes(card.kind)) return true;
  const offset = textOffsets?.[card.cardId];
  return offset === undefined ? interactiveCardRendersBeforeProse(card.kind) : offset === 0;
}

export interface InteractiveCardFallback {
  headline: string;
  text: string;
  markdown?: string;
}

export interface InteractiveCardInteraction {
  runId: string;
  awaitingResponse: boolean;
  expiresAt: string;
  executionMode: Extract<ChatExecutionMode, 'cloud_managed'>;
}

export interface InteractiveCardCommon {
  schemaVersion: number;
  cardId: string;
  createdAt: string;
  fallback: InteractiveCardFallback;
  interaction?: InteractiveCardInteraction;
  producedBy: { toolCallId: string; toolName: string };
}

export const CLARIFY_MAX_QUESTIONS = 4;
export const CLARIFY_MIN_OPTIONS = 2;
export const CLARIFY_MAX_OPTIONS = 4;
export const CLARIFY_HEADER_MAX_LENGTH = 32;
export const CLARIFY_OTHER_MAX_LENGTH = 500;

export interface ClarifyOption {
  id: string;
  label: string;
  description: string;
}

export interface ClarifyQuestion {
  id: string;
  header: string;
  question: string;
  options: ClarifyOption[];
  multiSelect: boolean;
  isOther: boolean;
  isSecret: boolean;
}

export type ClarifyAnswer =
  | { questionId: string; kind: 'options'; optionIds: string[]; labels: string[] }
  | { questionId: string; kind: 'other'; text: string }
  /** Silence must be REPRESENTABLE and distinguishable from "not yet asked". */
  | { questionId: string; kind: 'skipped' };

export type ClarifyState =
  | { status: 'pending' }
  | { status: 'answered'; answers: ClarifyAnswer[]; answeredAt: string }
  /** Whole-card escape hatch: the user dismissed the questions and typed instead. */
  | { status: 'dismissed'; freeText?: string; dismissedAt: string }
  /** The suspended turn is gone. Renders read-only, honest line, NO buttons. */
  | { status: 'expired'; reason: 'checkpoint_gone' | 'turn_failed' | 'superseded' };

export interface ClarifyCardBody {
  prompt?: string;
  questions: ClarifyQuestion[];
  state: ClarifyState;
}

export type PlaceUnresolvedReason =
  | 'no_match'
  | 'ambiguous'
  | 'outside_region'
  | 'provider_error'
  | 'rate_limited'
  | 'not_permitted_in_this_chat'
  /** No places provider looked it up, so the card shows the name the plan gave and no address. */
  | 'not_looked_up';

export type PlaceIdentity =
  | {
      status: 'resolved';
      provider: string;
      providerPlaceId: string;
      /** What the plan called the place, in the plan's own words; the label once the provider's name is gone. */
      query?: string;
      /** Provider content: shown while the plan is on screen, never stored beyond the place ID. */
      displayName?: string;
      formattedAddress?: string;
      lat?: number;
      lng?: number;
      resolvedAt: string;
      attribution: { providerLabel: string; providerUrl?: string };
    }
  | {
      status: 'unresolved';
      query: string;
      reason: PlaceUnresolvedReason;
      /**
       * Where the model says the place is, given with the plan when no provider looked it up.
       * Never a checked position: a card that draws it says it is approximate.
       */
      approximate?: { lat: number; lng: number };
    };

/** What a stop's place is called: the provider's name while it is shown, else the plan's own words. */
export function placeIdentityLabel(place: PlaceIdentity | undefined, fallback = 'Place'): string {
  if (!place) return fallback;
  if (place.status === 'unresolved') return place.query;
  return place.displayName ?? place.query ?? fallback;
}

export function isResolvedPlace(
  place: PlaceIdentity,
): place is Extract<PlaceIdentity, { status: 'resolved' }> {
  return place.status === 'resolved';
}

export interface InteractiveCardMediaRef {
  fileId: string;
  width: number;
  height: number;
  alt: string;
}

export interface InteractiveCardSource {
  url: string;
  title: string;
}

export interface ItineraryStop {
  id: string;
  pin: number;
  placeIndex: number;
  /** The day this stop belongs to in a plan of several days, such as Day 2 or Saturday. */
  dayLabel?: string;
  startTimeLabel: string;
  note: string;
  thumbnail?: InteractiveCardMediaRef;
  sources: InteractiveCardSource[];
}

export type ItineraryTravelMode = 'driving' | 'walking' | 'bicycling' | 'transit';

export interface ItineraryRouteLeg {
  label: string;
  url: string;
  stopIds: string[];
}

export type ItineraryRoute =
  | { status: 'available'; travelMode: ItineraryTravelMode; legs: ItineraryRouteLeg[] }
  | {
      status: 'unavailable';
      reason:
        | 'unresolved_stops'
        | 'too_few_stops'
        | 'provider_unavailable'
        | 'not_permitted_in_this_chat';
      unresolvedStopCount: number;
    };

export interface ItineraryCardBody {
  title: string;
  summary: string;
  summarySources: InteractiveCardSource[];
  region: { label: string; timeZone: string };
  places: PlaceIdentity[];
  stops: ItineraryStop[];
  route: ItineraryRoute;
  overview?: InteractiveCardMediaRef;
}

export const ITINERARY_MAX_STOPS = 12;
export const ITINERARY_NOTE_MAX_LENGTH = 240;
export const ITINERARY_DAY_LABEL_MAX_LENGTH = 40;

export type ItineraryPlaceNotice = 'lookup_failed' | 'not_found';

/**
 * What a stop's line says in place of an address. A stop that no provider was asked about says
 * nothing, so a plan drawn without a places provider reads as a plan, not as a list of failures.
 */
export function itineraryPlaceNotice(
  place: PlaceIdentity | undefined,
): ItineraryPlaceNotice | null {
  if (!place || place.status === 'resolved' || place.reason === 'not_looked_up') return null;
  return place.reason === 'provider_error' || place.reason === 'rate_limited'
    ? 'lookup_failed'
    : 'not_found';
}

/** Why the card has no route, or null when it has one or none was expected. */
export function itineraryRouteNotice(
  route: ItineraryRoute,
): 'missing_places' | 'unavailable' | null {
  if (route.status === 'available') return null;
  if (route.reason === 'too_few_stops' || route.reason === 'provider_unavailable') return null;
  return route.reason === 'unresolved_stops' ? 'missing_places' : 'unavailable';
}

export interface ItineraryDay {
  label: string | null;
  stops: ItineraryStop[];
}

/** Consecutive stops that share a day label, in visiting order; one unlabelled group otherwise. */
export function itineraryDays(stops: readonly ItineraryStop[]): ItineraryDay[] {
  const days: ItineraryDay[] = [];
  for (const stop of stops) {
    const label = stop.dayLabel?.trim() || null;
    const current = days[days.length - 1];
    if (current && current.label === label) current.stops.push(stop);
    else days.push({ label, stops: [stop] });
  }
  return days;
}
export const ITINERARY_TOOL_NAME = 'plan_itinerary';
export const ITINERARY_STOPS_PER_ROUTE_LEG = 5;

export const GENERATE_IMAGE_TOOL_NAME = 'generate_image';
export const EDIT_IMAGE_TOOL_NAME = 'edit_image';

export function isImageChatToolName(name: string): boolean {
  return name === GENERATE_IMAGE_TOOL_NAME || name === EDIT_IMAGE_TOOL_NAME;
}

export const IMAGE_CARD_KIND = 'image.v1';
export const IMAGE_CARD_MAX_IMAGES = 4;
export const IMAGE_TOOL_PROMPT_MAX_LENGTH = 4000;

export type ImageCardOperation = 'generate' | 'edit';

export interface ImageCardImage {
  assetId: string;
  url: string;
}

export interface ImageCardBody {
  operation: ImageCardOperation;
  prompt: string;
  images: ImageCardImage[];
  aspectRatio?: string;
  model?: string;
}

export const WEB_IMAGES_CARD_KIND = 'web-images.v1';
export const WEB_IMAGES_TOOL_NAME = 'search_images';
export const WEB_IMAGES_MAX_IMAGES = 6;
export const WEB_IMAGES_QUERY_MAX_LENGTH = 300;
export const WEB_IMAGES_TITLE_MAX_LENGTH = 120;
export const WEB_IMAGE_TITLE_MAX_LENGTH = 300;
export const WEB_IMAGE_MAX_DIMENSION_PX = 100_000;

export interface WebImage {
  imageUrl: string;
  sourceUrl: string;
  title: string;
  width?: number;
  height?: number;
}

export interface WebImagesCardBody {
  query: string;
  title?: string;
  images: WebImage[];
}

export const MAP_SEARCH_QUERY_MAX_LENGTH = 300;

export interface MapSearchAction {
  provider: 'google_maps' | 'openstreetmap';
  label: string;
  url: string;
}

export const MAP_SEARCH_MIN_ZOOM = 2;
export const MAP_SEARCH_MAX_ZOOM = 17;
export const MAP_SEARCH_MAX_PLACES = 6;
export const MAP_SEARCH_UNRESOLVED_STOP_MAX_LENGTH = 160;

export interface MapSearchPlace {
  label: string;
  latitude: number;
  longitude: number;
  kind?: string;
  /**
   * False when the place could not be tied to the rest of the request's
   * geography - a same-name match on another continent, say. A low-confidence
   * place may still be shown, but it must be labelled as unconfirmed and must
   * not be offered as a routing destination.
   */
  confident?: boolean;
}

export interface MapSearchView {
  latitude: number;
  longitude: number;
  zoom: number;
  attribution: string;
}

export interface MapSearchCardBody {
  title: string;
  query: string;
  actions: MapSearchAction[];
  view?: MapSearchView;
  places?: MapSearchPlace[];
  unresolvedStops?: string[];
}

export interface McpAppCardBody {
  payloadId: string;
  connectorId: string;
  toolName: string;
  resourceUri: string;
}

export const PLACES_CARD_MAX_PLACES = 10;
export const PLACES_CARD_MAX_PHOTOS_PER_PLACE = 4;
export const PLACES_CARD_PHOTO_REFERENCE_MAX_LENGTH = 512;
export const PLACES_CARD_NAME_MAX_LENGTH = 160;
export const PLACES_CARD_ADDRESS_MAX_LENGTH = 300;
export const PLACES_CARD_CATEGORY_MAX_LENGTH = 80;
export const PLACES_CARD_ATTRIBUTION_MAX_LENGTH = 160;
export const PLACES_CARD_PLACE_ID_MAX_LENGTH = 256;
export const PLACES_CARD_LOCAL_TIME_MAX_LENGTH = 120;
export const PLACES_CARD_MIN_RATING = 0;
export const PLACES_CARD_MAX_RATING = 5;

export interface PlacesCardPhoto {
  reference: string;
  attribution?: string;
  authorUrl?: string;
  sourceUrl?: string;
}

/**
 * Google Maps Platform lets an app keep a place ID and nothing else of what Places returns, so a
 * card read back from storage holds `placeId` alone and the rest is shown only while the search
 * that found it is on screen. Cards stored before that carry `latitude` and `longitude`; nothing
 * draws them, because Places content may not appear on a map other than Google's.
 */
export interface PlacesCardPlace {
  placeId: string;
  name?: string;
  /** @deprecated Read from cards stored earlier and never written; no map may draw them. */
  latitude?: number;
  /** @deprecated See `latitude`. */
  longitude?: number;
  address?: string;
  rating?: number;
  reviewCount?: number;
  category?: string;
  priceLevel?: PlacePriceLevel;
  openNow?: boolean;
  directionsUrl?: string;
  websiteUrl?: string;
  photos?: PlacesCardPhoto[];
}

export interface PlacesCardBody {
  query: string;
  near?: string;
  openNowRequested: boolean;
  /** The instant the search ran, in the reader's own zone, so an open-now claim
   * carries the time it was true for instead of implying "now". */
  localTime?: string;
  attribution: string;
  termsUrl?: string;
  places: PlacesCardPlace[];
}

export const PRODUCT_COMPARISON_TOOL_NAME = 'compare_products';
export const PRODUCT_COMPARISON_MIN_PRODUCTS = 2;
export const PRODUCT_COMPARISON_MAX_PRODUCTS = 4;
export const PRODUCT_COMPARISON_MAX_SPECS = 8;
export const PRODUCT_COMPARISON_MAX_SOURCES = 4;
export const PRODUCT_COMPARISON_TITLE_MAX_LENGTH = 200;
export const PRODUCT_COMPARISON_NAME_MAX_LENGTH = 160;
export const PRODUCT_COMPARISON_BEST_FOR_MAX_LENGTH = 120;
export const PRODUCT_COMPARISON_MERCHANT_MAX_LENGTH = 80;
export const PRODUCT_COMPARISON_SPEC_LABEL_MAX_LENGTH = 60;
export const PRODUCT_COMPARISON_SPEC_VALUE_MAX_LENGTH = 160;

export interface ProductComparisonPrice {
  amount: number;
  currency: string;
  sourceUrl: string;
}

export interface ProductComparisonProduct {
  id: string;
  name: string;
  bestFor?: string;
  price?: ProductComparisonPrice;
  merchant?: string;
  buyUrl?: string;
  specs: string[];
  sources: InteractiveCardSource[];
}

export interface ProductComparisonCardBody {
  title: string;
  specLabels: string[];
  products: ProductComparisonProduct[];
  checkedAt: string;
}

export const QUIZ_MAX_QUESTIONS = 15;
export const QUIZ_MIN_OPTIONS = 2;
export const QUIZ_MAX_OPTIONS = 6;
export const QUIZ_TITLE_MAX_LENGTH = 120;
export const QUIZ_PROMPT_MAX_LENGTH = 500;
export const QUIZ_OPTION_MAX_LENGTH = 200;
export const QUIZ_EXPLANATION_MAX_LENGTH = 600;
export const QUIZ_HINT_MAX_LENGTH = 300;

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: QuizOption[];
  correctOptionId: string;
  explanation: string;
  hint?: string;
}

export interface QuizCardBody {
  title: string;
  description?: string;
  /** Which view opens first; the user can switch. */
  initialMode: 'quiz' | 'flashcards';
  questions: QuizQuestion[];
}

export const STOCK_QUOTE_CHART_RANGES = ['1D', '5D', '1M', '6M', 'YTD', '1Y', '5Y'] as const;
export type StockQuoteChartRange = (typeof STOCK_QUOTE_CHART_RANGES)[number];
export const STOCK_QUOTE_MAX_CHART_POINTS = 400;
export const STOCK_QUOTE_MAX_STATS = 12;
export const STOCK_QUOTE_SYMBOL_PATTERN = /^[A-Z0-9^][A-Z0-9.^=-]{0,14}$/;

/** A price at a moment: [unix seconds, price]. */
export type StockQuotePricePoint = [number, number];

export type StockQuoteSession = 'regular' | 'pre' | 'post' | 'closed';

export interface StockQuoteChart {
  range: StockQuoteChartRange;
  /** IANA zone of the listing exchange, for axis labels. */
  timeZone: string;
  points: StockQuotePricePoint[];
  /** Regular-session bounds in unix seconds; points outside are extended hours. */
  regularStart?: number;
  regularEnd?: number;
}

export interface StockQuoteExtendedPrice {
  session: 'pre' | 'post';
  price: number;
  change: number;
  changePercent: number;
  asOf: string;
}

export interface StockQuoteCardBody {
  symbol: string;
  name: string;
  exchange?: string;
  currency: string;
  logoUrl?: string;
  price: number;
  change: number;
  changePercent: number;
  /** When the main price was set: the close, or the last regular-session trade. */
  asOf: string;
  session: StockQuoteSession;
  extended?: StockQuoteExtendedPrice;
  previousClose?: number;
  chart?: StockQuoteChart;
  /** Preformatted label and value pairs, in display order. */
  stats: Array<{ label: string; value: string }>;
  source: { name: string; url: string };
  /** Set by the development sample provider; the card says so. */
  sample?: boolean;
}

export interface ItineraryToolInputStop {
  dayLabel?: string;
  startTimeLabel: string;
  note: string;
  placeQuery: string;
  localityHint: string;
}

type _IdentityKeysLeakedToModel = Extract<
  keyof ItineraryToolInputStop,
  | 'placeId'
  | 'providerPlaceId'
  | 'place_id'
  | 'lat'
  | 'lng'
  | 'coordinates'
  | 'address'
  | 'formattedAddress'
  | 'url'
  | 'routeUrl'
  | 'mapsUrl'
  | 'name'
  | 'displayName'
  | 'title'
>;
type _AssertNoIdentityInModelInput = [_IdentityKeysLeakedToModel] extends [never] ? true : never;
export const INTERACTIVE_CARD_IDENTITY_GUARD: _AssertNoIdentityInModelInput = true;

export type KnownInteractiveCard =
  | (InteractiveCardCommon & { recognized: true; kind: 'answer-ui.v1'; body: AnswerUiCardBody })
  | (InteractiveCardCommon & { recognized: true; kind: 'clarify.v1'; body: ClarifyCardBody })
  | (InteractiveCardCommon & { recognized: true; kind: 'image.v1'; body: ImageCardBody })
  | (InteractiveCardCommon & { recognized: true; kind: 'itinerary.v1'; body: ItineraryCardBody })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'map-search.v1';
      body: MapSearchCardBody;
    })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'mcp-app.v1';
      body: McpAppCardBody;
    })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'places.v1';
      body: PlacesCardBody;
    })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'product-comparison.v1';
      body: ProductComparisonCardBody;
    })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'quiz.v1';
      body: QuizCardBody;
    })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'stock-quote.v1';
      body: StockQuoteCardBody;
    })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'translation.v1';
      body: TranslationCardBody;
    })
  | (InteractiveCardCommon & {
      recognized: true;
      kind: 'web-images.v1';
      body: WebImagesCardBody;
    });

export interface UnrecognizedInteractiveCard extends InteractiveCardCommon {
  recognized: false;
  kind: string;
}

export type InteractiveCard = KnownInteractiveCard | UnrecognizedInteractiveCard;

export type InteractiveCardBodyFor<K extends KnownInteractiveCardKind> = Extract<
  KnownInteractiveCard,
  { kind: K }
>['body'];

export interface InteractiveCardRenderContext {
  canRespond: boolean;
  onRespond?: (payload: InteractiveCardResponsePayload) => void;
  onOpenUrl?: (url: string) => void;
}

export type InteractiveCardRenderer<TNode, K extends KnownInteractiveCardKind> = (props: {
  card: Extract<KnownInteractiveCard, { kind: K }>;
  body: InteractiveCardBodyFor<K>;
  ctx: InteractiveCardRenderContext;
}) => TNode;

export type InteractiveCardRegistry<TNode> = {
  readonly [K in KnownInteractiveCardKind]?: InteractiveCardRenderer<TNode, K>;
};

export function resolveInteractiveCardRenderer<TNode>(
  registry: InteractiveCardRegistry<TNode>,
  card: InteractiveCard,
): InteractiveCardRenderer<TNode, KnownInteractiveCardKind> | null {
  if (!card.recognized) return null;
  const renderer = registry[card.kind];
  return (renderer as InteractiveCardRenderer<TNode, KnownInteractiveCardKind> | undefined) ?? null;
}

export interface InteractiveCardClientCapability {
  supported: InteractiveCardKindWire[];
  canRespond: boolean;
}

export type InteractiveCardResponsePayload =
  | {
      kind: 'answers';
      answers: Array<{
        question_id: string;
        option_ids?: string[];
        text?: string;
        skipped?: boolean;
      }>;
    }
  | { kind: 'dismiss'; text?: string }
  | { kind: 'message'; action_id: string; values: Record<string, AnswerUiValue> };
