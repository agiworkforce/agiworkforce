import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREVIEW_GEOMETRY } from '@/features/marketing/components/app-preview/AppPreviews';

const root = path.resolve(import.meta.dirname, '../../../..');
const windowCss = readFileSync(path.join(root, 'features/site/components/window.css'), 'utf8');
const sceneCss = readFileSync(
  path.join(root, 'features/marketing/components/app-preview/scene-preview.css'),
  'utf8',
);

/** The room a dialog has: the window without its bar. */
const BAR = 40;
const tablet =
  /figure:is\(\.agi-app--web, \.agi-app--desktop\)[^{]*\{\s*--app-w: (\d+);\s*--app-h: (\d+);/u.exec(
    windowCss,
  );

function settingsDialog(property: 'inline-size' | 'block-size'): string {
  const rule = /\.agi-scene-settings-dialog \{\s*(inline-size[^}]+)\}/u.exec(sceneCss)?.[1] ?? '';
  return new RegExp(`(?:^|\\s)${property}: ([^;]+);`, 'u').exec(rule)?.[1] ?? '';
}

/** Lengths here are multiples of the window's own unit, so one unit stands for one. */
function measure(length: string, room: number): number {
  const plain = length
    .replaceAll('var(--u)', '1')
    .replaceAll(/(\d+)%/gu, (_, share: string) => String((Number(share) / 100) * room))
    .replaceAll('calc', '');
  const terms = plain.startsWith('min(') ? plain.slice(4, -1).split(',') : [plain];
  return Math.min(
    ...terms.map((term) => {
      const [, first = '', sign, second = '', third = '1'] =
        /^\s*\(([\d.]+)\s*([*-])\s*([\d.]+)(?:\s*\*\s*([\d.]+))?\)\s*$/u.exec(term) ?? [];
      return sign === '*'
        ? Number(first) * Number(second)
        : Number(first) - Number(second) * Number(third);
    }),
  );
}

describe('the settings dialog in a drawn window', () => {
  it.each([
    ['the design', PREVIEW_GEOMETRY.web.width, PREVIEW_GEOMETRY.web.height],
    ['a tablet', Number(tablet?.[1]), Number(tablet?.[2])],
  ])('fits the window of %s', (_, width, height) => {
    expect(width).toBeGreaterThan(0);
    const inline = measure(settingsDialog('inline-size'), width);
    const block = measure(settingsDialog('block-size'), height - BAR);
    expect(inline).toBeGreaterThan(0);
    expect(block).toBeGreaterThan(0);
    expect(inline).toBeLessThan(width);
    expect(block).toBeLessThan(height - BAR);
  });
});
