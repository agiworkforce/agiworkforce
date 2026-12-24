import { modelRegistry } from '@agiworkforce/model-registry';
import { listChatModels } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import { resolveAutoRoute } from '../auto';

const models = modelRegistry.models as Record<
  string,
  { identity: { provider: string; openWeight?: boolean } }
>;
const GATEWAYS = new Set(
  Object.entries(modelRegistry.governance as Record<string, { kind?: string }>)
    .filter(([, record]) => record.kind === 'gateway')
    .map(([providerId]) => providerId),
);

const served = listChatModels().flatMap((model) => {
  const decision = resolveAutoRoute({
    selection: model.id,
    taskType: 'simple_chat',
    subscriptionTier: 'ultra',
    trustMode: 'managed_cloud',
  });
  return decision.status === 'selected' ? [{ id: model.id, provider: decision.provider }] : [];
});

// Owner rule of 2026-12-22: open-weight models go through OpenRouter, closed ones come from their
// creator, with a gateway only as the backup.
describe('where a managed chat model is served from', () => {
  it('covers both kinds', () => {
    expect(served.filter(({ id }) => models[id]!.identity.openWeight === true)).not.toHaveLength(0);
    expect(served.filter(({ id }) => models[id]!.identity.openWeight === false)).not.toHaveLength(
      0,
    );
  });

  it.each(served)('$id', ({ id, provider }) => {
    const { identity } = models[id]!;
    if (identity.openWeight === true) expect(provider).toBe('open_router');
    else expect(provider).toBe(identity.provider);
    if (identity.openWeight === false) expect(GATEWAYS.has(provider)).toBe(false);
  });
});
