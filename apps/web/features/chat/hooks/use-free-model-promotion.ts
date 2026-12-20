'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  FREE_MODEL_PROMOTION_PATH,
  FreeModelPromotionResponseSchema,
  type FreeModelPromotionOffer,
} from '@agiworkforce/cloud-contracts';
import { hasClerkSessionCookie } from '@/lib/clerk-session';

/** Moves on when the account is forgotten: an offer is shown only under the one it was read in. */
let accountEpoch = 0;
const accountListeners = new Set<() => void>();
interface PendingRead {
  epoch: number;
  offer: Promise<FreeModelPromotionOffer | null>;
  /** Whether a session cookie went with the request; one sent without is never an account's answer. */
  withSession: boolean;
  /**
   * The server refused the read (401 or 403: signed out or not allowed). Later readers under
   * the same epoch share the refusal instead of asking again, since the route
   * counts every request against its rate limit before it checks the session.
   */
  refused: boolean;
}

let pending: PendingRead | null = null;

class PromotionReadRefused extends Error {}

/** The answers that say who is asking may not read the offer; a busy or failing server is not one. */
const REFUSING_STATUSES = new Set([401, 403]);

async function readPromotion(): Promise<FreeModelPromotionOffer | null> {
  const response = await fetch(FREE_MODEL_PROMOTION_PATH, { cache: 'no-store' });
  if (REFUSING_STATUSES.has(response.status))
    throw new PromotionReadRefused(`Free model promotion read refused: ${response.status}`);
  if (!response.ok) throw new Error(`Free model promotion read failed: ${response.status}`);
  const parsed = FreeModelPromotionResponseSchema.safeParse(await response.json());
  return parsed.success ? parsed.data.promotion : null;
}

function sharedPromotion(): Promise<FreeModelPromotionOffer | null> {
  if (pending?.epoch === accountEpoch) return pending.offer;
  const entry: PendingRead = {
    epoch: accountEpoch,
    withSession: hasClerkSessionCookie(),
    refused: false,
    offer: readPromotion().catch((error: unknown) => {
      if (error instanceof PromotionReadRefused) entry.refused = true;
      // A failed request (offline, dropped, rate limited, a server error) is asked again by the
      // next reader.
      else if (pending === entry) pending = null;
      return null;
    }),
  };
  pending = entry;
  return entry.offer;
}

/** Forgets the offer read for the account that left, in every mounted reader at once. */
export function forgetFreeModelPromotionAccount(): void {
  accountEpoch += 1;
  pending = null;
  for (const listener of accountListeners) listener();
}

/**
 * An account has resolved: a mounted reader reads again unless the read of
 * this epoch was sent with a session and not refused. A refusal, or a read
 * sent while no one was signed in, is not this account's answer.
 */
export function readFreeModelPromotionForAccount(): void {
  if (pending?.epoch === accountEpoch && pending.withSession && !pending.refused) return;
  forgetFreeModelPromotionAccount();
}

function subscribeToAccount(listener: () => void): () => void {
  accountListeners.add(listener);
  return () => {
    accountListeners.delete(listener);
  };
}

function currentAccountEpoch(): number {
  return accountEpoch;
}

function serverAccountEpoch(): number {
  return 0;
}

function stillRunning(offer: FreeModelPromotionOffer | null): FreeModelPromotionOffer | null {
  return offer && Date.parse(offer.endsAt) > Date.now() ? offer : null;
}

export interface FreeModelPromotionState {
  /** False until the offer has been read, so a selection is not judged against a guess. */
  ready: boolean;
  promotion: FreeModelPromotionOffer | null;
}

const NOT_OFFERED: FreeModelPromotionState = { ready: true, promotion: null };
const NOT_READ: FreeModelPromotionState = { ready: false, promotion: null };

/**
 * The free model promotion this account is offered, read once per account and
 * shared by every caller. Null on any plan it does not cover, once it ends,
 * and whenever it cannot be read: the server decides every turn regardless.
 */
export function useFreeModelPromotion(enabled: boolean): FreeModelPromotionState {
  const epoch = useSyncExternalStore(subscribeToAccount, currentAccountEpoch, serverAccountEpoch);
  const [state, setState] = useState<{
    epoch: number;
    offer: FreeModelPromotionOffer | null;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void sharedPromotion().then((offer) => {
      if (active && epoch === accountEpoch) setState({ epoch, offer });
    });
    return () => {
      active = false;
    };
  }, [enabled, epoch]);

  if (!enabled) return NOT_OFFERED;
  if (state?.epoch !== epoch) return NOT_READ;
  return { ready: true, promotion: stillRunning(state.offer) };
}
