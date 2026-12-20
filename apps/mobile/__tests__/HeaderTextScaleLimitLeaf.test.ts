import { readFileSync } from 'fs';
import { join } from 'path';

import { HEADER_TEXT_SCALE_LIMIT } from '../src/ui/theme/tokens';

const TOKENS_SOURCE = readFileSync(join(__dirname, '../src/ui/theme/tokens.ts'), 'utf8');

describe('the header text cap lives in a leaf module', () => {
  it('keeps the theme tokens free of store and screen imports', () => {
    const imports = TOKENS_SOURCE.match(/from '[^']+'/g) ?? [];

    expect(imports).toEqual(["from '@agiworkforce/design-tokens'"]);
  });

  it('caps header text at twice the base size', () => {
    expect(HEADER_TEXT_SCALE_LIMIT).toBe(2);
  });
});
