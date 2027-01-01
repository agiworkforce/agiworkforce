import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(__dirname, '../../..', path), 'utf8');

describe('what ends above the cookie notice on a phone', () => {
  it('keeps the support chat field and Send clear of it', () => {
    const css = read('features/support/components/Messenger.module.css');
    const phone = css.slice(css.indexOf('height: var(--msg-viewport-height'));
    expect(phone.slice(0, phone.indexOf('}'))).toMatch(
      /padding-bottom: max\([^;]*var\(--msg-consent\)\)/,
    );
  });

  it('keeps the way in at the foot of the phone menu clear of it', () => {
    const css = read('features/site/components/site-menu.module.css');
    const foot = css.slice(css.indexOf('.foot {'));
    expect(foot.slice(0, foot.indexOf('}'))).toContain('var(--agi-consent-inset');
  });
});
