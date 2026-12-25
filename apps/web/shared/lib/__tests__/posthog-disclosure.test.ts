import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { FIRST_COOKIE_NOTICE_WITH_POSTHOG, POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { isPostHogInCookieNotice } from '@shared/lib/posthog-analytics';

// PostHog may run only under a cookie notice that names it and a recipient list
// that names it too. This holds the switch to what the two pages say.
const APP = path.resolve(__dirname, '../../../app');
const page = (route: string) => readFileSync(path.join(APP, route, 'page.tsx'), 'utf8');

function listedRecipients(): string[] {
  return [...page('subprocessors').matchAll(/\n\s*name:\s*'([^']+)'/g)].map((match) => match[1]!);
}

describe('PostHog disclosure before turn-on', () => {
  it('reads the recipients /subprocessors lists', () => {
    expect(listedRecipients()).toEqual(expect.arrayContaining(['Vercel', 'Google Analytics']));
  });

  it('names a first notice exactly when /cookies and /subprocessors both name PostHog', () => {
    const disclosed = /PostHog/u.test(page('cookies')) && listedRecipients().includes('PostHog');
    expect(FIRST_COOKIE_NOTICE_WITH_POSTHOG !== null).toBe(disclosed);
  });

  it('stays off when the cookie notice moves its date for another reason', () => {
    expect(isPostHogInCookieNotice(null)).toBe(false);
    expect(isPostHogInCookieNotice('9999-01-01')).toBe(false);
    expect(isPostHogInCookieNotice(POLICY_LAST_UPDATED.cookies)).toBe(true);
  });
});
