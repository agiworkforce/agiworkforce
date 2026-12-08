'use client';

import {
  ADS_CONTROLS_DATA_PATH,
  ADS_CONTROLS_PATH,
  ADS_DECISION_PATH,
  ADS_EVENTS_PATH,
  AdControlsResponseSchema,
  AdDecisionResponseSchema,
  type AdControlsResponse,
  type AdControlsUpdate,
  type AdDecisionRequest,
  type AdDecisionResponse,
  type AdEventRequest,
} from '@agiworkforce/cloud-contracts';

import { addCsrfHeaders } from '@/lib/client/csrf';

/**
 * How long the client waits for a decision. It is the default of the server's
 * `clientBudgetMs` (`lib/ads/config.ts`, behind `server-only`), kept above the
 * server's own deadline so the server answers first. `ads-client.test.ts`
 * fails if the two drift apart.
 */
export const AD_CLIENT_BUDGET_MS = 4_500;

async function postJson(
  path: string,
  body: unknown,
  init: { signal?: AbortSignal; keepalive?: boolean } = {},
): Promise<Response> {
  const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
  init.signal?.throwIfAborted();
  return fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
    ...(init.signal ? { signal: init.signal } : {}),
    ...(init.keepalive ? { keepalive: true } : {}),
  });
}

/**
 * Asks for the decision on one finished answer. Any failure, an abort, a status
 * other than 200 and a body that does not satisfy the contract all read as no
 * ad: the caller never retries.
 */
export async function requestAdDecision(
  request: AdDecisionRequest,
  signal: AbortSignal,
): Promise<AdDecisionResponse | null> {
  try {
    const response = await postJson(ADS_DECISION_PATH, request, { signal });
    if (!response.ok) return null;
    const parsed = AdDecisionResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * First-party event, best effort. It goes to `/api/ads/events` and nowhere
 * else: never the analytics client, never a third party. A click is sent with
 * `keepalive` so it survives the navigation it precedes.
 */
export async function sendAdEvent(event: AdEventRequest): Promise<boolean> {
  try {
    const response = await postJson(ADS_EVENTS_PATH, event, { keepalive: event.type === 'click' });
    return response.ok;
  } catch {
    return false;
  }
}

async function readControls(response: Response): Promise<AdControlsResponse> {
  if (!response.ok) throw new Error(`Ads controls request failed (${response.status})`);
  return AdControlsResponseSchema.parse(await response.json());
}

export async function updateAdControls(update: AdControlsUpdate): Promise<AdControlsResponse> {
  const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
  return readControls(
    await fetch(ADS_CONTROLS_PATH, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(update),
      credentials: 'same-origin',
      cache: 'no-store',
    }),
  );
}

export async function deleteAdsData(): Promise<void> {
  const headers = await addCsrfHeaders();
  const response = await fetch(ADS_CONTROLS_DATA_PATH, {
    method: 'DELETE',
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Deleting ads data failed (${response.status})`);
}
