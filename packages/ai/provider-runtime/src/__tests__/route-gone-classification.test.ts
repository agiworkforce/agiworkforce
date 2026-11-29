import { describe, expect, it } from 'vitest';

import { classifyError, ROUTE_GONE_CODE } from '../errors';

describe('a route that answers 410 Gone', () => {
  it('is a route-level refusal that fails over, not a request error that ends the turn', () => {
    const gone = Object.assign(new Error('This model is no longer available on this endpoint.'), {
      status: 410,
    });
    const classified = classifyError(gone);

    expect(classified).toMatchObject({
      category: 'capacity_off_switch',
      code: ROUTE_GONE_CODE,
      fallbackable: true,
      retryable: false,
      status: 410,
    });
  });

  it('wins over the model-not-found reading of the same message', () => {
    const gone = Object.assign(new Error('model not found'), { status: 410 });
    expect(classifyError(gone).code).toBe(ROUTE_GONE_CODE);
  });
});
