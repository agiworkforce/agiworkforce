import { NextRequest } from 'next/server';

export const TOKEN = 'runner-fixture-token-with-enough-letters';
export const ID = '4b9f1c1e-6a39-4a7e-9a52-1a4a1b3c5d6e';
export const LEASE = '9c1d2e3f-6a39-4a7e-9a52-1a4a1b3c5d6e';

export type RunnerRoute = (request: NextRequest, context: never) => Promise<Response>;

/** Calls a runner route the way a runner does, with the right credential unless a test says otherwise. */
export function send(
  route: RunnerRoute,
  path: string,
  body: unknown,
  options: { authorization?: string | null; id?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  const authorization =
    options.authorization === undefined ? `Bearer ${TOKEN}` : options.authorization;
  const request = new NextRequest(`https://example.test${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authorization === null ? {} : { authorization }),
      ...options.headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const id = options.id ?? ID;
  return route(request, { params: Promise.resolve({ taskId: id, deploymentId: id }) } as never);
}
