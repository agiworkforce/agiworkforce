import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import {
  LAST_COOKIE_NOTICE_WITHOUT_POSTHOG,
  isPostHogInCookieNotice,
} from '@shared/lib/posthog-analytics';

// The PostHog row is held off /subprocessors until the founder re-dates the
// cookie notice, and the turn-on gate reads only the cookies date. This keeps
// that re-date from switching PostHog on while the list still omits it.
const SUBPROCESSORS_PAGE = path.resolve(__dirname, '../../../app/subprocessors/page.tsx');

function listedRecipients(): string[] {
  const source = readFileSync(SUBPROCESSORS_PAGE, 'utf8');
  return [...source.matchAll(/\n\s*name:\s*'([^']+)'/g)].map((match) => match[1]!);
}

describe('PostHog disclosure before turn-on', () => {
  it('reads the recipients /subprocessors lists', () => {
    expect(listedRecipients()).toEqual(expect.arrayContaining(['Vercel', 'Google Analytics']));
  });

  it('cannot turn on before /subprocessors names PostHog under a date after the last notice without it', () => {
    const canTurnOn = isPostHogInCookieNotice();
    const listed = listedRecipients().includes('PostHog');
    const subprocessorsMoved =
      POLICY_LAST_UPDATED.subprocessors > LAST_COOKIE_NOTICE_WITHOUT_POSTHOG;

    expect(
      !canTurnOn || (listed && subprocessorsMoved),
      `POLICY_LAST_UPDATED.cookies is ${POLICY_LAST_UPDATED.cookies}, so PostHog can turn on; /subprocessors must list PostHog (listed: ${listed}) under POLICY_LAST_UPDATED.subprocessors after ${LAST_COOKIE_NOTICE_WITHOUT_POSTHOG} (now ${POLICY_LAST_UPDATED.subprocessors})`,
    ).toBe(true);
  });
});
