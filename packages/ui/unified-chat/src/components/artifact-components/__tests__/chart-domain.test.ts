import { describe, expect, it } from 'vitest';
import { lineChartDomain } from '../chart-domain';

const rows = (values: number[]) => values.map((v, i) => ({ x: i, value: v }));

describe('lineChartDomain', () => {
  it('fits an exchange rate instead of starting at zero', () => {
    const result = lineChartDomain(rows([0.888, 0.897, 0.914, 0.911]), ['value'])!;
    expect(result.domain[0]).toBeGreaterThan(0.8);
    expect(result.domain[1]).toBeLessThan(1);
    expect(result.allowDecimals).toBe(true);
  });

  it('fits temperatures', () => {
    const result = lineChartDomain(rows([38, 41, 44, 43]), ['value'])!;
    expect(result.domain[0]).toBeGreaterThanOrEqual(30);
    expect(result.domain[0]).toBeLessThanOrEqual(38);
    expect(result.domain[1]).toBeGreaterThanOrEqual(44);
    expect(result.domain[1]).toBeLessThanOrEqual(50);
  });

  it('keeps zero for data that starts near it', () => {
    expect(lineChartDomain(rows([2, 40, 90]), ['value'])!.domain[0]).toBe(0);
  });

  it('handles negatives and flat series', () => {
    const negative = lineChartDomain(rows([-5, -2, 3]), ['value'])!;
    expect(negative.domain[0]).toBeLessThan(-5);
    const flat = lineChartDomain(rows([150, 150]), ['value'])!;
    expect(flat.domain[0]).toBeLessThan(150);
    expect(flat.domain[1]).toBeGreaterThan(150);
  });

  it('reads every series and ignores non-numbers', () => {
    const result = lineChartDomain(
      [
        { x: 'a', high: 45, low: 40 },
        { x: 'b', high: 44, low: 33, note: 'n' },
      ],
      ['high', 'low'],
    )!;
    expect(result.domain[0]).toBeLessThanOrEqual(33);
    expect(result.domain[1]).toBeGreaterThanOrEqual(45);
    expect(lineChartDomain([{ x: 'a' }], ['value'])).toBeNull();
  });
});
