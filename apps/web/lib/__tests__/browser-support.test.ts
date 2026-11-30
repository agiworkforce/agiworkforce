import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { BROWSER_SUPPORT_SCRIPT, UNSUPPORTED_BROWSER_NOTICE_ID } from '@/lib/browser-support';

function runSupportScript(): void {
  // llm-guardrail-allow: runs the constant script the layout inlines, as the browser does.
  new Function(BROWSER_SUPPORT_SCRIPT)();
}

function mountNotice(): HTMLElement {
  const notice = document.createElement('div');
  notice.id = UNSUPPORTED_BROWSER_NOTICE_ID;
  notice.hidden = true;
  document.body.append(notice);
  return notice;
}

describe('unsupported browser notice', () => {
  const original = window.structuredClone;

  afterEach(() => {
    window.structuredClone = original;
    document.getElementById(UNSUPPORTED_BROWSER_NOTICE_ID)?.remove();
  });

  it('ships in the layout hidden and with no alert role', () => {
    const layout = readFileSync(join(__dirname, '../../app/layout.tsx'), 'utf8');
    const notice = layout.slice(layout.indexOf('id={UNSUPPORTED_BROWSER_NOTICE_ID}'));
    expect(notice.slice(0, notice.indexOf('>'))).not.toContain('role=');
  });

  it('stays silent in a current browser', () => {
    const notice = mountNotice();
    runSupportScript();
    expect(notice.hidden).toBe(true);
    expect(notice.getAttribute('role')).toBeNull();
  });

  it('shows the notice as an alert in a browser that lacks a required feature', () => {
    const notice = mountNotice();
    (window as { structuredClone?: unknown }).structuredClone = undefined;
    runSupportScript();
    expect(notice.hidden).toBe(false);
    expect(notice.getAttribute('role')).toBe('alert');
  });
});
