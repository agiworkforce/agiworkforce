import { describe, expect, it } from 'vitest';
import {
  canAccessModelForSubscriptionTier,
  canUseBillingPlanCapability,
  getDefaultAutoRoutingProfile,
  getModelMetadataById,
  getNextUpgradeTier,
  modelsCatalog,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
} from '@agiworkforce/types';
import {
  DesktopRuntimeError,
  type DeveloperHostModel,
  type DeveloperRuntimeModels,
} from '@agiworkforce/local-runtime-contract';
import {
  LOCAL_CODE_COPY,
  localAccountAutoModel,
  localModelChoices,
  localModelLabel,
  localModelSetup,
  localModelTrustMode,
  localModelUpgradeOnSale,
  localProviderSetups,
  localRuntimeFailureMessage,
  localSessionModels,
  planStartingModelId,
  startingModelId,
  withPlanModelVerdicts,
} from './local-code';

const AUTO = getDefaultAutoRoutingProfile().id;
const MANAGED_MODELS = Object.keys(modelsCatalog.models);
const TOP_TIER_MODEL = MANAGED_MODELS.find(
  (id) => getModelMetadataById(id)?.qualityTier === 'best',
) as string;
const EVERYDAY_MODEL = MANAGED_MODELS.find(
  (id) => getModelMetadataById(id) !== null && getModelMetadataById(id)?.qualityTier !== 'best',
) as string;
const LOCAL_MODEL = 'qa-runner/qa-local';
const UNLISTED_MODEL = 'qa-provider/qa-unlisted';

const PLAN_WITH_DEVELOPER_SURFACES = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((plan) =>
  canUseBillingPlanCapability(plan, 'developer_surfaces'),
) as string;
const ORGANIZATION_PLAN = 'enterprise';

function host(
  id: string,
  trustMode: DeveloperHostModel['trustMode'],
  unreachable: DeveloperHostModel['unreachable'] = null,
): DeveloperHostModel {
  return {
    id,
    provider: trustMode === 'managed' ? 'managed_cloud' : 'qa-runner',
    reachable: unreachable === null,
    trustMode,
    unreachable,
  };
}

function runtime(
  hostModels: DeveloperHostModel[],
  { signedIn = true, defaultModelId = null as string | null } = {},
): DeveloperRuntimeModels {
  return {
    models: [],
    hostModels,
    defaultModelId,
    defaultAgentMode: null,
    defaultReasoningEffort: null,
    managedSignedIn: signedIn,
  };
}

describe('the model a signed-in session starts on', () => {
  it('reads the catalog the tests rely on', () => {
    expect(TOP_TIER_MODEL).toBeDefined();
    expect(EVERYDAY_MODEL).toBeDefined();
    expect(PLAN_WITH_DEVELOPER_SURFACES).toBeDefined();
  });

  it("is the account's Auto route, not the cheapest local model, when the CLI default is top tier", () => {
    const models = runtime(
      [
        host(TOP_TIER_MODEL, 'managed'),
        host(EVERYDAY_MODEL, 'managed'),
        host(LOCAL_MODEL, 'local'),
      ],
      { defaultModelId: TOP_TIER_MODEL },
    );

    expect(startingModelId(models, [], ORGANIZATION_PLAN)).toBe(AUTO);
    expect(planStartingModelId(models, [], ORGANIZATION_PLAN)).toBe(AUTO);
    expect(localModelLabel(AUTO)).toBe(getDefaultAutoRoutingProfile().label);
    expect(localModelTrustMode(models, AUTO)).toBe('managed');
  });

  it('still follows the folder history and a default the CLI vouches for', () => {
    const models = runtime([host(EVERYDAY_MODEL, 'managed'), host(LOCAL_MODEL, 'local')], {
      defaultModelId: EVERYDAY_MODEL,
    });
    expect(startingModelId(models, [], ORGANIZATION_PLAN)).toBe(EVERYDAY_MODEL);

    const history = [
      { id: 'session-1', model: LOCAL_MODEL, updatedAt: '2026-12-01T00:00:00.000Z' },
    ] as unknown as Parameters<typeof startingModelId>[1];
    expect(startingModelId(models, history, ORGANIZATION_PLAN)).toBe(LOCAL_MODEL);
  });

  it('is not offered when the CLI is signed out or reaches none of the account models', () => {
    const signedOut = runtime([host(EVERYDAY_MODEL, 'managed'), host(LOCAL_MODEL, 'local')], {
      signedIn: false,
    });
    expect(localAccountAutoModel(signedOut, ORGANIZATION_PLAN)).toBeNull();
    expect(startingModelId(signedOut, [], ORGANIZATION_PLAN)).not.toBe(AUTO);

    const localOnly = runtime([host(LOCAL_MODEL, 'local')]);
    expect(localAccountAutoModel(localOnly, ORGANIZATION_PLAN)).toBeNull();
    expect(startingModelId(localOnly, [], ORGANIZATION_PLAN)).toBe(LOCAL_MODEL);
  });

  it('is a new session, never a switch, for a session on this machine', () => {
    const models = runtime([host(EVERYDAY_MODEL, 'managed'), host(LOCAL_MODEL, 'local')]);
    const split = localSessionModels(models, [], 'local', ORGANIZATION_PLAN);

    expect(split.here.map((choice) => choice.id)).toEqual([LOCAL_MODEL]);
    expect(split.elsewhere.map((choice) => choice.id)).toContain(AUTO);
    expect(localModelChoices(models, [], ORGANIZATION_PLAN)[0]?.id).toBe(AUTO);
  });
});

describe('a model the CLI says the plan leaves out', () => {
  const excluded = (id: string) =>
    host(id, 'managed', { code: 'plan_excludes_model', action: 'upgrade_plan', provider: null });

  it('offers no upgrade to an organization or contract plan', () => {
    expect(getNextUpgradeTier(ORGANIZATION_PLAN)).toBeNull();
    const models = withPlanModelVerdicts(
      runtime([host(EVERYDAY_MODEL, 'managed'), excluded(UNLISTED_MODEL)]),
      ORGANIZATION_PLAN,
    );

    expect(localProviderSetups(models)[0]).toMatchObject({ reason: 'plan', offer: null });
    expect(localModelSetup(models, UNLISTED_MODEL)?.offer).toBeNull();
  });

  it('offers no upgrade for a model no plan on sale includes', () => {
    expect(localModelUpgradeOnSale(UNLISTED_MODEL, PLAN_WITH_DEVELOPER_SURFACES)).toBe(false);
    const models = withPlanModelVerdicts(
      runtime([excluded(UNLISTED_MODEL)]),
      PLAN_WITH_DEVELOPER_SURFACES,
    );
    expect(localProviderSetups(models)[0]?.offer).toBeNull();
  });

  it('keeps the upgrade where a plan on sale above this one includes the model', () => {
    const ladder: readonly string[] = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER;
    const higher = ladder.slice(ladder.indexOf(PLAN_WITH_DEVELOPER_SURFACES) + 1);
    const upsold = MANAGED_MODELS.find(
      (id) =>
        !canAccessModelForSubscriptionTier(id, PLAN_WITH_DEVELOPER_SURFACES) &&
        higher.some((plan) => canAccessModelForSubscriptionTier(id, plan)),
    );
    expect(upsold).toBeDefined();
    const models = withPlanModelVerdicts(
      runtime([excluded(upsold as string)]),
      PLAN_WITH_DEVELOPER_SURFACES,
    );
    expect(localProviderSetups(models)[0]).toMatchObject({
      reason: 'plan',
      offer: { kind: 'upgrade' },
    });
  });

  it('names the route by its label rather than its id', () => {
    const models = runtime([
      {
        id: UNLISTED_MODEL,
        provider: 'google',
        reachable: false,
        trustMode: 'managed',
        unreachable: { code: 'plan_excludes_model', action: 'none', provider: null },
      },
    ]);
    expect(localProviderSetups(models)[0]?.label).not.toBe('google');
  });
});

describe('a refused coding-runtime request', () => {
  it('says the failure the runtime named, with what to do about it', () => {
    const cause = new DesktopRuntimeError({
      code: 'io-error',
      message: 'lmstudio did not answer.',
      failure: {
        code: 'provider_unavailable',
        message: 'lmstudio did not answer.',
        provider: 'lmstudio',
        action: 'retry',
        retryable: true,
      },
    });

    const said = localRuntimeFailureMessage(cause, LOCAL_CODE_COPY.turnFailed);
    expect(said).toContain('choose another model');
    expect(said).not.toBe(LOCAL_CODE_COPY.turnFailed);
  });

  it("keeps the runtime's own sentence when it named no failure", () => {
    const cause = new DesktopRuntimeError({
      code: 'io-error',
      message: 'Unknown model "qa-provider/qa-unlisted".',
    });
    expect(localRuntimeFailureMessage(cause, LOCAL_CODE_COPY.turnFailed)).toBe(
      'Unknown model "qa-provider/qa-unlisted".',
    );
  });
});
