import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const css = readFileSync(path.join(__dirname, '..', 'surfaces.css'), 'utf8');

describe('a segmented control on a narrow screen', () => {
  it('scrolls inside its limit, as a fieldset too', () => {
    const rule = /\[data-site\] \.s-seg \{([^}]*)\}/u.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/min-inline-size: 0;/u);
    expect(rule).toMatch(/max-inline-size: 100%;/u);
    expect(rule).toMatch(/overflow-x: auto;/u);
  });
});
