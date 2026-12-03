import { describe, expect, it } from 'vitest';
import { formatAmount, parseAmount, recipeBaseServings, scaleIngredient } from '../recipe-scaling';

describe('recipe scaling', () => {
  it('reads kitchen amounts', () => {
    expect(parseAmount('½')).toBe(0.5);
    expect(parseAmount('1½')).toBe(1.5);
    expect(parseAmount('1 1/2')).toBe(1.5);
    expect(parseAmount('3/4')).toBe(0.75);
    expect(parseAmount('2.5')).toBe(2.5);
  });

  it('writes kitchen amounts', () => {
    expect(formatAmount(1)).toBe('1');
    expect(formatAmount(1.5)).toBe('1½');
    expect(formatAmount(0.25)).toBe('¼');
    expect(formatAmount(2 / 3)).toBe('⅔');
    expect(formatAmount(1 + 1 / 3)).toBe('1⅓');
    expect(formatAmount(12.4)).toBe('12');
  });

  it('doubles the leading amount and the metric amount in brackets', () => {
    expect(scaleIngredient('½ cup (113 g) unsalted butter, melted', 2)).toBe(
      '1 cup (226 g) unsalted butter, melted',
    );
    expect(scaleIngredient('1½ cups (180 g) all-purpose flour', 2)).toBe(
      '3 cups (360 g) all-purpose flour',
    );
    expect(scaleIngredient('¾ cup (130 g) chocolate chips', 0.5)).toBe(
      '⅜ cup (65 g) chocolate chips',
    );
    expect(scaleIngredient('2–3 cloves garlic', 2)).toBe('4–6 cloves garlic');
  });

  it('leaves lines without an amount alone', () => {
    expect(scaleIngredient('Salt to taste', 3)).toBe('Salt to taste');
    expect(scaleIngredient('1 large egg', 1)).toBe('1 large egg');
  });

  it('finds the base servings', () => {
    expect(recipeBaseServings('4 servings')).toBe(4);
    expect(recipeBaseServings('', 'Chocolate Chip Cookies (Makes 12)')).toBe(12);
    expect(recipeBaseServings('', 'Pancakes')).toBeNull();
    expect(recipeBaseServings('', 'Cookies\n\nMakes 12 cookies with crisp edges.')).toBe(12);
    expect(recipeBaseServings('', '**Yield:** about 24')).toBe(24);
    expect(recipeBaseServings('', 'Serves: 4')).toBe(4);
    expect(recipeBaseServings('', 'Makes roughly 8')).toBe(8);
    expect(recipeBaseServings('', 'Yields   *about*  6 loaves')).toBeNull();
    expect(recipeBaseServings('', 'Serves: approximately12')).toBe(12);
  });

  it('reads base servings from long unfinished text without slowing down', () => {
    const inputs = [
      `makes${' '.repeat(200_000)}x`,
      `makes ${' :'.repeat(100_000)}x`,
      `${'makes '.repeat(40_000)}x`,
      `makes about${' '.repeat(200_000)}x`,
    ];
    for (const text of inputs) {
      const started = performance.now();
      expect(recipeBaseServings('', text)).toBeNull();
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });
});
