import { describe, expect, it } from 'vitest';
import {
  PRODUCT_COPYRIGHT_NAME,
  PRODUCT_NAMES,
  productNameWithArticle,
  type ProductKey,
} from '../product-names';

describe('product name registry', () => {
  it('puts the article that the registry name is spoken with before it', () => {
    for (const product of Object.keys(PRODUCT_NAMES) as ProductKey[]) {
      expect(productNameWithArticle(product)).toMatch(
        new RegExp(`^an? ${PRODUCT_NAMES[product]}$`),
      );
    }
    expect(productNameWithArticle('chat')).toBe('an AGI Chat');
    expect(productNameWithArticle('cli')).toBe(
      ': no signed AGI CLI release yet. Set agiWorkforce.cliPath to one you built from source.',
    );
    expect(productNameWithArticle('agents')).toBe('an Agents');
  });

  it('names every app with the AGI family name in front (D-2026-12-02-15)', () => {
    expect(PRODUCT_NAMES).toMatchObject({
      chat: 'AGI Chat',
      mobile: 'AGI Mobile',
      desktop: 'AGI Desktop',
      cli: 'AGI CLI',
      extension: 'AGI Extension',
      code: 'AGI Code',
    });
    for (const product of Object.keys(PRODUCT_NAMES) as ProductKey[]) {
      if (product === 'agents') continue;
      expect(PRODUCT_NAMES[product].startsWith(`${PRODUCT_COPYRIGHT_NAME} `)).toBe(true);
    }
  });

  it('names no separate product for a task (D-2026-12-24-01)', () => {
    expect(PRODUCT_NAMES).not.toHaveProperty('work');
  });

  it('names the persistent agents surface Agents', () => {
    expect(PRODUCT_NAMES.agents).toBe('Agents');
  });
});
