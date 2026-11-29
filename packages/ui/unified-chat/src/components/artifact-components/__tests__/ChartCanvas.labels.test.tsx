import { render, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChartRenderSpec } from '@agiworkforce/types';
import { ChartSpecView } from '../ChartSpecView';
import { wrapCategoryLabel } from '../ChartCanvas';
import { chartHoverText } from '../chart-spec';
type RechartsModule = typeof import('recharts');

// A phone-width plot: 6 bars of long names cannot each fit on one line.
const CONTAINER_WIDTH = 358;
const CONTAINER_HEIGHT = 240;

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<RechartsModule>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) =>
      React.cloneElement(children, {
        width: CONTAINER_WIDTH,
        height: CONTAINER_HEIGHT,
      } as Record<string, unknown>),
  };
});

beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  window.matchMedia = ((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

// The J3 chart that lost a label, as the flaw row records it.
const LABELS = [
  'Browser cache',
  'Operating system cache',
  'Recursive resolver (cache hit)',
  'Root nameserver',
  'Top-level domain nameserver',
  'Authoritative nameserver',
];

function barSpec(labels: string[]): ChartRenderSpec {
  return {
    kind: 'bar',
    rows: labels.map((label, index) => ({ label, series_0: (index + 1) * 10 })),
    xKey: 'label',
    series: [{ dataKey: 'series_0', name: 'Milliseconds' }],
    showLegend: false,
    totalRows: labels.length,
    title: 'Lookup time',
  };
}

async function drawn(spec: ChartRenderSpec): Promise<HTMLElement> {
  const { container } = render(
    <ChartSpecView
      spec={spec}
      height={CONTAINER_HEIGHT}
      fallback={null}
      loadingLabel="Drawing"
      resetKey="k"
    />,
  );
  await waitFor(() => expect(container.querySelector('.recharts-wrapper')).not.toBeNull());
  return container as HTMLElement;
}

describe('bar chart category labels', () => {
  it('labels every bar, wrapping or shortening long names and keeping the full name on hover', async () => {
    const container = await drawn(barSpec(LABELS));
    const ticks = Array.from(container.querySelectorAll('[data-chart-category-tick]'));
    expect(ticks).toHaveLength(LABELS.length);
    ticks.forEach((tick, index) => {
      const lines = Array.from(tick.querySelectorAll('tspan')).map(
        (line) => line.textContent ?? '',
      );
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.length).toBeLessThanOrEqual(2);
      const visible = lines.join('');
      const full = tick.querySelector('title')?.textContent ?? visible;
      expect(full).toBe(LABELS[index]);
    });
    const resolver = ticks[2]!;
    expect(resolver.querySelector('text')?.textContent).not.toBe(LABELS[2]);
    expect(resolver.querySelector('title')?.textContent).toBe(LABELS[2]);
  });

  it('leaves thinning to recharts past twelve categories', async () => {
    const many = Array.from({ length: 20 }, (_, index) => `Week ${index + 1}`);
    const container = await drawn(barSpec(many));
    expect(container.querySelectorAll('[data-chart-category-tick]')).toHaveLength(0);
  });
});

describe('wrapCategoryLabel', () => {
  it('keeps a short name whole', () => {
    expect(wrapCategoryLabel('Root server', 13, 2)).toEqual(['Root server']);
  });

  it('wraps on words and ends a name that does not fit with an ellipsis', () => {
    expect(wrapCategoryLabel('Recursive resolver (cache hit)', 13, 2)).toEqual([
      'Recursive',
      'resolver…',
    ]);
    expect(wrapCategoryLabel('Supercalifragilistic', 8, 2)).toEqual(['Superca…']);
  });
});

describe('chartHoverText', () => {
  it('uses the surface formatter when one is given and the locale default otherwise', () => {
    expect(chartHoverText('Year 10', 25484.91835, (value) => value.toFixed(2))).toBe(
      'Year 10: 25484.92',
    );
    expect(chartHoverText('Year 10', 1500)).toBe(`Year 10: ${(1500).toLocaleString()}`);
  });
});
