import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const mockOpenBrowserAsync = jest.fn();
const mockOpenURL = jest.fn();
jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowserAsync(...args),
}));
jest.mock('expo-linking', () => ({ openURL: (...args: unknown[]) => mockOpenURL(...args) }));
jest.mock('@/lib/constants', () => ({
  ...jest.requireActual('@/lib/constants'),
  API_URL: 'http://localhost:3000',
}));

import { isAllowedExternalUrl, openExternalUrl } from '@/lib/safeOpenURL';
import { openWebAccountPage, openWebContentPage, webPageUrl } from '@/src/platform/webContentPage';
import { WEB_SECURITY_PATH } from '@/src/features/settings/account-security/service';
import { subscriptionManagementUrl } from '@/src/features/billing/subscriptionSource';

const mobileRoot = join(__dirname, '..');
const LIVE_SITE = 'https://agiworkforce.com';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (entry === 'node_modules' || entry === '__tests__') return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

beforeEach(() => {
  mockOpenBrowserAsync.mockReset().mockResolvedValue({ type: 'dismiss' });
  mockOpenURL.mockReset().mockResolvedValue(true);
});

describe('a build that talks to another web address', () => {
  it('opens that address and not the live site', async () => {
    await expect(openWebContentPage('/help')).resolves.toBe(true);
    await expect(openWebAccountPage(WEB_SECURITY_PATH)).resolves.toBe(true);
    await expect(openExternalUrl(webPageUrl('/settings/team'))).resolves.toBe(true);

    expect(mockOpenBrowserAsync.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:3000/help?from=mobile',
      'http://localhost:3000/settings/security?from=mobile',
    ]);
    expect(mockOpenURL).toHaveBeenCalledWith('http://localhost:3000/settings/team');
    expect(subscriptionManagementUrl('stripe')).toBe('http://localhost:3000/settings/billing');
  });

  it.each([
    'http://localhost:3001/help',
    'http://localhost/help',
    'https://localhost:3000/help',
    'http://localhost.attacker.example:3000/help',
    'http://user:secret@localhost:3000/help',
    'http://agiworkforce.com/help',
  ])('still refuses %s', (url) => {
    expect(isAllowedExternalUrl(url)).toBe(false);
  });

  it('is the only place that spells the live address', () => {
    const spelled = ['app', 'components', 'hooks', 'lib', 'services', 'src', 'stores']
      .flatMap((root) => sourceFiles(join(mobileRoot, root)))
      .filter((file) => readFileSync(file, 'utf8').split(LIVE_SITE).length > 1)
      .map((file) => relative(mobileRoot, file).split(sep).join('/'));
    expect(spelled).toEqual(['lib/constants.ts']);
  });
});
