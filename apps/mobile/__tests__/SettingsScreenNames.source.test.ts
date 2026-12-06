import { readFileSync } from 'fs';
import { join } from 'path';

import { FEEDBACK_SCREEN_TITLE } from '../src/features/feedback/presentation';
import { DEVICE_INTEGRATIONS_SCREEN_TITLE } from '../src/features/integrations/presentation';
import {
  ACCOUNT_SCREEN_TITLE,
  NOTIFICATIONS_SCREEN_TITLE,
  SECURITY_LOGIN_SCREEN_TITLE,
  SHARED_LINKS_SCREEN_TITLE,
  SUBSCRIPTION_SCREEN_TITLE,
} from '../src/features/settings/screenTitles';
import { NATIVE_PURCHASES_AVAILABLE } from '../src/features/billing/nativePurchaseAvailability';

const ROOT = join(__dirname, '..');
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');

const PAIRS: Array<{
  row: string;
  constant: string;
  value: string;
  screens: Array<{ file: string; usage: string }>;
}> = [
  {
    row: 'Account',
    constant: 'ACCOUNT_SCREEN_TITLE',
    value: ACCOUNT_SCREEN_TITLE,
    screens: [
      {
        file: 'src/features/settings/cloud-account/index.tsx',
        usage: 'title={ACCOUNT_SCREEN_TITLE}',
      },
    ],
  },
  {
    row: NATIVE_PURCHASES_AVAILABLE ? 'Subscription' : 'Plan',
    constant: 'SUBSCRIPTION_SCREEN_TITLE',
    value: SUBSCRIPTION_SCREEN_TITLE,
    screens: [
      {
        file: 'src/features/settings/cloud-billing/index.tsx',
        usage: 'title={SUBSCRIPTION_SCREEN_TITLE}',
      },
      {
        file: 'app/(app)/profile/index.tsx',
        usage: 'label={SUBSCRIPTION_SCREEN_TITLE}',
      },
    ],
  },
  {
    row: 'Shared Links',
    constant: 'SHARED_LINKS_SCREEN_TITLE',
    value: SHARED_LINKS_SCREEN_TITLE,
    screens: [
      { file: 'app/(app)/settings/shared-links.tsx', usage: 'title={SHARED_LINKS_SCREEN_TITLE}' },
    ],
  },
  {
    row: 'Notifications',
    constant: 'NOTIFICATIONS_SCREEN_TITLE',
    value: NOTIFICATIONS_SCREEN_TITLE,
    screens: [
      {
        file: 'src/features/settings/notifications/index.tsx',
        usage: 'title={NOTIFICATIONS_SCREEN_TITLE}',
      },
    ],
  },
  {
    row: 'Security and login',
    constant: 'SECURITY_LOGIN_SCREEN_TITLE',
    value: SECURITY_LOGIN_SCREEN_TITLE,
    screens: [
      {
        file: 'src/features/settings/account-security/index.tsx',
        usage: 'title={SECURITY_LOGIN_SCREEN_TITLE}',
      },
      {
        file: 'app/(app)/profile/index.tsx',
        usage: 'label={SECURITY_LOGIN_SCREEN_TITLE}',
      },
      {
        file: 'src/features/settings/safety-security/index.tsx',
        usage: 'label={SECURITY_LOGIN_SCREEN_TITLE}',
      },
      {
        file: 'src/features/search/mobileDestinations.ts',
        usage: 'title: SECURITY_LOGIN_SCREEN_TITLE,',
      },
    ],
  },
  {
    row: 'Report App Issue',
    constant: 'FEEDBACK_SCREEN_TITLE',
    value: FEEDBACK_SCREEN_TITLE,
    screens: [
      { file: 'src/features/feedback/index.tsx', usage: ': FEEDBACK_SCREEN_TITLE}' },
      { file: 'app/(app)/about.tsx', usage: 'accessibilityLabel={FEEDBACK_SCREEN_TITLE}' },
      { file: 'app/(app)/about.tsx', usage: '{FEEDBACK_SCREEN_TITLE}\n' },
    ],
  },
  {
    row: 'Device Integrations',
    constant: 'DEVICE_INTEGRATIONS_SCREEN_TITLE',
    value: DEVICE_INTEGRATIONS_SCREEN_TITLE,
    screens: [
      {
        file: 'app/(app)/settings/integrations.tsx',
        usage: 'title={DEVICE_INTEGRATIONS_SCREEN_TITLE}',
      },
    ],
  },
];

describe('a settings row and the screen it opens carry one name', () => {
  const settings = read('src/features/settings/index.tsx');

  it.each(PAIRS)('$row is the wording of the row the person tapped', ({ row, value }) => {
    expect(value).toBe(row);
  });

  it.each(PAIRS)('$constant is read by the Settings row', ({ constant }) => {
    expect(settings).toContain(`label: ${constant},`);
  });

  it.each(PAIRS.flatMap((pair) => pair.screens.map((screen) => ({ ...pair, ...screen }))))(
    '$file draws its title from $constant',
    ({ file, row, usage }) => {
      const source = read(file);
      expect(source).toContain(usage);
      expect(source).not.toContain(`title="${row}"`);
    },
  );

  it('keeps every row and screen title free of purchase words', () => {
    for (const { constant, value } of PAIRS) {
      expect(value).not.toMatch(/upgrade|buy|purchase|billing/i);
      if (constant !== 'SUBSCRIPTION_SCREEN_TITLE') expect(value).not.toMatch(/plan/i);
    }
  });

  it('names the plan screen Plan in a build that sells nothing, and Subscription only where it sells', () => {
    const titleWith = (nativePurchases: boolean): string => {
      let title = '';
      jest.isolateModules(() => {
        jest.doMock('../src/features/billing/nativePurchaseAvailability', () => ({
          NATIVE_PURCHASES_AVAILABLE: nativePurchases,
        }));
        title = (
          jest.requireActual('../src/features/settings/screenTitles') as {
            SUBSCRIPTION_SCREEN_TITLE: string;
          }
        ).SUBSCRIPTION_SCREEN_TITLE;
      });
      jest.dontMock('../src/features/billing/nativePurchaseAvailability');
      return title;
    };

    expect(titleWith(false)).toBe('Plan');
    expect(titleWith(true)).toBe('Subscription');
    if (!NATIVE_PURCHASES_AVAILABLE) expect(SUBSCRIPTION_SCREEN_TITLE).toBe('Plan');
  });
});
