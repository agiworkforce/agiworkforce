import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';

import { GET } from '../route';

describe('/operator', () => {
  it('answers with a real permanent redirect to the founder console, so the browser keeps the old tab hash', () => {
    const response = GET(new NextRequest('http://localhost:3100/operator'));
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('http://localhost:3100/admin');
  });
});
