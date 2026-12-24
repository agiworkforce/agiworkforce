#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { CODE, LITERAL, classifySource } from './check-llm-failure-guardrails.mjs';
import { activeStyleText } from './check-ui-theme-tokens.mjs';

const root = process.cwd();

const SURFACES = [
  {
    name: 'desktop',
    source: ['apps/desktop/src', 'packages/ui'],
    stylesheets: [
      'apps/desktop/src/styles/globals.css',
      'packages/ui/design-tokens/src/chat.css',
      'packages/ui/design-tokens/src/foundation.css',
      'packages/ui/design-tokens/src/tailwind.css',
    ],
  },
  {
    name: 'web',
    source: ['apps/web', 'packages/ui'],
    stylesheets: [
      'apps/web/app/globals.css',
      'apps/web/features/site/styles/tokens.css',
      'apps/web/features/site/styles/base.css',
      'apps/web/features/site/styles/surfaces.css',
      'apps/web/features/site/styles/motion.css',
      'apps/web/features/marketing/components/app-preview/app-preview.css',
      'packages/ui/design-tokens/src/chat.css',
      'packages/ui/design-tokens/src/foundation.css',
      'packages/ui/design-tokens/src/tailwind.css',
    ],
  },
  {
    name: 'chrome',
    source: 'apps/extension/src',
    stylesheets: [
      'apps/extension/src/side_panel.css',
      'apps/extension/src/options.css',
      'packages/ui/design-tokens/src/index.ts',
    ],
  },
  {
    name: 'vscode',
    source: 'apps/extension-vscode/src',
    stylesheets: [
      'apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts',
      'packages/ui/design-tokens/src/index.ts',
    ],
  },
];

const EXTERNALLY_PROVIDED = [
  /^--vscode-/, // VS Code injects its theme tokens into the webview
  /^--tw-/, // Tailwind internals
  /^--radix-/, // Radix UI positioning
  /^--shiki-/, // syntax highlighter
];

const HSL_TRIPLET_RE = /^\s*[\d.]+\s+[\d.]+%\s+[\d.]+%\s*$/;

const LS_FILES_MAX_BUFFER = 64 * 1024 * 1024;
const RUNTIME_SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  '.next',
  'src-tauri',
  '__tests__',
]);
const TAILWIND_SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', '.next', 'src-tauri']);
const listedFilesByDir = new Map();

/**
 * Files git considers part of the workspace under `dir`: tracked plus untracked
 * but not ignored. Generated artifacts (build output, the workflow devkit's
 * multi-megabyte route bundle) are ignored and never scanned, which is what
 * keeps this guard seconds long instead of minutes.
 */
function listWorkspaceFiles(dir) {
  if (listedFilesByDir.has(dir)) return listedFilesByDir.get(dir);
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) {
    listedFilesByDir.set(dir, []);
    return [];
  }
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', dir],
    { cwd: root, maxBuffer: LS_FILES_MAX_BUFFER },
  );
  const files = out
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .filter((rel) => fs.existsSync(path.join(root, rel)));
  listedFilesByDir.set(dir, files);
  return files;
}

function insideSkippedDirectory(rel, skipped) {
  return rel
    .split('/')
    .slice(0, -1)
    .some((segment) => skipped.has(segment));
}

function walk(dir) {
  return listWorkspaceFiles(dir).filter((rel) => {
    const name = path.basename(rel);
    return (
      !insideSkippedDirectory(rel, RUNTIME_SKIPPED_DIRECTORIES) &&
      /\.(tsx?|css)$/.test(name) &&
      !/\.(test|spec)\.tsx?$/.test(name) &&
      !/\.d\.ts$/.test(name)
    );
  });
}

/**
 * Tailwind's source detector is intentionally broader than the runtime token
 * walker above: test files, JavaScript modules, and MDX can all contain class
 * candidates even though they are not useful inputs to the custom-property
 * reference check. Keep those files in the arbitrary-utility safety scan.
 */
function walkTailwindSources(dir) {
  return listWorkspaceFiles(dir).filter(
    (rel) =>
      !insideSkippedDirectory(rel, TAILWIND_SKIPPED_DIRECTORIES) &&
      /\.(?:[cm]?[jt]sx?|mdx)$/.test(path.basename(rel)),
  );
}

function nextFontTokens() {
  const found = new Set();
  for (const rel of ['apps/web/app/layout.tsx']) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    const src = fs.readFileSync(abs, 'utf8');
    for (const m of src.matchAll(/variable:\s*['\"`](--[a-zA-Z0-9-]+)/g)) found.add(m[1]);
  }
  return found;
}

function declaredTokens(files) {
  const declared = new Set();
  const hslTriplets = new Set();
  for (const file of files) {
    const abs = path.join(root, file);
    if (!fs.existsSync(abs)) continue;
    const css = activeStyleText(fs.readFileSync(abs, 'utf8'), file);
    for (const m of css.matchAll(/(--[a-zA-Z0-9-]+)["'`]?\s*:\s*([^;}\n]+)/g)) {
      declared.add(m[1]);
      if (HSL_TRIPLET_RE.test(m[2])) hslTriplets.add(m[1]);
    }
  }
  return { declared, hslTriplets };
}

const tokensByDirectory = new Map();

/**
 * Tokens declared by the stylesheets beside a file. A component's CSS module may set a token that the
 * modules of its own parts read, and they are always loaded together. A token from any other folder
 * has to come from a stylesheet the surface loads.
 */
function tokensBeside(file) {
  const directory = path.dirname(file);
  if (!tokensByDirectory.has(directory)) {
    const beside = fs
      .readdirSync(path.join(root, directory))
      .filter((name) => name.endsWith('.css'))
      .map((name) => path.join(directory, name));
    tokensByDirectory.set(directory, declaredTokens(beside).declared);
  }
  return tokensByDirectory.get(directory);
}

const PORTAL_OVERLAYS = [
  'packages/ui/ui/src/primitives/AlertDialog.tsx',
  'packages/ui/ui/src/primitives/Dialog.tsx',
  'packages/ui/ui/src/primitives/DropdownMenu.tsx',
  'packages/ui/ui/src/primitives/Popover.tsx',
  'packages/ui/ui/src/primitives/Select.tsx',
  'packages/ui/ui/src/primitives/Tooltip.tsx',
];

const RAW_Z_INDEX_PATTERNS = [
  /(?<![\w-])-?z-(?:\d+|\[(?!var\()[^\]]*\])/g,
  /\bzIndex\s*:\s*(?!['"`]?\s*var\()['"`]?-?\d+/g,
];

const Z_SCALE_CSS = 'packages/ui/design-tokens/src/foundation.css';
const WEB_THEME_CSS = 'apps/web/app/globals.css';

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (match, lead) => lead + ' '.repeat(match.length - lead.length));
}

function checkPortalOverlays() {
  for (const file of PORTAL_OVERLAYS) {
    const abs = path.join(root, file);
    if (!fs.existsSync(abs)) {
      errors.push(
        `${file} is listed as a portal overlay but does not exist, update PORTAL_OVERLAYS.`,
      );
      continue;
    }
    stripComments(fs.readFileSync(abs, 'utf8'))
      .split('\n')
      .forEach((line, index) => {
        for (const re of RAW_Z_INDEX_PATTERNS) {
          for (const m of line.matchAll(re)) {
            errors.push(
              `${file}:${index + 1} sets a raw z-index (\`${m[0].trim()}\`). This overlay is ` +
                `portalled to <body>, so its layer is only meaningful relative to the others: use ` +
                `var(--z-<layer>) from the scale in ${Z_SCALE_CSS}.`,
            );
          }
        }
      });
  }
}

const INVALID_TAILWIND_ARBITRARY_CANDIDATE =
  /(?:[!@a-z0-9_:/.-]+)-\[[^\]\n]*(?:<[^>\n]+>|…)[^\]\n]*\]/gi;
const WEB_LITERAL_TOKEN_FALLBACK =
  /var\(\s*(--[a-zA-Z0-9-]+)\s*,\s*(?:#[0-9a-fA-F]{3,8}\b|(?:rgb|hsl)a?\()/g;

function checkInvalidTailwindArbitraryCandidates() {
  const files = new Set([
    ...walkTailwindSources('apps/web'),
    ...walkTailwindSources('packages/ui'),
  ]);
  for (const file of files) {
    fs.readFileSync(path.join(root, file), 'utf8')
      .split('\n')
      .forEach((line, index) => {
        for (const match of line.matchAll(INVALID_TAILWIND_ARBITRARY_CANDIDATE)) {
          errors.push(
            `${file}:${index + 1} contains an invalid Tailwind arbitrary-utility candidate ` +
              `(${match[0]}). Tailwind scans comments too; describe the pattern in prose ` +
              `without bracket-utility syntax or use a real CSS value.`,
          );
        }
      });
  }
}

function checkWebLiteralTokenFallbacks() {
  for (const file of walk('apps/web')) {
    stripComments(fs.readFileSync(path.join(root, file), 'utf8'))
      .split('\n')
      .forEach((line, index) => {
        for (const match of line.matchAll(WEB_LITERAL_TOKEN_FALLBACK)) {
          errors.push(
            `${file}:${index + 1} gives ${match[1]} a literal colour fallback. Web loads its ` +
              `design-token owners before product UI; reference the canonical token directly so a ` +
              `missing declaration fails the resolvability check instead of silently pinning a stale value.`,
          );
        }
      });
  }
}

function checkUnusedWebThemeColours() {
  const themeSource = fs.readFileSync(path.join(root, WEB_THEME_CSS), 'utf8');
  const themeBlock = /@theme\s*\{([\s\S]*?)\n\}/.exec(themeSource)?.[1] ?? '';
  const colourNames = [...themeBlock.matchAll(/--color-([a-zA-Z0-9-]+)\s*:/g)].map(
    (match) => match[1],
  );
  const utilityPrefixes =
    '(?:accent|bg|border|caret|decoration|divide|fill|from|outline|placeholder|ring|shadow|stroke|text|to|via)';
  const sources = [
    ...new Set([
      ...walk('apps/web'),
      ...walk('packages/ui'),
      ...walkTailwindSources('apps/web'),
      ...walkTailwindSources('packages/ui'),
    ]),
  ]
    .filter((file) => file !== WEB_THEME_CSS)
    .map((file) => stripComments(fs.readFileSync(path.join(root, file), 'utf8')))
    .join('\n');

  for (const name of colourNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const utility = new RegExp(`${utilityPrefixes}-${escaped}(?=[^a-zA-Z0-9-]|$)`);
    const direct = new RegExp(`var\\(\\s*--color-${escaped}\\s*\\)`);
    if (utility.test(sources) || direct.test(sources)) continue;
    errors.push(
      `${WEB_THEME_CSS} declares --color-${name}, but no production Web/shared-UI source ` +
        `consumes the generated colour utility or the custom property. Delete unused @theme ` +
        `entries instead of shipping CSS for an unowned palette.`,
    );
  }
}

const runtimeDefinitionsByFile = new Map();

/**
 * Custom properties a script defines when it runs: `setProperty('--x', ...)` called in code, and a
 * quoted `'--x':` key of an object literal or style prop. Each site is read with its lexical
 * context, so a commented-out call or a key spelled inside a string defines nothing.
 */
function runtimeDefinitions(file) {
  if (runtimeDefinitionsByFile.has(file)) return runtimeDefinitionsByFile.get(file);
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const found = new Set();
  const calls = [...source.matchAll(/setProperty\(\s*["'`](--[a-zA-Z0-9-]+)/g)];
  const keys = [...source.matchAll(/["'`](--[a-zA-Z0-9-]+)["'`]\s*:/g)];
  if (calls.length > 0 || keys.length > 0) {
    const classes = classifySource(source, file);
    for (const m of calls) if (classes[m.index] === CODE) found.add(m[1]);
    for (const m of keys) {
      const colon = m.index + m[0].length - 1;
      if (classes[m.index] === LITERAL && classes[colon] === CODE) found.add(m[1]);
    }
  }
  runtimeDefinitionsByFile.set(file, found);
  return found;
}

const errors = [];
let referenced = 0;

function checkSelfReferentialTokens() {
  for (const surface of SURFACES) {
    for (const sheet of surface.stylesheets) {
      if (!sheet.endsWith('.css')) continue;
      const abs = path.join(root, sheet);
      if (!fs.existsSync(abs)) continue;
      const lines = fs.readFileSync(abs, 'utf8').split('\n');
      lines.forEach((line, index) => {
        const m = line.match(/^\s*(--[a-zA-Z0-9-]+)\s*:\s*var\(\s*(--[a-zA-Z0-9-]+)/);
        if (m && m[1] === m[2]) {
          errors.push(
            `${sheet}:${index + 1} declares ${m[1]} as var(${m[1]}). A custom property that ` +
              `references itself is invalid at computed-value time and silently falls back.`,
          );
        }
      });
    }
  }
}

function declaredValue(source, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\s*${escaped}\\s*:\\s*([^;]+);`, 'm').exec(source)?.[1].trim();
}

function checkDesignTokenLadderOwnership() {
  const tailwind = fs.readFileSync(
    path.join(root, 'packages/ui/design-tokens/src/tailwind.css'),
    'utf8',
  );
  const globals = fs.readFileSync(path.join(root, WEB_THEME_CSS), 'utf8');
  const expectedTailwind = {
    '--radius-xs': 'var(--corner-detail)',
    '--radius-compact': 'var(--corner-compact)',
    '--radius-sm': 'var(--corner-control)',
    '--radius-md': 'var(--corner-field)',
    '--radius-menu': 'var(--corner-menu)',
    '--radius-lg': 'var(--corner-surface)',
    '--radius-xl': 'var(--corner-panel)',
    '--radius-2xl': 'var(--corner-overlay)',
    '--radius-3xl': 'var(--corner-hero)',
  };
  const expectedMarketing = {
    '--agi-radius-control': 'var(--corner-field)',
    '--agi-radius-frame': 'var(--corner-surface)',
    '--agi-radius-window': 'var(--corner-surface)',
    '--agi-radius-pill': 'var(--corner-pill)',
    '--agi-dur-fast': 'var(--duration-quick)',
    '--agi-dur-base': 'var(--duration-moved)',
    '--agi-dur-slow': 'var(--duration-reveal)',
    '--agi-dur-hover': 'var(--duration-quick)',
    '--agi-dur-hero': 'var(--duration-reveal)',
    '--agi-dur-fade': 'var(--duration-quick)',
    '--agi-ease-out': 'var(--curve-standard)',
    '--agi-ease-expo': 'var(--curve-reveal)',
  };
  const expectedMotion = {
    '--transition-duration-instant': 'var(--duration-instant)',
    '--transition-duration-quick': 'var(--duration-quick)',
    '--transition-duration-moved': 'var(--duration-moved)',
    '--transition-duration-reveal': 'var(--duration-reveal)',
    '--ease-standard': 'var(--curve-standard)',
    '--ease-exit': 'var(--curve-exit)',
    '--ease-spring': 'var(--curve-spring)',
    '--ease-reveal': 'var(--curve-reveal)',
  };
  for (const [token, expected] of Object.entries({ ...expectedTailwind, ...expectedMotion })) {
    const actual = declaredValue(tailwind, token);
    if (actual !== expected) {
      errors.push(
        `packages/ui/design-tokens/src/tailwind.css must map ${token} to ${expected}; found ${actual ?? 'no declaration'}.`,
      );
    }
  }
  for (const [token, expected] of Object.entries(expectedMarketing)) {
    const actual = declaredValue(globals, token);
    if (actual !== expected) {
      errors.push(
        `${WEB_THEME_CSS} must map ${token} to ${expected}; found ${actual ?? 'no declaration'}.`,
      );
    }
  }
}

checkPortalOverlays();
checkInvalidTailwindArbitraryCandidates();
checkWebLiteralTokenFallbacks();
checkUnusedWebThemeColours();
checkSelfReferentialTokens();
checkDesignTokenLadderOwnership();

for (const surface of SURFACES) {
  const { declared, hslTriplets } = declaredTokens(surface.stylesheets);
  for (const token of nextFontTokens()) declared.add(token);
  if (declared.size === 0) {
    errors.push(`${surface.name}: no tokens found in ${surface.stylesheets.join(', ')}`);
    continue;
  }

  const surfaceFiles = [surface.source].flat().flatMap((dir) => walk(dir));

  const runtimeProvided = new Set();
  for (const file of surfaceFiles) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const token of runtimeDefinitions(file)) runtimeProvided.add(token);
  }

  for (const file of surfaceFiles) {
    const raw = fs.readFileSync(path.join(root, file), 'utf8');
    // Blank out comment bodies while preserving line numbering, so a token
    // named in prose is not read as a reference.
    const source = raw.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
    const lines = source.split('\n');

    const runtimeDefined = new Set([
      ...runtimeProvided,
      ...[...source.matchAll(/^\s*(--[a-zA-Z0-9-]+)\s*:/gm)].map((m) => m[1]),
    ]);

    lines.forEach((line, index) => {
      for (const m of line.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)\s*(?:,[^)]*)?\)/g)) {
        const token = m[1];
        if (EXTERNALLY_PROVIDED.some((re) => re.test(token))) continue;
        if (runtimeDefined.has(token)) continue;
        if (file.endsWith('.css') && tokensBeside(file).has(token)) continue;
        if (m[0].includes(',')) continue;
        referenced += 1;

        if (!declared.has(token)) {
          errors.push(
            `${file}:${index + 1} references ${token}, which no stylesheet loaded by ` +
              `${surface.name} defines. The declaration is dropped and the element renders unstyled.`,
          );
          continue;
        }

        const usedInsideHsl = new RegExp(`hsl\\(\\s*var\\(\\s*${token}\\b`).test(line);
        const aliasedIntoAnotherToken = /^\s*--[a-zA-Z0-9-]+\s*:/.test(line);
        if (hslTriplets.has(token) && !usedInsideHsl && !aliasedIntoAnotherToken) {
          errors.push(
            `${file}:${index + 1} uses ${token} bare, but it holds a raw HSL channel triplet and is ` +
              `only valid as hsl(var(${token})). Used bare the whole declaration is dropped.`,
          );
        }
      }
    });
  }
}

if (errors.length > 0) {
  console.error('CSS token check FAILED:\n');
  for (const e of errors) console.error(`- ${e}`);
  console.error(
    `\nDefine the token in the surface's stylesheet, or use one that exists. Desktop and web both\n` +
      `load packages/ui/design-tokens/src/chat.css, so the --chat-* family is always available.`,
  );
  process.exit(1);
}

console.log(
  `CSS token check passed (${referenced} custom-property references across ` +
    `${SURFACES.length} surfaces, all resolvable; ${PORTAL_OVERLAYS.length} portal overlays ` +
    `free of raw z-index literals in classes and inline styles).`,
);
