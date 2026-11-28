import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ChartArtifact } from '../ChartArtifact';
import { chartSeriesPalette, formatChartTick } from '../chart-spec';
import type { Artifact } from '../../../lib/types';
type ScanModule0 = typeof import('recharts');

const CONTAINER_WIDTH = 480;
const CONTAINER_HEIGHT = 320;

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) =>
      React.cloneElement(children, {
        width: CONTAINER_WIDTH,
        height: CONTAINER_HEIGHT,
      } as Record<string, unknown>),
  };
});

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  // Reduced motion keeps recharts from deferring its shapes to animation frames,
  // so the drawn output is assertable once the lazy canvas has resolved.
  window.matchMedia = ((query: string) => ({
    matches: query === REDUCED_MOTION_QUERY,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

function chartArtifact(content: string): Artifact {
  return { id: 'chart-draw', type: 'chart', title: 'Revenue', content };
}

const twoSeries = JSON.stringify({
  type: 'bar',
  xKey: 'month',
  x_axis: { label: 'Month' },
  y_axis: { label: 'USD' },
  showLegend: true,
  series: [{ dataKey: 'revenue', name: 'Revenue' }, { dataKey: 'cost' }],
  data: [
    { month: 'Jan', revenue: 10, cost: 4 },
    { month: 'Feb', revenue: 20, cost: 9 },
  ],
});

async function drawn(content: string, isDark: boolean): Promise<HTMLElement> {
  const { container } = render(<ChartArtifact artifact={chartArtifact(content)} isDark={isDark} />);
  await waitFor(() => expect(container.querySelector('.recharts-wrapper')).not.toBeNull());
  return container as HTMLElement;
}

describe('ChartArtifact drawing', () => {
  it('draws a bar per series per point, coloured from the light token ramp', async () => {
    const container = await drawn(twoSeries, false);

    const bars = container.querySelectorAll('.recharts-bar-rectangle');
    expect(bars.length).toBe(4);

    const [first, second] = chartSeriesPalette('light');
    const fills = new Set(
      Array.from(container.querySelectorAll('.recharts-bar-rectangle path')).map((el) =>
        el.getAttribute('fill'),
      ),
    );
    expect(fills.has(first!)).toBe(true);
    expect(fills.has(second!)).toBe(true);
  });

  it('uses the dark ramp when the host says the theme is dark', async () => {
    const container = await drawn(twoSeries, true);

    const [first] = chartSeriesPalette('dark');
    const fills = Array.from(container.querySelectorAll('.recharts-bar-rectangle path')).map((el) =>
      el.getAttribute('fill'),
    );
    expect(fills).toContain(first!);
  });

  it('labels the axis and legend from the spec', async () => {
    const container = await drawn(twoSeries, false);
    const canvas = container.querySelector<HTMLElement>('.recharts-wrapper');
    if (!canvas) throw new Error('Chart canvas missing');

    expect(await within(canvas).findByText('Jan')).toBeDefined();
    expect(within(canvas).getByText('Revenue')).toBeDefined();
    expect(within(canvas).getByText('cost')).toBeDefined();
    expect(within(canvas).getByText('Month')).toBeDefined();
    expect(within(canvas).queryByText('USD')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeDefined();
    expect(screen.getByTestId('chart-axis-title').textContent).toBe('USD');
  });

  it('exposes every plotted series value in its semantic data table', async () => {
    await drawn(twoSeries, false);
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    const table = screen.getByRole('table', { name: 'Revenue data' });
    expect(
      within(table)
        .getAllByRole('row')
        .map((row) => row.textContent),
    ).toEqual(['MonthRevenuecost', 'Jan104', 'Feb209']);
  });

  it('draws round compact ticks, a horizontal axis title and rounded bars', async () => {
    const container = await drawn(
      JSON.stringify({
        type: 'bar',
        title: 'Top 5 most populous countries',
        y_axis: { label: 'Population (millions)' },
        data: [
          { name: 'India', value: 1463.9 },
          { name: 'China', value: 1416.1 },
          { name: 'United States', value: 347.3 },
          { name: 'Indonesia', value: 285.7 },
          { name: 'Pakistan', value: 255.2 },
        ],
      }),
      false,
    );
    const svg = container.querySelector('.recharts-wrapper svg');
    if (!svg) throw new Error('Chart svg missing');

    const ticks = Array.from(svg.querySelectorAll('.recharts-cartesian-axis-tick-value')).map(
      (el) => el.textContent,
    );
    expect(ticks).toEqual([
      'India',
      'China',
      'United States',
      'Indonesia',
      'Pakistan',
      ...[0, 400, 800, 1200, 1600].map((value) => formatChartTick(value)),
    ]);

    expect(svg.querySelector('text[transform*="rotate"]')).toBeNull();
    expect(within(svg as unknown as HTMLElement).queryByText('Population (millions)')).toBeNull();
    expect(screen.getByTestId('chart-axis-title').textContent).toBe('Population (millions)');

    const barPaths = Array.from(container.querySelectorAll('.recharts-bar-rectangle path'));
    expect(barPaths).toHaveLength(5);
    for (const path of barPaths) expect(path.getAttribute('d')).toMatch(/A/);
  });

  it('keeps every value tick distinct on a line that moves in a narrow band', async () => {
    const container = await drawn(
      JSON.stringify({
        type: 'line',
        data: [
          { name: 'Mon', value: 12010 },
          { name: 'Tue', value: 12040 },
          { name: 'Wed', value: 12090 },
        ],
      }),
      false,
    );

    const labels = new Set(['Mon', 'Tue', 'Wed']);
    const valueTicks = Array.from(container.querySelectorAll('.recharts-cartesian-axis-tick-value'))
      .map((el) => el.textContent ?? '')
      .filter((text) => !labels.has(text));
    expect(valueTicks.length).toBeGreaterThan(1);
    expect(new Set(valueTicks).size).toBe(valueTicks.length);
  });

  it('plots the declared x axis of the typed chart contract, not a guessed key', async () => {
    const container = await drawn(
      JSON.stringify({
        chart_type: 'bar',
        x_axis: { data_key: 'year' },
        series: [{ data_key: 'revenue' }],
        data: [
          { revenue: 10, year: 2020 },
          { revenue: 20, year: 2021 },
        ],
      }),
      false,
    );

    const ticks = Array.from(container.querySelectorAll('text')).map((el) => el.textContent);
    expect(ticks).toContain('2020');
    expect(ticks).toContain('2021');
  });

  it('draws a line chart with one path per series', async () => {
    const container = await drawn(
      JSON.stringify({
        type: 'line',
        data: [
          { name: 'A', value: 1 },
          { name: 'B', value: 3 },
        ],
      }),
      false,
    );

    expect(container.querySelectorAll('.recharts-line').length).toBe(1);
  });

  it('marks each point of a small line series', async () => {
    const container = await drawn(
      JSON.stringify({
        type: 'line',
        data: [
          { name: 'Jan', value: 1240 },
          { name: 'Feb', value: 1310 },
          { name: 'Mar', value: 1180 },
          { name: 'Apr', value: 1620 },
        ],
      }),
      false,
    );

    expect(container.querySelectorAll('.recharts-line-dot').length).toBe(4);
  });

  it('leaves a long line series unmarked', async () => {
    const container = await drawn(
      JSON.stringify({
        type: 'line',
        data: Array.from({ length: 40 }, (_, index) => ({ name: `d${index}`, value: index + 1 })),
      }),
      false,
    );

    expect(container.querySelectorAll('.recharts-line-dot').length).toBe(0);
  });

  it('draws one pie slice per row', async () => {
    const container = await drawn(
      JSON.stringify({
        type: 'pie',
        data: [
          { name: 'A', value: 1 },
          { name: 'B', value: 2 },
          { name: 'C', value: 3 },
        ],
      }),
      false,
    );

    expect(container.querySelectorAll('.recharts-pie-sector').length).toBe(3);
  });
});
