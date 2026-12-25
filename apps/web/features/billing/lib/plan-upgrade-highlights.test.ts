import { describe, expect, it } from 'vitest';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  BILLING_PLAN_PRODUCT_LIMITS,
  PRODUCT_NAMES,
  SELF_SERVE_PAID_PLAN_TIERS,
  billingPlanUpgradeHighlights,
  type BillingPlanCapability,
} from '@agiworkforce/types';
import { CURRENT_RELEASE_STATE, type ProductReleaseState } from './plan-capability-release';
import {
  PLAN_HIGHLIGHT_BASELINE,
  planUpgradeHighlights,
  type PlanHighlight,
} from './plan-upgrade-highlights';

const RELEASED: ProductReleaseState = {
  ...CURRENT_RELEASE_STATE,
  connectors: 'released',
  remoteControl: 'released',
};

const COMING_SOON: ProductReleaseState = {
  ...CURRENT_RELEASE_STATE,
  connectors: 'coming_soon',
  remoteControl: 'coming_soon',
};

/** About what a three-column tile's 223px measure holds at 14px before it wraps. */
const TILE_DESCRIPTION_MAX_CHARS = 30;

const LIMIT_ONLY_IDS = new Set([
  'file_storage',
  'concurrent_chats',
  'web_searches',
  'file_uploads',
]);

function catalogLabel(item: PlanHighlight): string | null {
  if (LIMIT_ONLY_IDS.has(item.id)) return null;
  if (item.id === 'agi_code') return 'AGI Code';
  if (item.id === 'scheduled_tasks') return 'Scheduled tasks';
  if (item.id === 'unlimited_projects') return 'Unlimited projects';
  return BILLING_PLAN_CAPABILITY_LABELS[item.id as BillingPlanCapability];
}

function all(plan: (typeof SELF_SERVE_PAID_PLAN_TIERS)[number], release: ProductReleaseState) {
  const { tiles, alsoIncluded } = planUpgradeHighlights(plan, release);
  return [...tiles, ...alsoIncluded];
}

describe('planUpgradeHighlights', () => {
  it.each(SELF_SERVE_PAID_PLAN_TIERS)(
    'names what billingPlanUpgradeHighlights names for %s, never more or less',
    (plan) => {
      const named = all(plan, RELEASED)
        .map(catalogLabel)
        .filter((label): label is string => label !== null);
      expect(named.sort()).toEqual(
        billingPlanUpgradeHighlights(plan, PLAN_HIGHLIGHT_BASELINE).sort(),
      );
    },
  );

  it.each(SELF_SERVE_PAID_PLAN_TIERS)(
    'leaves unreleased Connectors and Remote Control out of %s',
    (plan) => {
      const ids = all(plan, COMING_SOON).map((item) => item.id);
      expect(ids).not.toContain('connectors');
      expect(ids).not.toContain('remote_control');
      expect(ids).not.toContain('artifact_connectors');
    },
  );

  it.each(SELF_SERVE_PAID_PLAN_TIERS)('lays %s out in full rows of two or three', (plan) => {
    const { tiles } = planUpgradeHighlights(plan, COMING_SOON);
    expect(tiles.length).toBeLessThanOrEqual(6);
    expect(tiles.length % 2 === 0 || tiles.length % 3 === 0).toBe(true);
    for (const tile of tiles) expect(tile.description).toBeTruthy();
  });

  it('formats Premium from the catalog limits, with Deep Research on its monthly window', () => {
    const limits = BILLING_PLAN_PRODUCT_LIMITS.premium;
    const { tiles, alsoIncluded } = planUpgradeHighlights('premium', COMING_SOON);
    const byId = Object.fromEntries(tiles.map((tile) => [tile.id, tile]));

    expect(tiles.map((tile) => tile.id)).toEqual([
      'deep_research',
      'image_generation',
      'agi_code',
      'scheduled_tasks',
      'unlimited_projects',
      'file_storage',
    ]);
    expect(byId['deep_research']?.description).toBe(
      `Up to ${limits.monthlyDeepResearch} reports a month.`,
    );
    expect(byId['image_generation']?.description).toBe(`Up to ${limits.dailyImages} images a day.`);
    expect(byId['agi_code']?.title).toBe(PRODUCT_NAMES.code);
    expect(byId['file_storage']?.description).toBe('20 GB for your files.');
    expect(alsoIncluded.map((item) => item.id)).toEqual(
      expect.arrayContaining(['agi_work', 'concurrent_chats', 'web_searches', 'file_uploads']),
    );
  });

  it('moves capabilities the catalog gives no number to the closing sentence', () => {
    const { tiles, alsoIncluded } = planUpgradeHighlights('ultra', COMING_SOON);
    const tileIds = tiles.map((tile) => tile.id);
    const alsoIds = alsoIncluded.map((item) => item.id);

    expect(tileIds).not.toContain('video_generation');
    expect(alsoIds).toContain('video_generation');
    expect(alsoIds).toContain('agi_work');
    expect(tiles.find((tile) => tile.id === 'scheduled_tasks')?.description).toBe(
      `Up to ${BILLING_PLAN_PRODUCT_LIMITS.ultra.maxScheduledTasks} scheduled tasks.`,
    );
    expect(tiles.find((tile) => tile.id === 'agi_code')?.description).toBe(
      `Up to ${BILLING_PLAN_PRODUCT_LIMITS.ultra.maxSandboxes} cloud sandboxes.`,
    );
  });

  it.each(SELF_SERVE_PAID_PLAN_TIERS)(
    'keeps every %s tile description to one line of a three-column tile',
    (plan) => {
      for (const release of [COMING_SOON, RELEASED]) {
        for (const tile of planUpgradeHighlights(plan, release).tiles) {
          expect(tile.description?.length ?? 0).toBeLessThanOrEqual(TILE_DESCRIPTION_MAX_CHARS);
        }
      }
    },
  );
});
