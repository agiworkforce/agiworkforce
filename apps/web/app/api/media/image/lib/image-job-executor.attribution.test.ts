import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { reservationForImageJob } from './image-job-executor';
import type { ImageGenerationJob } from '@/lib/server/image-generation-jobs';

function job(conversationId: string | null): ImageGenerationJob {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    userId: 'user-1',
    idempotencyKey: 'key-1',
    requestHash: 'hash-1',
    billingLeaseToken: 'lease-1',
    estimatedCostMicrousd: 40_000,
    provider: 'openai',
    model: 'image-model',
    conversationId,
  } as ImageGenerationJob;
}

describe('the managed usage reservation of an image job', () => {
  it('carries the chat the image was made in, so its cost row joins back to that chat', () => {
    const reservation = reservationForImageJob({} as never, job('44444444-4444-4444-8444-444444444444'));

    expect(reservation.attribution).toEqual({ sessionId: '44444444-4444-4444-8444-444444444444' });
  });

  it('carries none for a job made outside a chat', () => {
    expect(reservationForImageJob({} as never, job(null))).not.toHaveProperty('attribution');
  });
});
