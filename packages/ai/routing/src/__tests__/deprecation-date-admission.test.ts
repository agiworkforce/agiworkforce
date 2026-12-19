import { describe, expect, it } from 'vitest';

import {
  modelsPastDeprecationDate,
  resolveAutoRoute,
  type AutoRoutingRequest,
  type RoutingTrustMode,
} from '../auto';

/**
 * A model past its deprecation date is retired by the date itself. The caller
 * passes no list here, which is exactly what mobile, the extension and every
 * other surface except the web request builder did.
 */
const pastDate = [...modelsPastDeprecationDate()];

describe('a model past its deprecation date is never routed', () => {
  it('has models past their date in the catalog to check', () => {
    expect(pastDate.length).toBeGreaterThan(0);
  });

  for (const trustMode of [
    'managed_cloud',
    'byok',
  ] as const satisfies readonly RoutingTrustMode[]) {
    it(`refuses an explicit pick on ${trustMode} without a caller-supplied list`, () => {
      for (const modelKey of pastDate) {
        const decision = resolveAutoRoute({
          selection: modelKey,
          taskType: 'general',
          subscriptionTier: 'enterprise',
          trustMode,
        } as AutoRoutingRequest);
        expect(decision.status === 'selected' ? decision.modelKey : null, modelKey).not.toBe(
          modelKey,
        );
        if (decision.status !== 'selected') {
          expect(decision.reasons.join('\n'), modelKey).toContain('passed its deprecation date');
        }
      }
    });
  }

  it('is never chosen by Auto, for any task or plan', () => {
    const retired = new Set(pastDate);
    for (const taskType of [
      'simple_chat',
      'general',
      'coding',
      'reasoning',
      'research',
      'long_context',
      'agentic',
    ] as const) {
      for (const subscriptionTier of ['free', 'basic', 'premium', 'max', 'enterprise']) {
        const decision = resolveAutoRoute({
          selection: 'auto',
          taskType,
          subscriptionTier,
          trustMode: 'managed_cloud',
        } as AutoRoutingRequest);
        if (decision.status !== 'selected') continue;
        expect(retired.has(decision.modelKey), `${taskType}/${subscriptionTier}`).toBe(false);
        for (const fallback of decision.fallbacks) {
          expect(retired.has(fallback.modelKey), `${taskType}/${subscriptionTier}`).toBe(false);
        }
      }
    }
  });
});
