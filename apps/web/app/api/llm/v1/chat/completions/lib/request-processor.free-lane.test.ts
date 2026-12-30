import { describe, expect, it } from 'vitest';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import {
  getDefaultModelFor,
  getModelMetadataById,
  getRoutingSlotModel,
  type RoutingSlot,
} from '@agiworkforce/types';
import type { RoutingTaskType } from '@agiworkforce/routing';

import { resolveWebCloudModelRoute } from '@/lib/server/managed-cloud-routing/routing-request';
import {
  FREE_LANE_SELECTION,
  activateFreeLane,
  freeLanePreferredSlots,
} from '@/lib/services/free-lane/stage';
import { FREE_LANE_MODES } from '@/lib/services/free-lane/mode';
import { routesOf } from '@/lib/services/free-lane/plan';
import { isFreePlanTier } from '@/lib/services/free-trial-service';

/**
 * Every slot a pool record claims, verified or not. The Model Studio
 * allocations claim the reasoning slots and stay unverified until the founder
 * records the review, so the lane looks at those slots and refuses their
 * routes as `not_verified_free`.
 *
 * The free slots are deliberately absent. They were claimed by the two Groq
 * `gpt-oss` pools until the founder retired those models on 2026-09-11
 * (carried in 22fe3e3e8). Both free slots now carry the Free plan model, a
 * priced model no pool record covers. So no pool record claims a free slot
 * today, and the lane cannot look at one. A terms review that admits a
 * free-slot route is what puts them back here.
 *
 * `reasoning_premium` left this list on 2026-10-07. Its pool is the Model
 * Studio allocation for the DeepSeek flash model that held the slot until the
 * slot moved to that family's current model, which Model Studio's allocation
 * does not serve. The pool record is still in the file and now claims no slot.
 */
const POOL_CLAIMED_SLOTS = [
  'reasoning_balanced',
  'reasoning_economy',
] as const satisfies readonly RoutingSlot[];

/** The models behind the claimed slots: what the preference can reach. */
const pooledSlotModels = new Set(POOL_CLAIMED_SLOTS.map((slot) => getRoutingSlotModel(slot)));

/**
 * Every tier `resolveAutoRoute` still sends to the `free` ceiling.
 *
 * `normalizeTier` (auto.ts) refuses an unrecognised key, so what remains is an
 * absent tier. The removed Basic plan is Free itself, lane included. The lane still gates on
 * `isFreePlanTier` (exact `free`) rather than on the resolver's tier, because
 * an unparsed tier reaching the free ceiling is not the same claim as an
 * account being on the free plan.
 */
const TIERS_DEFAULTED_TO_FREE = [undefined] as const;
const PAID_TIERS = ['hobby', 'premium', 'team', 'max', 'ultra', 'enterprise', 'byok'] as const;

const TASKS = [
  'simple_chat',
  'general',
  'coding',
  'reasoning',
  'creative_writing',
  'multimodal',
  'long_context',
  'research',
  'agentic',
] as const satisfies readonly RoutingTaskType[];

function plan(
  tier: string | undefined,
  taskType: RoutingTaskType,
  preferSlots?: readonly string[],
) {
  const decision = resolveWebCloudModelRoute(
    FREE_LANE_SELECTION,
    tier,
    taskType,
    undefined,
    preferSlots,
  );
  return decision.status === 'selected'
    ? { head: decision.modelKey, routeIds: routesOf(decision).map((route) => route.routeId) }
    : { head: `unavailable:${decision.code}`, routeIds: [] as string[] };
}

describe('the lane preference is derived from the pool config', () => {
  it('names exactly the slots the pool records claim', () => {
    expect([...freeLanePreferredSlots()].sort()).toEqual([...POOL_CLAIMED_SLOTS].sort());
  });
});

/**
 * Requirement: the preference reaches the resolver only for an exact-`free`
 * plan with the lane on. This is the gate that stops the `normalizeTier`
 * default→free fold from granting free-lane preference to an unknown or absent
 * tier, or to a paying customer.
 */
describe('only an exact free plan with the lane on gets the preference', () => {
  const activate = (
    configuredMode: (typeof FREE_LANE_MODES)[keyof typeof FREE_LANE_MODES],
    tier: string | undefined,
  ) =>
    activateFreeLane({
      configuredMode,
      isFreePlan: isFreePlanTier(tier),
      requestedModel: getDefaultModelFor('free', 'chat'),
    });

  it.each([...TIERS_DEFAULTED_TO_FREE, ...PAID_TIERS])('withholds it from tier %s', (tier) => {
    for (const mode of [FREE_LANE_MODES.strict, FREE_LANE_MODES.prefer, FREE_LANE_MODES.shadow]) {
      expect(activate(mode, tier)).toEqual({ mode: FREE_LANE_MODES.off, preferSlots: [] });
    }
  });

  it.each(['free', 'FREE', 'basic'])('supplies it for tier %p', (tier) => {
    const activation = activate(FREE_LANE_MODES.strict, tier);
    expect(activation.mode).toBe(FREE_LANE_MODES.strict);
    expect(activation.preferSlots.length).toBeGreaterThan(0);
  });

  it('withholds it from an exact free plan when the knob is off', () => {
    expect(activate(FREE_LANE_MODES.off, 'free')).toEqual({
      mode: FREE_LANE_MODES.off,
      preferSlots: [],
    });
  });

  it('fails closed on a tier string it cannot parse cleanly', () => {
    // `isFreePlanTier` lowercases but does not trim, so a padded value reads as
    // not-free. Off is the safe direction for a tier we could not parse.
    expect(activate(FREE_LANE_MODES.strict, ' free ').preferSlots).toEqual([]);
  });

  it('stays off for a Free pick of the fast Anthropic model, so that model answers the turn', () => {
    for (const mode of [FREE_LANE_MODES.strict, FREE_LANE_MODES.prefer, FREE_LANE_MODES.shadow]) {
      expect(
        activateFreeLane({
          configuredMode: mode,
          isFreePlan: true,
          requestedModel: getRoutingSlotModel('fast_anthropic'),
        }),
      ).toEqual({ mode: FREE_LANE_MODES.off, preferSlots: [] });
    }
  });
});

/**
 * The free slots carry a model the paid plans also reach through their own
 * slots, so a paid plan is told apart from free by its slot list, which the
 * registry contract test holds, not by the model a route names.
 */
describe('without the preference a defaulted tier resolves as free', () => {
  it('resolves identically for every tier the resolver defaults to free', () => {
    for (const taskType of TASKS) {
      const baseline = plan('free', taskType);
      for (const tier of [...TIERS_DEFAULTED_TO_FREE, 'basic']) {
        expect(plan(tier, taskType), `tier ${String(tier)}`).toEqual(baseline);
      }
    }
  });
});

/**
 * The preference is a REORDER WITHIN the admitted set, never a widening of it.
 *
 * Every slot a pool record claims is a reasoning slot, and the free tier is
 * granted only its own slots, so `preferSlots` has
 * nothing admitted to promote on the free plan and the plan does not move. That
 * is the preference behaving correctly rather than the lane being bypassed: a
 * stage that may only reorder cannot reach a slot admission withheld.
 *
 * It also means the lane cannot serve the free plan while its pools claim
 * priced slots. Every pool is `hardStopsBeforePaid: false` and the mode
 * defaults off, so nothing is live today, but turning the lane on is not
 * sufficient on its own: how a provider free-quota allocation of a priced model
 * is represented in `tierAllowedSlots.free` is a founder decision, not
 * something a preference can route around.
 */
describe('the preference reorders within admission and never widens it', () => {
  it('leaves a free-plan chat plan where admission already put it', () => {
    const before = plan('free', 'simple_chat');
    const after = plan('free', 'simple_chat', freeLanePreferredSlots());
    expect(after).toEqual(before);
  });

  it('reaches no pooled model on the free plan, because none is admitted there', () => {
    const withPreference = plan('free', 'simple_chat', freeLanePreferredSlots());
    expect(pooledSlotModels.has(withPreference.head), withPreference.head).toBe(false);
  });

  /**
   * A paying Premium plan DOES admit the pooled slots. Two rules keep it off them:
   * `activateFreeLane` hands a paid plan no preference, and every pooled model
   * belongs to a provider that automatic routing never chooses, so the preference
   * would move nothing even if it got through. A pool of another provider's model
   * leaves the gate as the only protection again, and fails here.
   */
  it('cannot move a paying plan, by the gate and by the providers Auto leaves alone', () => {
    for (const modelKey of pooledSlotModels) {
      const owner = getModelMetadataById(modelKey)?.provider ?? '';
      expect(AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(owner), modelKey).toBe(true);
    }
    expect(plan('premium', 'simple_chat', freeLanePreferredSlots())).toEqual(
      plan('premium', 'simple_chat'),
    );
    expect(
      activateFreeLane({
        configuredMode: FREE_LANE_MODES.strict,
        isFreePlan: false,
        requestedModel: getDefaultModelFor('free', 'chat'),
      }).preferSlots,
    ).toEqual([]);
  });
});
