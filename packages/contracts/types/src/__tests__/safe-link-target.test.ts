import { describe, expect, it } from 'vitest';

import { inAppPath, isInAppPath, safeLinkTarget, stripTrackingParams } from '../safe-link-target';

const PAGE_ORIGIN = 'https://app.test';

const LEAVES_THE_APP: ReadonlyArray<readonly [string, string]> = [
  ['protocol-relative', '//evil.example/x'],
  ['backslash', '/\\evil.example/x'],
  ['leading backslashes', '\\\\evil.example/x'],
  ['leading space before //host', ' //evil.example/x'],
  ['leading NUL before //host', '\u0000//evil.example/x'],
  ['tab after the first slash', '/\t/evil.example/x'],
  ['newline after the first slash', '/\n/evil.example/x'],
  ['CR LF after the first slash', '/\r\n/evil.example/x'],
  ['sentinel host, protocol-relative', '//in-app.invalid/x'],
  ['sentinel host, backslash', '/\\in-app.invalid/x'],
  ['sentinel host, tab', '/\t/in-app.invalid/x'],
  ['sentinel host with a user', '//user@in-app.invalid/x'],
  ['sentinel host with credentials', '//u:p@in-app.invalid/x'],
  ['javascript:', 'javascript:alert(1)'],
  ['javascript: in mixed case', 'JaVaScRiPt:alert(1)'],
  ['javascript: with an embedded tab', 'java\tscript:alert(1)'],
  ['javascript: after a space', ' javascript:alert(1)'],
  ['javascript: after a NUL', '\u0000javascript:alert(1)'],
  ['data:', 'data:text/html,<script>alert(1)</script>'],
  ['vbscript:', 'vbscript:msgbox(1)'],
  ['file:', 'file:///etc/passwd'],
  ['chrome-extension:', 'chrome-extension://abcdefghijklmnop/x'],
  ['tauri:', 'tauri://localhost/x'],
  ['asset:', 'asset://localhost/x'],
  ['host-less', 'evil.example/x'],
  ['blob: of another origin', 'blob:https://evil.example/0b9d4b5e'],
  ['blob: with an opaque origin', 'blob:null/0b9d4b5e'],
  ['blob: with credentials naming the page', 'blob:https://app.test@evil.example/0b9d4b5e'],
  ['empty', ''],
  ['dot segment before //host', '/.//evil.example'],
  ['double-dot segment before //host', '/..//evil.example'],
  ['dot segment before a backslash host', '/./\\evil.example'],
  ['encoded dot segment before //host', '/%2e//evil.example'],
  ['encoded double-dot segment before //host', '/%2E%2E//evil.example'],
  ['NUL inside the path', '/a\u0000b'],
  ['unit separator inside the path', '/a\u001fb'],
  ['DEL inside the path', '/a\u007fb'],
  ['vertical tab after the slash', '/\v/evil.example'],
  ['form feed after the slash', '/\f/evil.example'],
];

const STAYS_ON_THE_APP: ReadonlyArray<readonly [string, string]> = [
  ['root', '/'],
  ['file route with query and fragment', '/api/files/abc?download=1#top'],
  ['encoded slash', '/%2F/evil.example'],
  ['encoded backslash', '/%5Cevil.example'],
  ['division slash', '/∕evil.example'],
  ['fullwidth solidus', '/／evil.example'],
  ['fraction slash', '/⁄evil.example'],
  ['space after the slash', '/ /evil.example'],
  ['dot segment inside the path', '/api/./files/abc'],
  ['double-dot segment inside the path', '/api/x/../files/abc'],
];

describe('inAppPath', () => {
  it.each(LEAVES_THE_APP)('refuses a %s address', (_, raw) => {
    expect(inAppPath(raw)).toBeNull();
  });

  it.each(STAYS_ON_THE_APP)('keeps a %s path on this app', (_, raw) => {
    expect(inAppPath(raw)).toBe(raw);
  });

  it('returns the address the browser will read, without tab, CR, LF or edge spaces', () => {
    expect(inAppPath('  /api/files/abc  ')).toBe('/api/files/abc');
    expect(inAppPath('/api\t/fi\nles/abc')).toBe('/api/files/abc');
  });

  it('refuses absolute addresses, even of http(s)', () => {
    expect(inAppPath('https://example.com/x')).toBeNull();
    expect(inAppPath('https://in-app.invalid/x')).toBeNull();
  });
});

describe('isInAppPath', () => {
  it('accepts only a path that needed no cleaning', () => {
    expect(isInAppPath('/api/files/abc')).toBe(true);
    expect(isInAppPath(' /api/files/abc')).toBe(false);
    expect(isInAppPath('/api\t/files/abc')).toBe(false);
    expect(isInAppPath('//in-app.invalid/x')).toBe(false);
  });
});

describe('safeLinkTarget', () => {
  it.each(LEAVES_THE_APP)('refuses a %s address', (_, raw) => {
    expect(safeLinkTarget(raw, { pageOrigin: PAGE_ORIGIN })).toBeNull();
  });

  it.each(STAYS_ON_THE_APP)('keeps a %s path on this app', (_, raw) => {
    expect(safeLinkTarget(raw)).toBe(raw);
  });

  it('opens absolute http(s) addresses without their tracking parameters', () => {
    expect(safeLinkTarget('https://example.com/x')).toBe('https://example.com/x');
    expect(safeLinkTarget('http://example.com')).toBe('http://example.com');
    expect(safeLinkTarget('https://example.com/x?utm_source=a&b=1')).toBe(
      'https://example.com/x?b=1',
    );
    expect(safeLinkTarget('  https://example.com/a\tb  ')).toBe('https://example.com/ab');
  });

  it('returns an address written in full as written, since a page cannot change where it leads', () => {
    for (const raw of [
      'https://example.com',
      'HTTP://Example.com/A?b=c#d',
      'https://example.com/a%20b?sig=a%20b&x=~',
      'https:///example.com/x',
    ]) {
      expect(safeLinkTarget(raw)).toBe(raw);
      expect(new URL(raw, `${PAGE_ORIGIN}/chat`).href).toBe(new URL(raw).href);
    }
  });

  it('returns the address it checked, so a scheme-relative form cannot land on the page origin', () => {
    const resolvedOnPage = (href: string) => new URL(href, `${PAGE_ORIGIN}/chat`).origin;
    for (const [raw, checked] of [
      ['https:/api/files/x', 'https://api/files/x'],
      ['https:host', 'https://host/'],
      ['HTTPS:/settings/billing', 'https://settings/billing'],
      ['https:\\\\evil.example/x', 'https://evil.example/x'],
      ['https:/evil.example/x?utm_source=a&q=1', 'https://evil.example/x?q=1'],
    ] as const) {
      const target = safeLinkTarget(raw);
      expect(target).toBe(checked);
      expect(resolvedOnPage(target as string)).not.toBe(PAGE_ORIGIN);
    }
  });

  it('treats credentials and the sentinel host in an absolute address as an ordinary http(s) link', () => {
    expect(safeLinkTarget('https://user:pass@evil.example/x')).toBe(
      'https://user:pass@evil.example/x',
    );
    expect(safeLinkTarget('https://in-app.invalid/x')).toBe('https://in-app.invalid/x');
  });

  it('allows a blob: URL only for the page origin the caller passes', () => {
    const blob = `blob:${PAGE_ORIGIN}/0b9d4b5e`;
    expect(safeLinkTarget(blob, { pageOrigin: PAGE_ORIGIN })).toBe(blob);
    expect(safeLinkTarget(blob)).toBeNull();
    expect(safeLinkTarget(blob, { pageOrigin: 'https://other.test' })).toBeNull();
    expect(safeLinkTarget('blob:null/0b9d4b5e', { pageOrigin: 'null' })).toBeNull();
    expect(safeLinkTarget(`BLOB:${PAGE_ORIGIN}/0b9d4b5e`, { pageOrigin: PAGE_ORIGIN })).toBe(
      `BLOB:${PAGE_ORIGIN}/0b9d4b5e`,
    );
    expect(
      safeLinkTarget('BLOB:https://evil.example/0b9d4b5e', { pageOrigin: PAGE_ORIGIN }),
    ).toBeNull();
  });
});

describe('stripTrackingParams', () => {
  it('removes only tracking keys and leaves other addresses as written', () => {
    expect(stripTrackingParams('https://example.com/?gclid=1&fbclid=2&mc_cid=3&q=x')).toBe(
      'https://example.com/?q=x',
    );
    expect(stripTrackingParams('https://example.com/?q=x')).toBe('https://example.com/?q=x');
    expect(stripTrackingParams('/relative')).toBe('/relative');
  });
});
