import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';

/**
 * The refusal of a Free request that met full shared capacity and can run in a moment. Clients
 * show it with a countdown and a retry, apart from every limit that lasts until a reset.
 */
export const FREE_CAPACITY_UNAVAILABLE_CODE = 'free_capacity_unavailable';
export const FREE_CAPACITY_UNAVAILABLE_MESSAGE = `Free models are full right now. Try again shortly, or use your own provider key. ${PAID_UPGRADE_ACCESS_NOTE}`;

/** Turns settle their holds within seconds, so room is back about this soon. */
export const FREE_CAPACITY_RETRY_SECONDS = 10;
