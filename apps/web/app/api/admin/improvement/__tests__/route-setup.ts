import { NextRequest } from 'next/server';

import { stepUpHeaders, type ActorName } from '@/app/api/admin/__tests__/staff-actors';
import type { StepUpAction } from '@/lib/server/step-up/actions';

export const ID = '7c4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57';
export const OTHER_ID = '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56';
export const HEAD = 'a'.repeat(40);

export function request(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    proof?: { actor?: ActorName; action: StepUpAction; resource: string };
  } = {},
): NextRequest {
  const { method = 'GET', body, proof } = options;
  return new NextRequest(`https://agiworkforce.test${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(proof ? stepUpHeaders(proof.actor ?? 'ceo', proof.action, proof.resource) : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export const at = <Params extends Record<string, string>>(params: Params) => ({
  params: Promise.resolve(params),
});
