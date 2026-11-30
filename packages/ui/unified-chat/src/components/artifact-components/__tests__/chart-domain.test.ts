import { describe, expect, it } from 'vitest';
import { barValueAxis, lineChartDomain } from '../chart-domain';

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

  it('fits growth that is a large share of its level, since a line is read by its slope', () => {
    const growth = lineChartDomain(rows([1240, 1310, 1180, 1620, 1890, 2140]), ['value'])!;
    expect(growth.domain[0]).toBeGreaterThan(0);
    expect(growth.domain[0]).toBeLessThanOrEqual(1180);
    const doubled = lineChartDomain(rows([1000, 1300]), ['value'])!;
    expect(doubled.domain[0]).toBeGreaterThan(0);
    expect(doubled.domain[0]).toBeLessThanOrEqual(1000);
  });

  it('fits a series that moves by a small share of its level', () => {
    expect(lineChartDomain(rows([150, 152, 155]), ['value'])!.domain[0]).toBeGreaterThan(100);
  });

  it('never pads non-negative data below zero', () => {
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

describe('barValueAxis', () => {
  const populations = [
    { name: 'India', value: 1463.9 },
    { name: 'China', value: 1416.1 },
    { name: 'United States', value: 347.3 },
    { name: 'Indonesia', value: 285.7 },
    { name: 'Pakistan', value: 255.2 },
  ];

  it('ends on a round tick instead of the data maximum plus padding', () => {
    expect(barValueAxis(populations, ['value'])).toEqual({
      domain: [0, 1600],
      ticks: [0, 400, 800, 1200, 1600],
    });
  });

  it.each([
    [[95], [0, 25, 50, 75, 100]],
    [[9], [0, 4, 8, 12]],
    [[1], [0, 1]],
    [[0.9], [0, 0.25, 0.5, 0.75, 1]],
    [
      [0, 0],
      [0, 1],
    ],
  ])('picks round steps for %j', (values, ticks) => {
    const axis = barValueAxis(
      values.map((value, i) => ({ x: i, value })),
      ['value'],
    )!;
    expect(axis.ticks).toEqual(ticks);
    expect(axis.domain).toEqual([ticks[0], ticks[ticks.length - 1]]);
  });

  it('reaches below zero for negative bars and reads every series', () => {
    const axis = barValueAxis(
      [
        { x: 'a', gain: 30, loss: -12 },
        { x: 'b', gain: 18, loss: -4 },
      ],
      ['gain', 'loss'],
    )!;
    expect(axis.domain[0]).toBeLessThanOrEqual(-12);
    expect(axis.domain[1]).toBeGreaterThanOrEqual(30);
    expect(axis.ticks).toContain(0);
    expect(barValueAxis([{ x: 'a' }], ['value'])).toBeNull();
  });

  it('gives up instead of looping when the nice end overflows', () => {
    expect(barValueAxis([{ x: 'a', value: Number.MAX_VALUE }], ['value'])).toBeNull();
    expect(barValueAxis([{ x: 'a', value: -Number.MAX_VALUE }], ['value'])).toBeNull();
  });
});
