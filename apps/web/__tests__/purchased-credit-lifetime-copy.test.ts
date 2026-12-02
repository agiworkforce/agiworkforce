import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PURCHASED_CREDIT_EXPIRY_RULES,
  WEB_PURCHASED_CREDIT_EXPIRY_RULE,
} from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

const REPO = join(__dirname, '..', '..', '..');
const read = (path: string) => readFileSync(join(REPO, path), 'utf8');

/**
 * Owner decision 2026-12-02: web packs expire 12 months after purchase (6 in
 * Japan) and store packs never expire. Each surface states it through
 * purchasedCreditLifetimeLine for its own channel, never a copy of the rule.
 */
describe('purchased credit lifetime copy', () => {
  it.each([
    ['apps/web/features/billing/components/TopUpPanel.tsx', 'web'],
    ['apps/desktop/src/features/settings/CreditTopUp.tsx', 'web'],
    ['apps/mobile/src/features/settings/cloud-billing/index.tsx', 'store'],
    ['apps/mobile/src/features/settings/cloud-usage/index.tsx', 'store'],
  ])('%s states its %s channel through the shared line', (path, channel) => {
    const source = read(path);
    expect(source).toContain(`purchasedCreditLifetimeLine('${channel}')`);
    expect(source).not.toMatch(/except where local law requires|as local law requires/);
  });

  it('keeps the help article in step with the rule', () => {
    const article = read('apps/web/content/support/usage-and-credits.md').replace(/\s+/gu, ' ');
    const japan = PURCHASED_CREDIT_EXPIRY_RULES.find((rule) => rule.country === 'JP')!;
    expect(article).toContain(
      `Credits bought on the web expire ${WEB_PURCHASED_CREDIT_EXPIRY_RULE.months} months after purchase, or ${japan.months} months after purchase when bought in Japan`,
    );
    expect(article).toContain(
      `${WEB_PURCHASED_CREDIT_EXPIRY_RULE.reminderDays} days ahead, or ${japan.reminderDays} days ahead`,
    );
    expect(article).toContain("Credits bought in the App Store or Google Play don't expire.");
  });
});
