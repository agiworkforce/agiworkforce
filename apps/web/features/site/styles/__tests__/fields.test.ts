import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

const WEB_ROOT = resolve(__dirname, '../../../..');

/** Every rule of a sheet for something that has the focus, with the focus itself taken off. */
function focusRules(file: string): { selector: string; body: string }[] {
  const css = readFileSync(join(WEB_ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  return Array.from(css.matchAll(/([^{};]+)\{([^{}]*)\}/gu), ([, selector = '', body = '']) => ({
    selector: selector.replace(/\s+/gu, ' ').trim(),
    body,
  }))
    .filter((rule) => /:focus/u.test(rule.selector) && !/:not\(:focus/u.test(rule.selector))
    .map((rule) => ({
      ...rule,
      selector: rule.selector
        .replace(/:is\(:focus, :focus-visible\)/gu, '')
        .replace(/:focus(?:-visible|-within)?/gu, ''),
    }));
}

describe('a field of the site that is typed in', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each([
    '<input type="text" />',
    '<input type="email" />',
    '<textarea></textarea>',
    '<select></select>',
  ])('takes no edge of the app beside its own: %s', (field) => {
    document.body.innerHTML = `${field}<div data-site="page"><main>${field}</main></div>`;
    const [ofTheApp, ofTheSite] = document.querySelectorAll('input, textarea, select');
    const edges = focusRules('app/globals.css').filter((rule) =>
      /box-shadow:\s*(?!none)|outline:\s*(?!none|0)/u.test(rule.body),
    );
    // A rule for every element, such as the one for high contrast, is no edge of a field.
    const reaching = (element?: Element) =>
      edges.filter(
        (rule) => !/^(?::where\()?\*/u.test(rule.selector) && element?.matches(rule.selector),
      );

    expect(reaching(ofTheApp).length).toBeGreaterThan(0);
    expect(reaching(ofTheSite).map((rule) => rule.selector)).toEqual([]);
  });

  it('takes no ring, which stays for what is pressed', () => {
    document.body.innerHTML =
      '<div data-site="page"><input type="search" /><textarea></textarea><button></button><input type="checkbox" /></div>';
    const quiet = focusRules('features/site/styles/base.css').filter(
      (rule) => /textarea/u.test(rule.selector) && /outline: 0;/u.test(rule.body),
    );

    expect(quiet).toHaveLength(1);
    expect(
      [...document.querySelectorAll('input, textarea, button')].map((element) =>
        element.matches(quiet[0]!.selector),
      ),
    ).toEqual([true, true, false, false]);
  });
});
