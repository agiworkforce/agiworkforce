import { describe, expect, it } from 'vitest';

import { DEVICE_CLASSES, OPERATING_SYSTEMS } from '@/lib/advisory-dimensions';

import {
  deriveAdvisoryRequestDimensions,
  storedDimensionLabels,
} from './request-context-dimensions';

function from(headers: Record<string, string>, surface: string | null = 'web') {
  const lowered = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return deriveAdvisoryRequestDimensions(
    { get: (name) => lowered.get(name.toLowerCase()) ?? null },
    surface,
  );
}

const UA = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  androidPhone:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  macos:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0',
  chromeos:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
};

describe('deriveAdvisoryRequestDimensions from the User-Agent', () => {
  it.each([
    ['iphone', 'mobile', 'ios'],
    ['ipad', 'tablet', 'ios'],
    ['androidPhone', 'mobile', 'android'],
    ['androidTablet', 'tablet', 'android'],
    ['windows', 'desktop', 'windows'],
    ['macos', 'desktop', 'macos'],
    ['linux', 'desktop', 'linux'],
    ['chromeos', 'desktop', 'chromeos'],
  ] as const)('reads %s as %s on %s', (name, deviceClass, os) => {
    expect(from({ 'User-Agent': UA[name] })).toEqual({
      surface: 'web',
      deviceClass,
      os,
      osFamilyOnly: true,
      source: 'user_agent',
    });
  });

  it('keeps the surface it was handed and never derives one', () => {
    expect(from({ 'User-Agent': UA.windows }, 'desktop').surface).toBe('desktop');
    expect(from({ 'User-Agent': UA.windows }, null).surface).toBeNull();
  });

  it('reads an iPad that asked for the desktop site as a Mac, a known limit of the signal', () => {
    expect(from({ 'User-Agent': UA.macos })).toMatchObject({ deviceClass: 'desktop', os: 'macos' });
  });
});

describe('deriveAdvisoryRequestDimensions from client hints', () => {
  it('prefers the hints over the User-Agent', () => {
    expect(
      from({
        'Sec-CH-UA-Platform': '"Windows"',
        'Sec-CH-UA-Mobile': '?0',
        'User-Agent': UA.macos,
      }),
    ).toMatchObject({ deviceClass: 'desktop', os: 'windows', source: 'client_hint' });
  });

  it('reads a mobile hint as mobile, and Android without it as a tablet', () => {
    expect(from({ 'Sec-CH-UA-Platform': '"Android"', 'Sec-CH-UA-Mobile': '?1' })).toMatchObject({
      deviceClass: 'mobile',
      os: 'android',
    });
    expect(from({ 'Sec-CH-UA-Platform': '"Android"', 'Sec-CH-UA-Mobile': '?0' })).toMatchObject({
      deviceClass: 'tablet',
      os: 'android',
    });
  });

  it.each([
    ['"macOS"', 'macos'],
    ['"Linux"', 'linux'],
    ['"Chrome OS"', 'chromeos'],
    ['"Chromium OS"', 'chromeos'],
    ['"iOS"', 'ios'],
  ] as const)('maps the platform %s to %s', (platform, os) => {
    expect(from({ 'Sec-CH-UA-Platform': platform, 'Sec-CH-UA-Mobile': '?0' }).os).toBe(os);
  });

  it('falls back to the User-Agent when the hint says Unknown or is not a platform', () => {
    expect(from({ 'Sec-CH-UA-Platform': '"Unknown"', 'User-Agent': UA.linux })).toMatchObject({
      os: 'linux',
      source: 'user_agent',
    });
    expect(from({ 'Sec-CH-UA-Platform': 'Plan 9', 'User-Agent': UA.windows }).os).toBe('windows');
  });

  it('reads a hinted desktop with no mobile hint as a desktop', () => {
    expect(from({ 'Sec-CH-UA-Platform': '"macOS"' })).toMatchObject({ deviceClass: 'desktop' });
  });
});

describe('deriveAdvisoryRequestDimensions when nothing can be told', () => {
  it('answers unknown for no headers and for an unrecognised agent', () => {
    const silent: Record<string, string>[] = [
      {},
      { 'User-Agent': '' },
      { 'User-Agent': 'okhttp/4.12.0' },
    ];
    for (const headers of silent) {
      expect(from(headers)).toEqual({
        surface: 'web',
        deviceClass: 'unknown',
        os: 'unknown',
        osFamilyOnly: true,
        source: 'unknown',
      });
    }
  });

  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0)',
    'curl/8.4.0',
    'python-requests/2.31.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/124.0.0.0 Safari/537.36',
  ])('does not call an automated client a desktop: %s', (agent) => {
    expect(from({ 'User-Agent': agent })).toMatchObject({
      deviceClass: 'unknown',
      os: 'unknown',
      source: 'unknown',
    });
  });

  it('does not let hints rescue an automated client', () => {
    expect(from({ 'User-Agent': 'curl/8.4.0', 'Sec-CH-UA-Platform': '"Windows"' }).os).toBe(
      'unknown',
    );
  });

  it('bounds the work for an oversized header and reads only its head', () => {
    const long = `${UA.windows}${' '.repeat(100_000)}iPhone`;
    expect(from({ 'User-Agent': long })).toMatchObject({ os: 'windows' });
    const huge = 'x'.repeat(5_000_000);
    const started = Date.now();
    expect(from({ 'User-Agent': huge })).toMatchObject({ os: 'unknown' });
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('returns only the coarse vocabulary, with no version or model in any field', () => {
    for (const agent of Object.values(UA)) {
      const result = from({ 'User-Agent': agent });
      expect(DEVICE_CLASSES).toContain(result.deviceClass);
      expect(OPERATING_SYSTEMS).toContain(result.os);
      expect(Object.keys(result).sort()).toEqual(
        ['deviceClass', 'os', 'osFamilyOnly', 'source', 'surface'].sort(),
      );
      expect(JSON.stringify(result)).not.toMatch(/\d{2}[._]\d|Pixel|SM-|Intel|x86/);
    }
  });
});

describe('storedDimensionLabels', () => {
  it('stores null for unknown and for a missing derivation', () => {
    expect(storedDimensionLabels(undefined)).toEqual({ deviceClass: null, os: null });
    expect(storedDimensionLabels(from({}))).toEqual({ deviceClass: null, os: null });
    expect(storedDimensionLabels(from({ 'User-Agent': UA.ipad }))).toEqual({
      deviceClass: 'tablet',
      os: 'ios',
    });
  });
});
