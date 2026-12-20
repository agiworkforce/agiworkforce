import { describe, expect, it } from 'vitest';
import { isInternalCitationUrl, isSafeCitationUrl } from '../lib/normalize-answer';

describe('isSafeCitationUrl', () => {
  it.each([
    ['/byok', true],
    ['/docs/byok-env#keys', true],
    ['https://agiworkforce.com/help', true],
    ['http://localhost:3000/help', true],
    ['//evil.example/docs', false],
    ['javascript:alert(1)', false],
    ['JaVaScRiPt:alert(1)', false],
    ['data:text/html,<script>', false],
    ['vbscript:msgbox', false],
    ['mailto:someone@example.com', false],
    ['', false],
    ['   ', false],
    ['docs/relative', false],
  ])('%s → %s', (url, expected) => {
    expect(isSafeCitationUrl(url)).toBe(expected);
  });

  it('refuses scheme obfuscation with control and zero-width characters', () => {
    expect(isSafeCitationUrl('java\tscript:alert(1)')).toBe(false);
    expect(isSafeCitationUrl('javascript​:alert(1)')).toBe(false);
    expect(isSafeCitationUrl('/docs‮/evil')).toBe(false);
  });

  it.each([
    ['backslash', '/\\evil.example/docs'],
    ['dot segment before //host', '/.//evil.example/docs'],
    ['encoded dot segment before //host', '/%2e//evil.example/docs'],
  ])('refuses a %s path, which the shared in-app path rule refuses', (_, url) => {
    expect(isSafeCitationUrl(url)).toBe(false);
  });
});

describe('isInternalCitationUrl', () => {
  it('treats a same-site path as internal and a full URL as external', () => {
    expect(isInternalCitationUrl('/help/getting-started')).toBe(true);
    expect(isInternalCitationUrl('https://example.com/a')).toBe(false);
  });
});
