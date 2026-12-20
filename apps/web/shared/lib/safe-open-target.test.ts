import { describe, expect, it } from 'vitest';

import { safeOpenTarget } from './safe-open-target';

describe('safeOpenTarget', () => {
  it.each([
    ['tab after the first slash', '/\t/evil.example/x'],
    ['newline after the first slash', '/\n/evil.example/x'],
    ['CR LF after the first slash', '/\r\n/evil.example/x'],
    ['protocol-relative', '//evil.example/x'],
    ['backslash', '/\\evil.example/x'],
    ['sentinel host', '//in-app.invalid/x'],
    ['javascript:', 'javascript:alert(1)'],
    ['blob:', 'blob:https://evil.example/0b9d4b5e'],
  ])('opens nothing for a %s address', (_, raw) => {
    expect(safeOpenTarget(raw)).toBeNull();
  });

  it('opens a path of this app and an http(s) address without tracking parameters', () => {
    expect(safeOpenTarget(' /chat/abc ')).toBe('/chat/abc');
    expect(safeOpenTarget('https://example.com/x?utm_source=a')).toBe('https://example.com/x');
  });
});
