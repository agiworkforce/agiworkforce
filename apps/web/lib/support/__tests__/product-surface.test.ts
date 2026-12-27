import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import {
  productSurfaceOfDiagnostics,
  productSurfaceOfRequest,
} from '@/lib/support/product-surface';

function request(headers: Record<string, string>): NextRequest {
  return new NextRequest('https://agiworkforce.test/api/support/tickets', { headers });
}

describe('productSurfaceOfDiagnostics', () => {
  it.each([
    ['web', 'Mozilla/5.0', 'web'],
    ['desktop', 'Mozilla/5.0', 'desktop'],
    ['cli', 'macos-aarch64', 'cli'],
    ['extension-chrome', null, 'chrome'],
    ['extension-vscode', null, 'vscode'],
    ['mobile', 'ios 27.1', 'ios'],
    ['mobile', 'iOS 18.2', 'ios'],
    ['mobile', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)', 'ios'],
    ['mobile', 'android 16', 'android'],
    ['mobile', 'Android 15', 'android'],
    ['mobile', null, null],
    ['mobile', 'windows phone', null],
  ] as const)('reads %s on %s as %s', (surface, platform, expected) => {
    expect(productSurfaceOfDiagnostics({ surface, platform })).toBe(expected);
  });

  it('says nothing when no bundle was sent', () => {
    expect(productSurfaceOfDiagnostics(null)).toBeNull();
  });
});

describe('productSurfaceOfRequest', () => {
  it('reads the surface the app names', () => {
    expect(productSurfaceOfRequest(request({ 'x-agi-surface': 'desktop' }))).toBe('desktop');
    expect(productSurfaceOfRequest(request({ 'x-agi-surface': 'web' }))).toBe('web');
  });

  it('tells the two phones apart by their networking stack', () => {
    const ios = {
      'x-agi-surface': 'mobile',
      'user-agent': 'AGI/42 CFNetwork/3860.1 Darwin/27.1.0',
    };
    const android = { 'x-agi-surface': 'mobile', 'user-agent': 'okhttp/5.1.0' };
    expect(productSurfaceOfRequest(request(ios))).toBe('ios');
    expect(productSurfaceOfRequest(request(android))).toBe('android');
  });

  it('never guesses the web for a caller it cannot place', () => {
    expect(productSurfaceOfRequest(request({}))).toBeNull();
    expect(productSurfaceOfRequest(request({ 'x-agi-surface': 'mobile' }))).toBeNull();
    expect(productSurfaceOfRequest(request({ 'x-agi-surface': 'api' }))).toBeNull();
  });
});
