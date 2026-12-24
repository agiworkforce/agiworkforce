import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SUPPORTED_LANGUAGES } from '@agiworkforce/i18n';
import { describe, expect, it } from 'vitest';
import {
  individualPlanFeatures,
  planTierBody,
  type PricingT,
} from '@/features/billing/lib/plan-card-copy';

const LOCALES_DIR = path.resolve(__dirname, '../../../../../packages/ui/i18n/locales');

// The pricing page's comparison rows for Free. They live in app/pricing/page.tsx, which may
// export only what Next.js allows, so they are named here.
const FREE_COMPARISON_KEYS = ['compareFreeUsage', 'compareModelsFree'] as const;

/**
 * Every pricing key a Free card renders, read by rendering the card with a `t` that records
 * the keys it is asked for, so a key added to the card is covered without editing this list.
 * Count lines (called with `count`) state catalog figures on purpose and are held to the
 * catalog by plan-card-copy.test.ts; keys of another namespace are not pricing copy.
 */
function freeCardKeys(): string[] {
  const keys = new Set<string>();
  const recordingT = ((key: string, options?: { count?: number }) => {
    if (options?.count === undefined && !key.includes(':')) keys.add(key);
    return key;
  }) as unknown as PricingT;
  individualPlanFeatures('free', recordingT, 'summary');
  individualPlanFeatures('free', recordingT, 'detailed');
  planTierBody('free', recordingT);
  return [...keys];
}

// Free is as generous as Premium by the month until 2027-01-01 (D-2026-12-02-05): no Free line calls its
// allowance small or limited, in any language.
const SMALL_OR_LIMITED_CLAIMS = [
  /\bsmall\b|\blimited\b/iu,
  /pequeñ|pequen|limitad/iu,
  /\bklein|begrenzt|beschränkt/iu,
  /\bpetit|limité/iu,
  /piccol|limitat/iu,
  /небольш|маленьк|огранич/iu,
  /少量|少しの|制限/u,
  /소량|적은|제한/u,
  /有限|受限/u,
  /صغير|محدود/u,
  /छोटा|छोटी|थोड़ा|सीमित/u,
];

// Free's models are the plan's everyday models (D-2026-12-01-04), not provider-funded "free
// models", which are a separate offer that is not live.
const FREE_MODEL_CLAIMS = [
  /\bfree models?\b/iu,
  /modelos? gratuitos?/iu,
  /kostenlose[nm]? Modell/iu,
  /modèles? gratuits?/iu,
  /modell[io] gratuit/iu,
  /бесплатн\S* модел/iu,
  /無料モデル/u,
  /무료 모델/u,
  /免费模型/u,
  /نماذج مجانية|نموذج مجاني/u,
  /मुफ़्त मॉडल/u,
];

function pricingBundles(): Array<[string, Record<string, string>]> {
  return readdirSync(LOCALES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry): [string, Record<string, string>] => [
      entry.name,
      JSON.parse(
        readFileSync(path.join(LOCALES_DIR, entry.name, 'pricing.json'), 'utf8'),
      ) as Record<string, string>,
    ]);
}

describe('pricing locale bundles, the Free plan lines', () => {
  const cardKeys = freeCardKeys();
  const freeKeys = [...cardKeys, ...FREE_COMPARISON_KEYS];

  it('reads the Free card keys from the card itself', () => {
    expect(cardKeys).toEqual(
      expect.arrayContaining(['freeTierBody', 'freeFeature1', 'freeFeature2', 'cardFreeChat']),
    );
    expect(cardKeys.length).toBeGreaterThanOrEqual(7);
  });

  it('carries every Free plan line in every supported language', () => {
    const bundles = pricingBundles();
    expect(bundles.map(([locale]) => locale).sort()).toEqual(
      SUPPORTED_LANGUAGES.map((language) => language.code).sort(),
    );
    for (const [locale, bundle] of bundles) {
      for (const key of freeKeys) {
        expect(bundle[key], `${locale}/pricing.json ${key}`).toEqual(expect.any(String));
      }
    }
  });

  it('never calls the Free allowance small or limited, and states no figure for it', () => {
    for (const [locale, bundle] of pricingBundles()) {
      for (const key of freeKeys) {
        const copy = bundle[key] ?? '';
        for (const claim of SMALL_OR_LIMITED_CLAIMS) {
          expect(copy, `${locale}/pricing.json ${key}`).not.toMatch(claim);
        }
        expect(copy, `${locale}/pricing.json ${key}`).not.toMatch(/\p{N}/u);
      }
    }
  });

  it('never sells the Free plan as running on free models', () => {
    for (const [locale, bundle] of pricingBundles()) {
      for (const key of freeKeys) {
        for (const claim of FREE_MODEL_CLAIMS) {
          expect(bundle[key] ?? '', `${locale}/pricing.json ${key}`).not.toMatch(claim);
        }
      }
    }
  });
});
