import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const panelCss = read('features/site/developers/docs/code-panel.module.css');
const chatCss = read('../../packages/ui/design-tokens/src/chat.css');
const siteCss = read('features/site/styles/tokens.css');

/** The panel is dark in both themes. */
const tokens = new Map(
  [
    chatCss.slice(chatCss.indexOf('.dark {')),
    siteCss.slice(0, siteCss.indexOf("[data-theme='dark']")),
  ].flatMap((css) =>
    [...css.matchAll(/(--[\w-]+):\s*([^;]+);/gu)].map(
      (match) => [match[1]!, match[2]!.trim()] as const,
    ),
  ),
);

type Colour = readonly [number, number, number];

function colour(value: string): Colour {
  const name = /^var\((--[\w-]+)\)$/u.exec(value)?.[1];
  if (name) return colour(tokens.get(name) ?? '');
  const mix = /^color-mix\(in srgb, (\S+) (\d+)%, (\S+)\)$/u.exec(value);
  if (mix) {
    const [first, second, share] = [colour(mix[1]!), colour(mix[3]!), Number(mix[2]) / 100];
    const part = (index: 0 | 1 | 2) => first[index] * share + second[index] * (1 - share);
    return [part(0), part(1), part(2)];
  }
  if (!/^#[\da-f]{6}$/iu.test(value)) throw new Error(`No colour in ${value}`);
  const part = (start: number) => Number.parseInt(value.slice(start, start + 2), 16) / 255;
  return [part(1), part(3), part(5)];
}

function luminance(value: Colour): number {
  const [red, green, blue] = value.map((part) =>
    part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const contrast = (text: string, ground: string) =>
  (luminance(colour(text)) + 0.05) / (luminance(colour(ground)) + 0.05);

describe('code panel colours', () => {
  const painted = [...panelCss.matchAll(/\[data-token='(\w+)'\] \{\s*color: ([^;]+);/gu)].map(
    (match) => [match[1]!, match[2]!] as const,
  );

  it('names a colour for each kind of word', () => {
    expect(painted.length).toBeGreaterThanOrEqual(6);
  });

  // Text under 16px on the public site holds 7:1 (e2e/lib/public-text-contrast.ts).
  it.each(painted)('keeps a %s readable at the size of code', (_, value) => {
    expect(contrast(value, 'var(--s-coal)')).toBeGreaterThanOrEqual(7);
  });
});
