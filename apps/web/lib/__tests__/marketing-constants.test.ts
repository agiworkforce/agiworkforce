import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getBillingPlanPricing,
  managedUsageComparisonLabel,
  modelsCatalogJson,
} from '@agiworkforce/types';
import {
  AVAILABLE_NOW_LABEL,
  CATALOG_AS_OF,
  CLI_LOCAL_RUNTIMES,
  COMING_SOON_LABEL,
  LAUNCH,
  MARKETING,
  MARKETING_FEATURE_MATRIX,
  POSITIONING,
  SURFACE_STATUS,
} from '../marketing-constants';

const repoRoot = resolve(import.meta.dirname, '../../../..');

const PLAN_LABEL = {
  premium: getBillingPlanPricing('premium').label,
  max: getBillingPlanPricing('max').label,
  ultra: getBillingPlanPricing('ultra').label,
  team: getBillingPlanPricing('team').label,
} as const;

describe('marketing plan matrix', () => {
  it('uses the founder-approved shared catalog labels and prices', () => {
    expect(MARKETING_FEATURE_MATRIX.team).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ planId: 'premium', label: PLAN_LABEL.premium, price: '$20/mo' }),
        expect.objectContaining({ planId: 'max', label: PLAN_LABEL.max, price: '$100/mo' }),
        expect.objectContaining({
          planId: 'ultra',
          label: PLAN_LABEL.ultra,
          price: '$200/mo',
          usageCapacity: managedUsageComparisonLabel('ultra', 'premium', PLAN_LABEL.premium),
        }),
        expect.objectContaining({
          planId: 'team',
          label: PLAN_LABEL.team,
          price: '$25/seat/mo',
          billingInterval: 'Self-serve monthly; annual only where checkout offers it',
          usageCapacity: `${managedUsageComparisonLabel('team', 'premium', PLAN_LABEL.premium)} for every seat`,
        }),
      ]),
    );
  });

  it('does not expose a retired Hobby plan or the retired Max 20x name', () => {
    const serialized = JSON.stringify(MARKETING_FEATURE_MATRIX);
    expect(serialized).not.toMatch(/hobby/i);
    expect(serialized).not.toMatch(/max 15x/i);
  });

  /**
   * Enterprise shares the same managed pool as every other plan, with
   * `unlimited: true` rather than anything reserved for it. The matrix held
   * "Dedicated capacity, SLA-backed" long after the locale bundles and
   * /contact-sales were corrected, surviving because only the `individual`
   * slice is rendered. An unrendered claim is still a claim waiting to be
   * rendered.
   */
  it('promises no plan a capacity reservation that does not exist', () => {
    const serialized = JSON.stringify(MARKETING_FEATURE_MATRIX);
    expect(serialized).not.toMatch(/dedicated capacity/i);
    expect(serialized).not.toMatch(/reserved capacity/i);
  });

  it('publishes no unlimited or uncapped usage claim', () => {
    expect(JSON.stringify(MARKETING_FEATURE_MATRIX)).not.toMatch(/unlimited|uncapped/i);
  });
});

describe('the Free plan in the route boundary', () => {
  it('says AGI chooses the default model and the person may pick another, as /privacy does', () => {
    expect(POSITIONING.routeBoundary).toContain(
      'On the Free plan, AGI chooses the default model and you may pick another model the plan includes, within a usage allowance.',
    );
  });

  it('neither sizes the Free allowance nor says paid plans hold more capacity', () => {
    expect(POSITIONING.routeBoundary).not.toMatch(
      /automatically selected model|small usage allowance|more capacity/iu,
    );
  });
});

describe('launch messaging', () => {
  it('carries no calendar date', () => {
    const serialized = JSON.stringify(LAUNCH);
    expect(serialized).not.toMatch(
      /january|february|march|april|may|june|july|august|september|october|november|december/i,
    );
    expect(serialized).not.toMatch(/\b20\d{2}\b/);
    expect(serialized).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('still provides the labels the marketing pages render', () => {
    expect(LAUNCH.publicLabel).toBeTruthy();
    expect(LAUNCH.shortLabel).toBeTruthy();
    expect(LAUNCH.ctaLabel).toBeTruthy();
  });
});

describe('model and provider counts', () => {
  it('derives the model count from the canonical catalog', () => {
    expect(MARKETING.models.count).toBe(Object.keys(modelsCatalogJson.models).length);
    expect(MARKETING.models.display).toBe(String(MARKETING.models.count));
  });

  it('derives the provider count from the canonical catalog', () => {
    expect(MARKETING.providers.count).toBe(Object.keys(modelsCatalogJson.providers).length);
  });

  it('prints the provider count exactly, with no floor', () => {
    expect(MARKETING.providers.display).toBe(String(MARKETING.providers.count));
    expect(MARKETING.providers.display).toMatch(/^\d+$/);
  });

  it('prints the model count exactly, with no floor', () => {
    expect(MARKETING.models.display).toMatch(/^\d+$/);
    expect(MARKETING.models.display).toBe(String(Object.keys(modelsCatalogJson.models).length));
  });

  it('dates the catalog from its own lastUpdated stamp', () => {
    expect(CATALOG_AS_OF).toBe(modelsCatalogJson.lastUpdated);
    expect(CATALOG_AS_OF).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('derives the two CLI local-runtime labels from the catalog', () => {
    expect(CLI_LOCAL_RUNTIMES.names).toEqual(['Ollama', 'LM Studio']);
    expect(CLI_LOCAL_RUNTIMES.label).toBe('Ollama and LM Studio');
    for (const providerId of ['ollama', 'lmstudio'] as const) {
      expect(modelsCatalogJson.providers[providerId].label).toContain('(Local)');
    }
  });
});

describe('surface availability', () => {
  it('does not mark every surface as unreleased', () => {
    const statuses = Object.values(SURFACE_STATUS);
    expect(statuses.every((status) => status === COMING_SOON_LABEL)).toBe(false);
  });

  it('states the web surface as available and the unpublished desktop as coming soon', () => {
    expect(SURFACE_STATUS.web).not.toBe(COMING_SOON_LABEL);
    expect(SURFACE_STATUS.desktop).toBe(COMING_SOON_LABEL);
  });

  // `publish = false` in apps/cli/Cargo.toml keeps the crate off crates.io. It
  // says nothing about whether the CLI is downloadable. What /download offers is
  // signed GitHub release archives under the `v-cli-` tag, resolved at request
  // time by lib/releases/github-cli-releases.ts, and none has been published, so
  // the CLI stays unreleased until the first signed release ships.
  it('marks the CLI released, read from signed v-cli- releases (D-2026-12-01-11)', () => {
    const releases = readFileSync(
      resolve(repoRoot, 'apps/web/lib/releases/github-cli-releases.ts'),
      'utf8',
    );

    expect(releases).toContain("CLI_RELEASE_TAG_PREFIX = 'v-cli-'");
    expect(SURFACE_STATUS.cli).toBe(AVAILABLE_NOW_LABEL);
  });

  it('pins no CLI version in the registry, because the release endpoint owns it', () => {
    expect(SURFACE_STATUS.cli).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it('marks the published Chrome and VS Code extensions available and keeps Mobile coming soon', () => {
    expect(SURFACE_STATUS.mobile).toBe(COMING_SOON_LABEL);
    expect(SURFACE_STATUS.vscode).toBe(AVAILABLE_NOW_LABEL);
    expect(SURFACE_STATUS.chrome).toBe(AVAILABLE_NOW_LABEL);
  });

  it('covers all six surfaces', () => {
    expect(Object.keys(SURFACE_STATUS)).toHaveLength(MARKETING.surfaces.count);
  });
});
