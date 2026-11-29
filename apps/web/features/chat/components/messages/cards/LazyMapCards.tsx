'use client';

import dynamic from 'next/dynamic';
import type { InteractiveCardRenderContext, MapSearchCardBody } from '@agiworkforce/types';
import { MapCardFallback } from './MapCardFallback';

/**
 * The map library and its stylesheet are the heaviest thing a transcript can
 * pull in, and most chats never show a map, so the map card arrives on demand.
 * The library also touches `window` at import time, which is why it does not
 * render on the server. Places and itineraries draw no map: Google's place
 * content may not appear on one that is not Google's.
 */
export const MapSearchCardLazy = dynamic<{
  body: MapSearchCardBody;
  ctx: InteractiveCardRenderContext;
}>(() => import('./MapSearchCard').then((module) => module.MapSearchCard), {
  ssr: false,
  loading: MapCardFallback,
});
