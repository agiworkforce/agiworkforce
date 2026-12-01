import { describe, expect, it } from 'vitest';
import { chartFileName } from '../ChartControls';

describe('chartFileName', () => {
  it('slugs the chart name and keeps the extension', () => {
    expect(chartFileName('Q3 Revenue, by Region!')).toBe('q3-revenue-by-region.png');
    expect(chartFileName('  --Sales--  ', 'csv')).toBe('sales.csv');
    expect(chartFileName('Año 2024')).toBe('a-o-2024.png');
  });

  it('falls back to a plain name when nothing in the title can be used', () => {
    expect(chartFileName('')).toBe('chart.png');
    expect(chartFileName('---   !!!', 'csv')).toBe('chart.csv');
  });

  it('names a file from a very long title without slowing down', () => {
    const titles = [
      '-'.repeat(300_000) + '!',
      ' -'.repeat(150_000) + 'x',
      'a' + '-'.repeat(300_000) + '!',
    ];
    for (const title of titles) {
      const started = performance.now();
      chartFileName(title);
      expect(performance.now() - started).toBeLessThan(1000);
    }
    expect(chartFileName('-'.repeat(300_000) + 'z-')).toBe('z.png');
  });
});
