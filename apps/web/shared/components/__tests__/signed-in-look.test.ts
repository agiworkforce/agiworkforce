import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { Lightbulb } from '@agiworkforce/icons';
import { resolveProjectIcon } from '@agiworkforce/ui';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(import.meta.dirname, '../../../../..');

const ROOTS = [
  'apps/web/features',
  'apps/web/shared/components',
  'packages/ui/ui/src',
  'packages/ui/unified-chat/src',
];

// The website, its pictures of the product and the sign-in pages keep their own look.
const OWN_LOOK = [
  'apps/web/features/site',
  'apps/web/features/marketing',
  'apps/web/features/docs',
  'apps/web/features/developers',
  'apps/web/features/models',
  'apps/web/features/auth',
  // The desktop shell's own settings, changed together with the shell.
  'apps/web/features/desktop-host',
];

function sourceFiles(directory: string, wanted: RegExp): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (OWN_LOOK.includes(relative(repoRoot, path))) return [];
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path, wanted);
    return wanted.test(entry.name) && !entry.name.includes('.test.') ? [path] : [];
  });
}

function read(wanted: RegExp) {
  return ROOTS.flatMap((root) => sourceFiles(resolve(repoRoot, root), wanted)).map((path) => ({
    name: relative(repoRoot, path),
    lines: readFileSync(path, 'utf8').split('\n'),
  }));
}

const FILES = read(/\.tsx$/);
const STYLES = read(/\.module\.css$/).filter(({ name }) => !name.includes('/presentation/'));

const COMMENT = /^\s*(?:\/\/|\/?\*|\{\/\*)/;

function findings(pattern: RegExp, allowed?: RegExp, files = FILES): string[] {
  return files.flatMap(({ name, lines }) =>
    lines.flatMap((line, index) =>
      !COMMENT.test(line) && pattern.test(line) && !allowed?.test(line)
        ? [`${name}:${index + 1} ${line.trim().slice(0, 120)}`]
        : [],
    ),
  );
}

const STATUS =
  'destructive|danger|danger-fill|danger-text|warning-fill|warning-text|success-fill|success-text|info-fill|info-text';

describe('the look of every signed-in screen', () => {
  it('reads the component sources', () => {
    expect(FILES.length).toBeGreaterThan(500);
    expect(STYLES.length).toBeGreaterThan(15);
  });

  it('keeps the same rules in the style files', () => {
    expect(findings(/backdrop-filter/, undefined, STYLES)).toEqual([]);
    expect(findings(/color-mix\(.*transparent\)/, /--msg-soft/, STYLES)).toEqual([]);
    expect(
      findings(
        /border(?:-[a-z]+)?: .*var\(--chat-(?:accent-secondary|info|success|destructive)/,
        undefined,
        STYLES,
      ),
    ).toEqual([]);
  });

  it('blurs nothing behind a surface', () => {
    expect(findings(/backdrop-blur(?!-none)/)).toEqual([]);
  });

  it('draws every surface solid', () => {
    expect(findings(/(?<![\w-])bg-(?:popover|card|background|muted|accent)\/\d/)).toEqual([]);
    expect(findings(/bg-\[var\(--chat-(?:surface|bg|input|code|sidebar)[a-z-]*\)\]\/\d/)).toEqual(
      [],
    );
  });

  it('draws one hairline: no faded line and no coloured one', () => {
    expect(findings(/(?<![\w-])(?:border|divide|ring)(?:-[tblrsexy])?-border\/\d/)).toEqual([]);
    expect(
      findings(new RegExp(`(?<![\\w-])border(?:-[tblrsexy])?-(?:${STATUS})(?![\\w-])`)),
    ).toEqual([]);
    expect(
      findings(
        /(?<!-)border(?:-[tblrsexy])?-\[(?:color:)?var\(--chat-(?:info|success|destructive|accent|focus)[a-z-]*\)\]/,
      ),
    ).toEqual([]);
  });

  it('says a state with its words and not with a tinted box', () => {
    expect(
      findings(new RegExp(`(?<![\\w-])bg-(?:${STATUS}|primary|foreground)/[1-5]\\d?(?!\\d)`)),
    ).toEqual([]);
    expect(
      findings(/bg-\[var\(--chat-(?:info|success|warning|destructive|accent-[a-z]+)\)\]\/\d/),
    ).toEqual([]);
  });

  it('puts no dot between words', () => {
    expect(findings(/ · |\\u00b7|&middot;|>·</i, /split\(' · '\)/)).toEqual([]);
  });

  it('draws no sparkles', () => {
    expect(findings(/<(?:Sparkles?|Wand2?|WandSparkles|Stars)\b/)).toEqual([]);
    expect(resolveProjectIcon('sparkles')).toBe(Lightbulb);
  });

  it('underlines a link in the one blue', () => {
    expect(findings(/text-(?:primary|foreground) underline(?![\w-])/)).toEqual([]);
  });

  it('writes no small capitals above a heading', () => {
    expect(findings(/(?<![\w-])uppercase\b.*tracking-|tracking-.*(?<![\w-])uppercase\b/)).toEqual(
      [],
    );
  });
});
