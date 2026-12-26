import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { Lightbulb } from '@agiworkforce/icons';
import { resolveProjectIcon } from '@agiworkforce/ui';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(import.meta.dirname, '../../../../..');

const ROOTS = [
  ...[
    'admin',
    'billing',
    'chat',
    'code',
    'quick-ask',
    'settings',
    'share',
    'shared-artifact',
    'tasks',
    'upgrade',
    'workspace',
  ].map((segment) => `apps/web/app/${segment}`),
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

function passages(pattern: RegExp, files = FILES): string[] {
  return files.flatMap(({ name, lines }) => {
    const text = lines.join('\n');
    return [...text.matchAll(pattern)].map(
      (match) =>
        `${name}:${text.slice(0, match.index).split('\n').length} ${match[0].replace(/\s+/g, ' ')}`,
    );
  });
}

const source = (path: string) => readFileSync(resolve(repoRoot, path), 'utf8');

const TINT =
  '--(?:settings-)?(?:destructive|danger|warning|success|info|accent|action|focus)[a-z-]*';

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

  it('writes a failed state on a grey badge in red words', () => {
    const failed = source('packages/ui/ui/src/primitives/Badge.tsx').match(
      /destructive:\s*'([^']*)'/,
    );
    expect(failed?.[1]).toBe('border-border bg-muted text-[color:var(--danger-text)]');
  });

  it('puts no dot between words', () => {
    expect(findings(/ · |\\u00b7|&middot;|>·</i, /split\(' · '\)/)).toEqual([]);
  });

  it('ends no words with an arrow in any language', () => {
    const locales = resolve(repoRoot, 'packages/ui/i18n/locales');
    const texts = readdirSync(locales).flatMap((language) =>
      readdirSync(join(locales, language)).map((file) => ({
        name: `${language}/${file}`,
        lines: readFileSync(join(locales, language, file), 'utf8').split('\n'),
      })),
    );
    expect(texts.length).toBeGreaterThan(50);
    expect(findings(/[\u2190\u2192]/, undefined, texts)).toEqual([]);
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

  it('draws no coloured line in a style written on the element either', () => {
    expect(
      passages(new RegExp(`\\bborder(?:[A-Z]\\w*)?:\\s[^,;}]*?(?:currentColor|${TINT})`, 'g')),
    ).toEqual([]);
    expect(
      findings(new RegExp(`(?<!-)border(?:-[tblrsexy])?-\\[(?:color:)?var\\(${TINT}`)),
    ).toEqual([]);
  });

  it('gives a field with the caret the stronger grey line, whatever colour the field asks for', () => {
    const rule = source('apps/web/app/globals.css').match(
      /:is\(:focus, :focus-visible\) \{([^}]*)\}/,
    )?.[1];
    expect(rule).toContain('border-color: var(--rule-strong);');
    expect(rule).toContain('outline: 1px solid var(--rule-strong);');
    expect(
      findings(
        /focus(?:-visible|-within)?:border-(?:ring|primary|\[(?:color:)?var\(--(?:chat-)?(?:accent|focus|action))/,
      ),
    ).toEqual([]);
  });

  it('says a failure in the red of a failure and never in the blue of a link', () => {
    expect(passages(/role="alert"[^>]*--chat-accent-primary-text[^>]*/g)).toEqual([]);
  });

  it('shows a passing message as a plain card', () => {
    expect(source('apps/web/app/Providers.tsx')).toContain('<SonnerToaster');
    expect(source('apps/web/app/Providers.tsx')).not.toMatch(/richColors/);
  });

  it('fills a main button with the ink of the words, not with a second black', () => {
    const light = source('apps/web/app/globals.css').match(
      /:root \{\s*color-scheme: light;([^}]*)\}/,
    );
    expect(light?.[1]).toMatch(/--primary: var\(--foreground\);/);
  });

  it('leaves no broken class name behind', () => {
    expect(findings(/className="(?:[^"]*\s)?[a-z](?:\s[^"]*)?"/)).toEqual([]);
  });
});
