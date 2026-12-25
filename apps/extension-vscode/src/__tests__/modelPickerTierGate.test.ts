import { describe, it, expect } from 'vitest';
import { BILLING_PLAN_PRICING, getMinimumRequiredTier } from '@agiworkforce/types';
import {
  canAccessModelForSubscriptionTier,
  getCoreManualModelOptions,
  getProviderDisplayLabel,
  getSurfaceManualModelOptions,
  isModelSelectable,
  PROVIDER_DISPLAY,
  PROVIDERS_IN_ORDER,
  resolveProviderDisplayId,
} from '@agiworkforce/types';
import {
  buildGroupedQuickPickItems,
  getModelPickerOptionsForTier,
  hostRunnableOffPlan,
  isModelReachableForTier,
  managedModelUnlockText,
  modelLockForRoute,
  modelLockHeading,
  modelLockReason,
  isAutoPickerModelId,
} from '../features/model-picker/modelConstants';
import { coerceTier } from '../integrations/tierResolver';

const catalogModels = getCoreManualModelOptions();
const CLOUD_MODEL =
  catalogModels.find(
    (model) =>
      canAccessModelForSubscriptionTier(model.id, 'max') &&
      !canAccessModelForSubscriptionTier(model.id, 'premium'),
  )?.id ?? '';
const ECONOMY_MODEL =
  catalogModels.find((model) => canAccessModelForSubscriptionTier(model.id, 'free'))?.id ?? '';

describe('isModelReachableForTier', () => {
  it('treats an unresolved tier as reachable (pre-gate behaviour preserved)', () => {
    expect(isModelReachableForTier(CLOUD_MODEL, undefined)).toBe(true);
  });

  it('denies managed-cloud models on the local tier', () => {
    expect(isModelReachableForTier(CLOUD_MODEL, 'local')).toBe(false);
  });

  it('allows catalog models in BYOK mode for app-server provider admission', () => {
    expect(isModelReachableForTier(CLOUD_MODEL, 'byok')).toBe(true);
  });

  it('denies managed-cloud models when signed out entirely', () => {
    expect(isModelReachableForTier(CLOUD_MODEL, 'free')).toBe(false);
  });

  it('denies managed developer models on Free, and on a stored Basic plan, which is Free', () => {
    expect(ECONOMY_MODEL).not.toBe('');
    expect(isModelReachableForTier(ECONOMY_MODEL, 'free')).toBe(false);
    expect(coerceTier('basic')).toBe('free');
  });

  it('allows a flagship model on max', () => {
    expect(isModelReachableForTier(CLOUD_MODEL, 'max')).toBe(true);
  });

  it('admits Auto on a paid plan and keeps it off Free', () => {
    expect(isModelReachableForTier('auto', 'premium')).toBe(true);
    expect(isModelReachableForTier('auto', 'free')).toBe(false);
  });
});

describe('own provider key and local runtime on plans without managed editor models', () => {
  it('keeps only models the CLI reports reachable on a key or a local runtime', () => {
    const runnable = hostRunnableOffPlan([
      { id: 'own-key-model', reachable: true, trustMode: 'byok' },
      { id: 'local-model', reachable: true, trustMode: 'local' },
      { id: 'managed-model', reachable: true, trustMode: 'managed' },
      { id: 'missing-key-model', reachable: false, trustMode: 'byok' },
    ]);
    expect([...runnable].sort()).toEqual(['local-model', 'own-key-model']);
    expect(hostRunnableOffPlan(undefined).size).toBe(0);
  });

  it("admits a model the CLI runs on the user's own key while the account is on Free", () => {
    const ownKey = new Set([ECONOMY_MODEL]);
    expect(isModelReachableForTier(ECONOMY_MODEL, 'free', ownKey)).toBe(true);
    expect(isModelReachableForTier(CLOUD_MODEL, 'free', ownKey)).toBe(false);
  });

  it('leaves paid-plan gating to the plan, where the CLI routes in-plan models to managed cloud', () => {
    expect(isModelReachableForTier(CLOUD_MODEL, 'premium', new Set([CLOUD_MODEL]))).toBe(false);
  });

  it('keeps Auto off Free even when the CLI holds a key', () => {
    expect(isModelReachableForTier('auto', 'free', new Set([ECONOMY_MODEL]))).toBe(false);
  });

  it('unlocks the own-key row in the grouped picker and leaves the rest behind the upgrade', () => {
    const items = buildGroupedQuickPickItems('free', undefined, new Set([ECONOMY_MODEL]));
    const ownKey = items.find((item) => item.modelId === ECONOMY_MODEL);
    expect(ownKey?.disabled).toBeUndefined();
    expect(ownKey?.description).not.toMatch(/ plan( and up)?\b/u);
    const other = items.find(
      (item) =>
        item.modelId !== undefined &&
        item.modelId !== ECONOMY_MODEL &&
        !isAutoPickerModelId(item.modelId),
    );
    expect(other?.lock).toEqual({ kind: 'upgrade' });
  });

  it('names the plan that unlocks managed models in the editor, not a lower one', () => {
    const developerTier = (['premium', 'max', 'ultra'] as const).find((tier) =>
      isModelReachableForTier(ECONOMY_MODEL, tier),
    );
    expect(developerTier).toBeDefined();
    const label = BILLING_PLAN_PRICING[developerTier!].label;
    expect(managedModelUnlockText()).toContain(`Upgrade to ${label} or above`);
    const freeRows = buildGroupedQuickPickItems('free').filter(
      (item) => item.modelId !== undefined && getMinimumRequiredTier(item.modelId) === 'free',
    );
    expect(freeRows.length).toBeGreaterThan(0);
    for (const row of freeRows) {
      expect(row.description).not.toMatch(/Free plan and up/u);
      expect(row.description).toContain(`${label} plan and up`);
    }
  });
});

describe('buildGroupedQuickPickItems, row facts', () => {
  const PLAN_WORDS = / plan( and up)?\b/u;
  const modelRows = (tier: string) =>
    buildGroupedQuickPickItems(tier).filter(
      (item) => item.modelId !== undefined && !isAutoPickerModelId(item.modelId),
    );

  it('names a plan only on a row the account cannot use yet', () => {
    for (const tier of ['free', 'premium', 'ultra']) {
      for (const row of modelRows(tier)) {
        if (row.lock === undefined) {
          expect(row.description, `${tier} ${row.modelId}`).not.toMatch(PLAN_WORDS);
        } else if (row.lock.kind === 'upgrade') {
          expect(row.description, `${tier} ${row.modelId}`).toMatch(PLAN_WORDS);
        }
      }
    }
  });

  it('keeps a usable row to one capability and its speed', () => {
    for (const tier of ['premium', 'ultra']) {
      const usable = modelRows(tier).filter((row) => row.lock === undefined);
      expect(usable.length).toBeGreaterThan(0);
      for (const row of usable) {
        expect(row.description.split(' · ').length, row.description).toBeLessThanOrEqual(2);
      }
    }
  });

  it('on Premium still names the plan behind a locked flagship row', () => {
    const locked = modelRows('premium').filter((row) => row.lock?.kind === 'upgrade');
    expect(locked.length).toBeGreaterThan(0);
    for (const row of locked) {
      expect(row.description).toContain(BILLING_PLAN_PRICING.max.label);
    }
  });

  it('on Free names the plan that unlocks every managed row', () => {
    const rows = modelRows('free');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.lock !== undefined)).toBe(true);
  });
});

function headingAbove(
  items: ReturnType<typeof buildGroupedQuickPickItems>,
  index: number,
): string | undefined {
  for (let cursor = index - 1; cursor >= 0; cursor--) {
    const item = items[cursor];
    if (item?.kind !== undefined) return item.label;
  }
  return undefined;
}

describe('buildGroupedQuickPickItems, tier gating', () => {
  it('never returns an empty roster on the lowest tier', () => {
    const items = buildGroupedQuickPickItems('local').filter((i) => i.modelId !== undefined);
    expect(items.length).toBeGreaterThan(0);
  });

  it('files an unreachable model under what would unlock it, not among the usable ones', () => {
    const items = buildGroupedQuickPickItems('local');
    const index = items.findIndex((i) => i.modelId === CLOUD_MODEL);
    const cloudRow = items[index];

    expect(cloudRow).toBeDefined();
    expect(cloudRow?.disabled).toBe(true);
    expect(cloudRow?.lock).toEqual({ kind: 'sign-in' });
    expect(headingAbove(items, index)).toBe('Sign in to AGI Cloud');
  });

  it('does not lock reachable models on max', () => {
    const items = buildGroupedQuickPickItems('max');
    const cloudRow = items.find((i) => i.modelId === CLOUD_MODEL);

    expect(cloudRow).toBeDefined();
    expect(cloudRow?.lock).toBeUndefined();
    expect(cloudRow?.disabled).toBeUndefined();
  });

  it('gates the shared self-routing Auto option too', () => {
    const items = buildGroupedQuickPickItems('local');
    const index = items.findIndex((i) => i.modelId === 'auto');

    expect(items[index]).toBeDefined();
    expect(items[index]?.disabled).toBe(true);
    expect(headingAbove(items, index)).toBe('Sign in to AGI Cloud');
  });

  it('leaves every row unlocked when no tier is supplied', () => {
    const items = buildGroupedQuickPickItems();

    expect(items.filter((i) => i.lock !== undefined)).toHaveLength(0);
  });

  it('names an upgrade rather than a sign-in when the plan is the thing missing', () => {
    const items = buildGroupedQuickPickItems('free');
    const index = items.findIndex((i) => i.modelId === ECONOMY_MODEL);

    expect(items[index]?.lock).toEqual({ kind: 'upgrade' });
    expect(headingAbove(items, index)).toBe('Upgrade your AGI plan');
  });
});

describe('buildGroupedQuickPickItems, the owner decides the managed universe', () => {
  const MANAGED_SURFACE = 'vscode/managed-chat';

  function listedModelIds(tier?: string): string[] {
    return buildGroupedQuickPickItems(tier)
      .map((item) => item.modelId)
      .filter(
        (modelId): modelId is string => modelId !== undefined && !isAutoPickerModelId(modelId),
      );
  }

  it('offers exactly what the shared owner admits on a managed plan', () => {
    const owned = getSurfaceManualModelOptions(MANAGED_SURFACE).map((option) => option.id);

    expect(owned.length).toBeGreaterThan(0);
    expect([...listedModelIds('max')].sort()).toEqual([...owned].sort());
  });

  it('never locks a model the plan actually admits', () => {
    const items = buildGroupedQuickPickItems('max');
    const owned = getSurfaceManualModelOptions(MANAGED_SURFACE);
    const missing = owned
      .filter((option) => !items.some((item) => item.modelId === option.id))
      .map((option) => option.id);
    const wronglyLocked = owned
      .filter((option) => canAccessModelForSubscriptionTier(option.id, 'max'))
      .filter((option) => items.find((item) => item.modelId === option.id)?.lock !== undefined)
      .map((option) => option.id);

    expect(missing).toEqual([]);
    expect(wronglyLocked).toEqual([]);
  });

  it('files nothing under an upgrade that no plan could ever unlock', () => {
    const upgradeLocked = buildGroupedQuickPickItems('premium')
      .filter((item) => item.lock?.kind === 'upgrade' && item.modelId !== undefined)
      .map((item) => item.modelId!);

    expect(
      upgradeLocked.filter((modelId) => !canAccessModelForSubscriptionTier(modelId, 'max')),
    ).toEqual([]);
  });

  it('keeps the registry universe where the owner does not decide the boundary', () => {
    const registryLive = getCoreManualModelOptions()
      .filter((option) => isModelSelectable(option.id))
      .map((option) => option.id);

    expect(listedModelIds('byok').length).toBeGreaterThan(listedModelIds('max').length);
    expect([...listedModelIds('byok')].sort()).toEqual([...registryLive].sort());
  });
});

describe('buildGroupedQuickPickItems, route grouping', () => {
  const DEEPSEEK_MODEL = catalogModels.find((model) => String(model.provider) === 'deepseek')?.id;
  const OTHER_MODEL = catalogModels.find((model) => String(model.provider) === 'openai')?.id;

  it('keeps what this route can run above what it cannot', () => {
    expect(DEEPSEEK_MODEL).toBeDefined();
    expect(OTHER_MODEL).toBeDefined();

    const items = buildGroupedQuickPickItems('byok', {
      trustMode: 'byok',
      provider: 'deepseek',
    });
    const usableIndex = items.findIndex((i) => i.modelId === DEEPSEEK_MODEL);
    const lockedIndex = items.findIndex((i) => i.modelId === OTHER_MODEL);

    expect(items[usableIndex]?.lock).toBeUndefined();
    expect(items[lockedIndex]?.lock).toEqual({
      kind: 'provider-key',
      providerLabel: 'OpenAI',
      routeLabel: 'DeepSeek',
    });
    expect(usableIndex).toBeLessThan(lockedIndex);
    expect(headingAbove(items, lockedIndex)).toBe('Add your OpenAI key');
  });

  it('leaves the catalog alone when no session has told it the route yet', () => {
    const items = buildGroupedQuickPickItems('byok');

    expect(items.filter((i) => i.lock !== undefined)).toHaveLength(0);
  });

  it('does not lock another provider on a managed-cloud route', () => {
    expect(
      modelLockForRoute(CLOUD_MODEL, 'openai', 'max', {
        trustMode: 'managed_cloud',
        provider: 'anthropic',
      }),
    ).toBeUndefined();
  });

  it('names a provider the registry spells differently instead of printing its id', () => {
    const aliasedProvider = PROVIDERS_IN_ORDER.find(
      (provider) => resolveProviderDisplayId(provider) !== null && !(provider in PROVIDER_DISPLAY),
    );
    expect(aliasedProvider).toBeDefined();

    const lock = modelLockForRoute('fixture-model', aliasedProvider!, 'byok', {
      trustMode: 'byok',
      provider: 'deepseek',
    });

    expect(lock).toEqual({
      kind: 'provider-key',
      providerLabel: getProviderDisplayLabel(aliasedProvider!),
      routeLabel: 'DeepSeek',
    });
    expect(lock === undefined ? '' : modelLockHeading(lock)).not.toContain(aliasedProvider!);
  });

  it('never prints a raw provider id for one the catalog cannot name', () => {
    const lock = modelLockForRoute('fixture-model', 'fixture-unlisted-provider', 'byok', {
      trustMode: 'byok',
      provider: 'deepseek',
    });

    expect(lock).toEqual({ kind: 'provider-key', routeLabel: 'DeepSeek' });
    expect(lock === undefined ? '' : modelLockHeading(lock)).toBe('Add another provider key');
    expect(lock === undefined ? '' : modelLockReason('Fixture Catalog Model', lock)).toBe(
      "Fixture Catalog Model cannot run on this session's route, which uses DeepSeek. Add another provider key to use it.",
    );
  });

  it('says which provider the model runs on and which one the session is using', () => {
    const lock = modelLockForRoute(CLOUD_MODEL, 'openai', 'byok', {
      trustMode: 'byok',
      provider: 'deepseek',
    });

    expect(lock).toBeDefined();
    expect(modelLockReason('Fixture Premium Model', lock!)).toBe(
      "Fixture Premium Model cannot run on this session's route, which uses DeepSeek. Add your OpenAI key to use it.",
    );
    expect(modelLockReason('Fixture Premium Model', { kind: 'sign-in' })).toBe(
      'Fixture Premium Model is not available on this session. Sign in to AGI Cloud to use it.',
    );
  });
});

describe('getModelPickerOptionsForTier, webview <select>', () => {
  it('flags managed-cloud models unreachable on the local tier', () => {
    const options = getModelPickerOptionsForTier('local');
    const cloudOption = options.find((o) => o.id === CLOUD_MODEL);

    expect(cloudOption).toBeDefined();
    expect(cloudOption?.reachable).toBe(false);
  });

  it('flags managed-cloud models reachable on max', () => {
    const options = getModelPickerOptionsForTier('max');
    const cloudOption = options.find((o) => o.id === CLOUD_MODEL);

    expect(cloudOption?.reachable).toBe(true);
  });

  it('returns the full option list regardless of tier (marked, not removed)', () => {
    expect(getModelPickerOptionsForTier('local')).toHaveLength(
      getModelPickerOptionsForTier('max').length,
    );
  });

  it('treats every option as reachable when no tier is supplied', () => {
    expect(getModelPickerOptionsForTier().every((o) => o.reachable)).toBe(true);
  });
});

describe('model picker plan labels', () => {
  // Managed models in the editor also need the developer-surfaces capability,
  // so the editor's minimum is the later of the model's own minimum and that.
  const ladder = ['free', 'premium', 'max', 'ultra'] as const;
  const developerTier = ladder.find(
    (tier) => tier !== 'free' && isModelReachableForTier(ECONOMY_MODEL, tier),
  )!;
  const editorMinimum = (minimum: (typeof ladder)[number]): (typeof ladder)[number] =>
    ladder.indexOf(minimum) < ladder.indexOf(developerTier) ? developerTier : minimum;

  it('names a plan only when it is the minimum plan the model needs in the editor', () => {
    const planLabels = Object.values(BILLING_PLAN_PRICING).map((plan) => plan.label);
    const rows = buildGroupedQuickPickItems('premium').filter(
      (item): item is typeof item & { modelId: string } =>
        'modelId' in item && typeof item.modelId === 'string',
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const minimum = getMinimumRequiredTier(row.modelId);
      const expected =
        minimum === null ? undefined : BILLING_PLAN_PRICING[editorMinimum(minimum)].label;
      const firstWord = (row.description ?? '').split(' ')[0];
      if (planLabels.includes(firstWord ?? '')) {
        expect(firstWord, row.modelId).toBe(expected);
      }
    }
  });
});
