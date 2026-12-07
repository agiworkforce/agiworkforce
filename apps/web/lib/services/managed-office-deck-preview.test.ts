import { describe, expect, it } from 'vitest';
import { slideSegments } from '@agiworkforce/unified-chat/deck-model';
import { parseChartArtifact } from '@agiworkforce/types';

import { pptxToSlidesMarkdown } from '@features/chat/lib/office-file-preview';
import { generateManagedOfficeFile } from './managed-office-file-service';

/**
 * The deck the file tool makes, read the way the chat's slide panel reads it
 * when no rendered page previews exist (no sandbox made the file).
 */
describe('a tool-made deck in the slide preview', () => {
  it('shows every slide, its bullets and its native chart', async () => {
    const result = await generateManagedOfficeFile({
      format: 'pptx',
      filename: 'coffee-pitch.pptx',
      title: 'Coffee subscription pitch',
      slides: [
        { title: 'Neighborhood coffee subscription', bullets: ['Fresh beans every week'] },
        { title: 'The problem', bullets: ['Cafes close early', 'Supermarket beans are stale'] },
        {
          title: 'Projected growth to 260 subscribers',
          bullets: ['Six months to 260'],
          chart: {
            type: 'bar',
            title: 'Subscribers by month',
            categories: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'],
            series: [{ name: 'Subscribers', values: [40, 75, 120, 160, 210, 260] }],
          },
        },
        { title: 'Join us', bullets: ['Start in March'] },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const bytes = result.data.buffer.slice(
      result.data.byteOffset,
      result.data.byteOffset + result.data.byteLength,
    ) as ArrayBuffer;
    const markdown = await pptxToSlidesMarkdown(bytes);
    const slides = markdown.split('\n\n---\n\n');
    expect(slides).toHaveLength(4);
    expect(slides[0]).toContain('# Neighborhood coffee subscription');
    expect(slides[1]).toContain('- Supermarket beans are stale');

    const chart = slideSegments(slides[2]!).find((segment) => segment.kind === 'chart');
    expect(chart).toBeDefined();
    const parsed = parseChartArtifact((chart as { source: string }).source);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.spec.kind).toBe('bar');
    expect(parsed.spec.title).toBe('Subscribers by month');
    expect(parsed.spec.rows.map((row) => row[parsed.spec.series[0]!.dataKey])).toEqual([
      40, 75, 120, 160, 210, 260,
    ]);
    expect(parsed.spec.rows.map((row) => row[parsed.spec.xKey])).toEqual([
      'M1',
      'M2',
      'M3',
      'M4',
      'M5',
      'M6',
    ]);
  });
});
