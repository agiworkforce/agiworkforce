#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

const WRITE_BASELINE = process.argv.includes('--write-baseline');
const SUMMARY = process.argv.includes('--summary');
const JSON_OUT = process.argv.includes('--json');

const root = process.cwd();
const BASELINE_PATH = 'scripts/.web-ui-invariants-baseline.json';

const SOURCE_ROOTS = [
  'apps/web/app',
  'apps/web/shared',
  'apps/web/features',
  'packages/ui/ui/src',
  'packages/ui/unified-chat/src',
];

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.cache',
  '.next',
  '__tests__',
  '__mocks__',
]);

const EXEMPT_PREFIXES = ['packages/ui/design-tokens/'];

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.css']);
const STYLESHEET_EXTENSION = '.css';

const PALETTE_FAMILIES = [
  'slate',
  'gray',
  'grey',
  'zinc',
  'neutral',
  'stone',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
].join('|');

const COLOR_PREFIXES =
  'bg|text|border|ring|from|to|via|divide|outline|decoration|fill|stroke|accent|caret|placeholder|shadow';

const MIN_FONT_SIZE_PX = 12;

const RULES = [
  {
    id: 'raw-palette',
    regex: new RegExp(`\\b(?:${COLOR_PREFIXES})-(?:${PALETTE_FAMILIES})-(?:\\d{2,3})\\b`, 'g'),
    advice: 'use a semantic token (background/foreground/border/destructive/warning/success/info)',
  },
  {
    id: 'raw-bw',
    regex: new RegExp(`\\b(?:${COLOR_PREFIXES})-(?:white|black)\\b(?!\\/)`, 'g'),
    advice: 'use `background`/`foreground` tokens; light mode is not the only theme',
  },
  {
    id: 'arbitrary-color',
    regex: new RegExp(`\\b(?:${COLOR_PREFIXES})-\\[(?:#|rgb|hsl|oklch|lab)[^\\]]*\\]`, 'g'),
    predicate: (m) => !m[0].includes('var(--'),
    advice: 'move the value into the token layer and reference it',
  },
  {
    id: 'opacity-diluted-text',
    regex: /\btext-[a-z-]*foreground\/\d{1,3}\b|\btext-(?:white|black)\/\d{1,3}\b/g,
    advice:
      'a foreground token is already the de-emphasised value; dropping its opacity drops it under 4.5:1, change size or weight instead',
  },
  {
    id: 'tiny-type',
    regex: /\btext-\[(\d+(?:\.\d+)?)px\]/g,
    predicate: (m) => Number(m[1]) < MIN_FONT_SIZE_PX,
    advice: `below the ${MIN_FONT_SIZE_PX}px legibility floor, use the caption or metadata role`,
  },
  {
    id: 'literal-caption-size',
    regex: /\btext-\[12px\]/g,
    advice: 'use the semantic `text-caption` or `text-metadata` role',
  },
  {
    id: 'raw-duration-utility',
    regex: /\bduration-\d+\b/g,
    advice:
      'use duration-instant, duration-quick, duration-moved, or duration-reveal from the shared motion ladder',
  },
  {
    id: 'literal-duration-utility',
    regex: /\bduration-\[(?!var\()[^\]]+\]/g,
    advice:
      'use a named duration utility from the shared motion ladder instead of an arbitrary literal',
  },
  {
    id: 'raw-easing-utility',
    regex: /\bease-(?:in-out|in|out|linear)\b/g,
    advice:
      'use ease-standard, ease-exit, ease-spring, or ease-reveal from the shared curve ladder',
  },
  {
    id: 'bare-radius-utility',
    regex: /\brounded(?:-(?:t|r|b|l))?\b(?!-)/g,
    // A class name lives in a string. A local variable called `rounded` is an identifier.
    predicate: (_m, _line, context) => context.inStringLiteral(),
    advice:
      'use a named radius utility from the shared corner ladder; bare rounded utilities hide an unowned literal',
  },
  {
    id: 'literal-radius-utility',
    regex: /\brounded(?:-[trbl]{1,2})?-\[(?:\d|\.\d)[^\]]*\]/g,
    advice:
      'use a named radius utility from the shared corner ladder instead of an arbitrary literal',
  },
  {
    id: 'tiny-type-inline',
    regex: /\bfontSize:\s*(\d+(?:\.\d+)?)\b/g,
    predicate: (m) => Number(m[1]) < MIN_FONT_SIZE_PX,
    advice: `below the ${MIN_FONT_SIZE_PX}px legibility floor, use the caption or metadata role`,
  },
  {
    // The class-based rules above read TSX only, so 32 declarations sat in
    // stylesheets where nothing could see them - eyebrows, badges, docs
    // headings and exit codes down to 9px, on live marketing routes.
    id: 'tiny-type-css',
    // Stylesheets only. The same declaration inside a TSX template literal is
    // usually a sandboxed srcdoc for a decorative thumbnail, and the class and
    // inline rules above already cover real component type.
    extensions: new Set(['.css']),
    regex: /font-size:\s*(\d+(?:\.\d+)?)px/g,
    predicate: (m) => Number(m[1]) < MIN_FONT_SIZE_PX,
    advice: `below the ${MIN_FONT_SIZE_PX}px legibility floor, raise it or use a role token`,
  },
  {
    id: 'literal-radius-css',
    extensions: new Set(['.css']),
    regex: /border-radius:\s*([^;]+)/g,
    predicate: (m) => /(?:^|\s)\d*\.?\d+(?:px|rem)(?:\s|$|!)/.test(m[1]),
    advice:
      'CSS radii must consume the shared --corner-* ladder; scaled device geometry, zero and true circles remain explicit',
  },
  {
    id: 'raw-z-index-utility',
    regex: /(?<![\w-])-?z-\d+\b/g,
    advice:
      'stacking is a shared ladder; use a named z-[var(--z-*)] rung so local and global layers cannot outrank each other by accident',
  },
  {
    id: 'arbitrary-z-index',
    regex: /\bz-\[([^\]]+)\]/g,
    predicate: (m) => !m[1].includes('var(--'),
    advice:
      'stacking is a shared ladder; use z-[var(--z-overlay)], z-[var(--z-modal)] or z-[var(--z-popover)] so one rung cannot outrank another by accident',
  },
  {
    id: 'arbitrary-z-index-css',
    extensions: new Set(['.css']),
    regex: /z-index:\s*(-?\d+)/g,
    advice:
      'stacking is a shared ladder; reference the overlay, modal or popover token instead of a bare rung',
  },
  {
    id: 'hover-only-affordance',
    regex: /\bopacity-0\b/g,
    predicate: (_m, line) =>
      /(?:group-)?(?:hover|focus|focus-visible|focus-within):opacity-(?:100|\d{2})\b/.test(line) &&
      !/motion-safe|animate|transition-opacity[^"']*data-\[state/.test(line) &&
      !/(?<![\w-])pointer-coarse:opacity-(?:100|\d{2})\b/.test(line),
    advice:
      'an affordance that only appears on hover is unreachable on touch, keep it present and change its emphasis instead',
  },
];

const INLINE_COMMENT_RE = /^\s*(?:\/\/|\*)/;
const BLOCK_COMMENT_RE = /\/\*[\s\S]*?\*\//g;

// A JSX attribute is regularly written five lines away from its element, so
// these three read the whole opening tag rather than one line.
function openingTag(source, start) {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (character === '{') depth += 1;
    else if (character === '}') depth -= 1;
    else if (character === '<' && index > start) return null;
    else if (character === '>' && depth === 0) return source.slice(start, index + 1);
  }
  return null;
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

function tagRule(elements, id, advice, offends) {
  const opener = new RegExp(`<(?:${elements.join('|')})\\b`, 'g');
  return {
    id,
    advice,
    scan(source, file) {
      if (path.extname(file) !== '.tsx') return [];
      const found = [];
      for (const match of source.matchAll(opener)) {
        const tag = openingTag(source, match.index);
        if (tag === null || !offends(tag)) continue;
        found.push({ line: lineOf(source, match.index), literal: match[0] });
      }
      return found;
    },
  };
}

// A focus indicator does not have to be a ring: a background and label swap is
// how a menu item shows focus, and a roving highlight carries it on a data
// attribute. outline-none is a suppression, so it never counts as one. A stretched
// link draws its ring on the ::after that covers the whole row, so a pseudo-element
// variant is the same indicator.
const FOCUS_REPLACEMENT =
  /(?:group-)?(?:focus|focus-visible)(?::(?:after|before))?:(?:ring|outline-(?!none\b)|shadow|border|bg-|text-)|data-\[(?:selected|highlighted|state)[^\]]*\]:(?:bg-|text-|ring)/;
// focus-within belongs to the wrapper that draws the ring for the bare input
// inside it, so it is read on the ancestors of the element, never on its neighbours.
const FOCUS_WITHIN = /focus-within:(?:ring|outline-(?!none\b)|shadow|border|bg-|text-)/;
// An element focus never reaches by Tab owes no indicator: a -1 container is
// moved to by script, for focus management, not by a keyboard user.
const NEVER_TABBED = /tabIndex=\{[^}]*-1\b|tabIndex:\s*-1\b/;
// The shared dialog content is built on Radix, whose FocusScope renders the
// content with tabIndex -1 (react-focus-scope 1.3.1, dist/index.mjs), so it is
// moved to by script unless the caller sets a tabIndex of its own.
const SCRIPT_FOCUSED_COMPONENTS = new Map([['DialogContent', '@agiworkforce/ui']]);

function parseSource(source, file) {
  return ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    path.extname(file) === '.tsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function isStringLiteralPart(node) {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddle(node) ||
    ts.isTemplateTail(node)
  );
}

// The opening tag a string literal is an attribute of, or null when the literal
// is not inside one (a class constant, a helper, JSX children).
function owningOpeningElement(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isJsxElement(current) || ts.isJsxFragment(current)) return null;
    if (ts.isJsxAttributes(current)) return current.parent;
  }
  return null;
}

function enclosingOpeningTags(opening) {
  const tags = [];
  for (let current = opening.parent; current; current = current.parent) {
    if (ts.isJsxElement(current)) tags.push(current.openingElement);
  }
  return tags;
}

function importedFrom(sourceFile, name) {
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    if (bindings.elements.some((element) => !element.propertyName && element.name.text === name)) {
      return statement.moduleSpecifier.text;
    }
  }
  return null;
}

function scriptFocused(sourceFile, opening) {
  const tag = opening.tagName.getText(sourceFile);
  return (
    SCRIPT_FOCUSED_COMPONENTS.get(tag) === importedFrom(sourceFile, tag) &&
    !opening.attributes.properties.some(
      (attribute) =>
        ts.isJsxAttribute(attribute) &&
        attribute.name.getText(sourceFile) === 'tabIndex' &&
        !NEVER_TABBED.test(attribute.getText(sourceFile)),
    )
  );
}

// An empty element that is out of the accessibility tree is a scrim, not a
// control: ARIA forbids a focusable descendant of aria-hidden, so role and
// tabIndex are the wrong answer and Escape is the keyboard path.
const DECORATIVE_OVERLAY = /\/>\s*$/;
const HIDDEN_FROM_AT = /\baria-hidden(?!\s*=\s*(?:"false"|\{false\}))/;
// Stopping a click from reaching an ancestor performs no action, so there is
// nothing for a key press to activate.
const PROPAGATION_ONLY = /onClick=\{\s*\(\s*\w*\s*\)\s*=>\s*\w+\.stopPropagation\(\)\s*\}/;

const INLINE_SPACING_PROPERTIES = new Set([
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'paddingInline',
  'paddingBlock',
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'marginInline',
  'marginBlock',
  'gap',
  'rowGap',
  'columnGap',
]);
const INLINE_RADIUS_PROPERTIES = new Set([
  'borderRadius',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
]);
const STANDALONE_RENDERERS = new Set([
  'apps/web/app/api/og/Card.tsx',
  'apps/web/app/global-error.tsx',
]);

function propertyName(node) {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node)) return node.text;
  return null;
}

function literalInlineSpacing(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return /-?\d+(?:\.\d+)?px/.test(node.text);
  }
  if (ts.isNumericLiteral(node)) return Number(node.text) !== 0;
  return (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand) &&
    Number(node.operand.text) !== 0
  );
}

function literalInlineRadius(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return /^\d*\.?\d+(?:px|rem)$/.test(node.text);
  }
  return ts.isNumericLiteral(node) && Number(node.text) !== 0;
}

function belongsToInlineStyle(node) {
  let current = node.parent;
  while (current && !ts.isSourceFile(current)) {
    if (
      ts.isJsxExpression(current) &&
      ts.isJsxAttribute(current.parent) &&
      current.parent.name.getText() === 'style'
    ) {
      return true;
    }
    if (
      (ts.isVariableDeclaration(current) || ts.isSatisfiesExpression(current)) &&
      current.type?.getText().includes('CSSProperties')
    ) {
      return true;
    }
    if (ts.isVariableDeclaration(current) || ts.isStatement(current)) return false;
    current = current.parent;
  }
  return false;
}

const SOURCE_RULES = [
  {
    id: 'verbose-theme-utility',
    advice:
      'use the generated semantic utility, such as text-foreground, instead of wrapping its token in hsl(var())',
    scan(source, file) {
      if (!['.ts', '.tsx'].includes(path.extname(file)) || /\.(?:test|spec)\.tsx?$/.test(file)) {
        return [];
      }
      const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
      const utility = /\b[a-z][a-z-]*-\[hsl\(var\(--[a-z-]+\)\)\]/g;
      const literalKinds = new Set([
        ts.SyntaxKind.StringLiteral,
        ts.SyntaxKind.NoSubstitutionTemplateLiteral,
        ts.SyntaxKind.TemplateHead,
        ts.SyntaxKind.TemplateMiddle,
        ts.SyntaxKind.TemplateTail,
      ]);
      const found = [];
      const visit = (node) => {
        if (literalKinds.has(node.kind)) {
          for (const match of node.text.matchAll(utility)) {
            found.push({
              line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
              literal: match[0],
            });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
      return found;
    },
  },
  {
    id: 'mixed-icon-families',
    advice:
      'choose one icon package per production file so one control does not mix glyph geometry',
    scan(source, file) {
      if (
        !file.startsWith('apps/web/') ||
        !['.ts', '.tsx'].includes(path.extname(file)) ||
        /\.(?:test|spec)\.tsx?$/.test(file)
      ) {
        return [];
      }
      const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
      const imports = sourceFile.statements.filter(ts.isImportDeclaration);
      const iconImports = imports.filter(
        (statement) =>
          ts.isStringLiteral(statement.moduleSpecifier) &&
          ['@agiworkforce/icons', 'lucide-react'].includes(statement.moduleSpecifier.text),
      );
      const families = new Set(iconImports.map((statement) => statement.moduleSpecifier.text));
      if (families.size < 2) return [];
      const secondImport = iconImports[1];
      return [
        {
          line:
            sourceFile.getLineAndCharacterOfPosition(secondImport.getStart(sourceFile)).line + 1,
          literal: '@agiworkforce/icons + lucide-react',
        },
      ];
    },
  },
  {
    id: 'inline-radius-literal',
    advice:
      'inline radii must consume the shared --corner-* ladder; use a token string instead of a private numeric radius',
    scan(source, file) {
      if (
        path.extname(file) !== '.tsx' ||
        /\.(?:test|spec)\.tsx$/.test(file) ||
        STANDALONE_RENDERERS.has(file)
      ) {
        return [];
      }
      const sourceFile = ts.createSourceFile(
        file,
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const found = [];
      const visit = (node) => {
        if (
          ts.isPropertyAssignment(node) &&
          INLINE_RADIUS_PROPERTIES.has(propertyName(node.name)) &&
          literalInlineRadius(node.initializer)
        ) {
          found.push({
            line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
            literal: node.getText(sourceFile),
          });
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
      return found;
    },
  },
  {
    id: 'inline-spacing-literal',
    advice:
      'inline spacing must consume the shared --space-* ladder; use a token string or a spacing utility instead of a private pixel value',
    scan(source, file) {
      if (
        path.extname(file) !== '.tsx' ||
        /\.(?:test|spec)\.tsx$/.test(file) ||
        STANDALONE_RENDERERS.has(file)
      ) {
        return [];
      }
      const sourceFile = ts.createSourceFile(
        file,
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const found = [];
      const visit = (node) => {
        if (
          ts.isPropertyAssignment(node) &&
          INLINE_SPACING_PROPERTIES.has(propertyName(node.name)) &&
          belongsToInlineStyle(node) &&
          literalInlineSpacing(node.initializer)
        ) {
          found.push({
            line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
            literal: node.getText(sourceFile),
          });
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
      return found;
    },
  },
  tagRule(
    ['div', 'span', 'li', 'td'],
    'clickable-div-without-semantics',
    'a click handler on a non-interactive element is invisible to the keyboard and to assistive technology; use a button, or give the element a role and a key handler',
    (tag) =>
      /\bonClick=/.test(tag) &&
      !/\brole=/.test(tag) &&
      !/\btabIndex=/.test(tag) &&
      !(DECORATIVE_OVERLAY.test(tag) && HIDDEN_FROM_AT.test(tag)) &&
      !PROPAGATION_ONLY.test(tag),
  ),
  tagRule(
    ['a', 'Link'],
    'unsafe-blank-target',
    'a new tab opened without rel="noopener noreferrer" hands the opener window to the destination',
    (tag) => /target=["'{]?_blank/.test(tag) && !/noopener/.test(tag),
  ),
  {
    id: 'outline-none-without-focus-ring',
    advice:
      'removing the focus outline without drawing a replacement leaves keyboard users with no idea where they are; pair it with focus-visible:ring or focus-visible:outline',
    scan(source, file) {
      if (path.extname(file) === '.css' || !['.ts', '.tsx'].includes(path.extname(file))) {
        return [];
      }
      const sourceFile = parseSource(source, file);
      const lines = source.split('\n');
      const reported = new Set();
      const found = [];
      const visit = (node) => {
        if (isStringLiteralPart(node)) {
          const start = node.getStart(sourceFile);
          for (const match of source.slice(start, node.getEnd()).matchAll(/\boutline-none\b/g)) {
            const line = sourceFile.getLineAndCharacterOfPosition(start + match.index).line;
            if (reported.has(line)) continue;
            const opening = owningOpeningElement(node);
            const element = opening ? opening.getText(sourceFile) : lines[line];
            if (FOCUS_REPLACEMENT.test(element) || NEVER_TABBED.test(element)) continue;
            if (opening) {
              if (scriptFocused(sourceFile, opening)) continue;
              if (
                enclosingOpeningTags(opening).some((tag) =>
                  FOCUS_WITHIN.test(tag.getText(sourceFile)),
                )
              ) {
                continue;
              }
            }
            reported.add(line);
            found.push({ line: line + 1, literal: 'outline-none' });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
      return found;
    },
  },
];

function absolute(rel) {
  return path.join(root, rel);
}

function walk(relDir, files = []) {
  const absDir = absolute(relDir);
  if (!fs.existsSync(absDir)) return files;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const rel = path.join(relDir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(rel, files);
    } else if (
      SOURCE_EXTENSIONS.has(path.extname(entry.name)) &&
      !/\.(test|spec)\.tsx?$/.test(entry.name) &&
      !/\.d\.ts$/.test(entry.name)
    ) {
      files.push(rel);
    }
  }
  return files;
}

function isExempt(file) {
  return EXEMPT_PREFIXES.some((prefix) => file.startsWith(prefix));
}

function scanSource(source, file) {
  const withoutBlockComments = source.replace(BLOCK_COMMENT_RE, (block) =>
    block.replace(/[^\n]/g, ' '),
  );
  const lines = withoutBlockComments.split('\n');
  const violations = [];
  let literalRanges = null;
  const stringLiteralRanges = () => {
    if (literalRanges === null) {
      literalRanges = [];
      if (['.ts', '.tsx'].includes(path.extname(file))) {
        const sourceFile = parseSource(withoutBlockComments, file);
        const collect = (node) => {
          if (isStringLiteralPart(node)) {
            literalRanges.push([node.getStart(sourceFile), node.getEnd()]);
          }
          ts.forEachChild(node, collect);
        };
        collect(sourceFile);
      }
    }
    return literalRanges;
  };
  let lineStart = 0;

  lines.forEach((line, index) => {
    const offset = lineStart;
    lineStart += line.length + 1;
    if (INLINE_COMMENT_RE.test(line)) return;
    const code = line.replace(/\/\/.*$/, '');

    for (const rule of RULES) {
      const extension = path.extname(file);
      if (rule.extensions ? !rule.extensions.has(extension) : extension === STYLESHEET_EXTENSION) {
        continue;
      }
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(code)) !== null) {
        const context = {
          inStringLiteral: () =>
            stringLiteralRanges().some(
              ([start, end]) => offset + match.index >= start && offset + match.index < end,
            ),
        };
        if (rule.predicate && !rule.predicate(match, code, context)) continue;
        violations.push({ file, line: index + 1, rule: rule.id, literal: match[0] });
      }
    }
  });

  return violations;
}

function scanFile(file) {
  const source = fs.readFileSync(absolute(file), 'utf8');
  const violations = scanSource(source, file);
  for (const rule of SOURCE_RULES) {
    for (const hit of rule.scan(source, file)) {
      violations.push({ file, line: hit.line, rule: rule.id, literal: hit.literal });
    }
  }
  return violations;
}

function baselineKey(v) {
  return `${v.file}:${v.rule}:${v.literal}`;
}

function loadBaseline() {
  const p = absolute(BASELINE_PATH);
  if (!fs.existsSync(p)) return { counts: new Map(), unreasoned: [] };
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  const counts = new Map();
  const rules = new Set();
  for (const v of data.violations) {
    const key = baselineKey(v);
    counts.set(key, (counts.get(key) || 0) + 1);
    rules.add(v.rule);
  }
  const reasons = data._reasons ?? {};
  const unreasoned = [...rules].filter((rule) => (reasons[rule] ?? '').trim().length < 60).sort();
  return { counts, unreasoned };
}

function writeBaseline(violations) {
  const byRule = {};
  for (const v of violations) byRule[v.rule] = (byRule[v.rule] || 0) + 1;

  const p = absolute(BASELINE_PATH);
  const previous = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};

  const payload = {
    _description:
      'Grandfathered web UI invariant violations, seeded at the start of the frontend redesign. ' +
      'New violations fail CI. This list only ever shrinks, every redesign phase should reduce ' +
      'it, and the redesign is not finished while it is non-empty. Do not add to it.',
    _reasons: previous._reasons ?? {},
    _counts: byRule,
    violations: violations.map((v) => ({ ...v })),
  };
  fs.writeFileSync(absolute(BASELINE_PATH), JSON.stringify(payload, null, 2) + '\n');
  console.log(`Baseline written: ${BASELINE_PATH} (${violations.length} grandfathered)`);
  for (const [rule, count] of Object.entries(byRule).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(count).padStart(5)}  ${rule}`);
  }
}

const allFiles = SOURCE_ROOTS.flatMap((dir) => walk(dir)).filter((f) => !isExempt(f));
const allViolations = allFiles.flatMap(scanFile);

if (JSON_OUT) {
  console.log(JSON.stringify(allViolations));
  process.exit(0);
}

if (WRITE_BASELINE) {
  writeBaseline(allViolations);
  process.exit(0);
}

const { counts: baseline, unreasoned } = loadBaseline();
const remaining = new Map(baseline);
const added = [];

for (const violation of allViolations) {
  const key = baselineKey(violation);
  const left = remaining.get(key) || 0;
  if (left > 0) remaining.set(key, left - 1);
  else added.push(violation);
}

if (SUMMARY) {
  const byRule = {};
  for (const v of allViolations) byRule[v.rule] = (byRule[v.rule] || 0) + 1;
  const baselineTotal = [...baseline.values()].reduce((a, b) => a + b, 0);
  console.log(`web UI invariants, ${allViolations.length} live, ${baselineTotal} baselined`);
  for (const [rule, count] of Object.entries(byRule).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(count).padStart(5)}  ${rule}`);
  }
}

if (unreasoned.length > 0) {
  console.error(
    `check:web-ui-invariants FAIL, ${unreasoned.length} baselined rule(s) carry no reason:\n`,
  );
  for (const rule of unreasoned) {
    console.error(`  ${rule}  -> add "_reasons.${rule}" saying why it is owed, not just allowed`);
  }
  process.exit(1);
}

if (added.length === 0) {
  const total = [...baseline.values()].reduce((a, b) => a + b, 0);
  console.log(`check:web-ui-invariants PASS, no new violations (${total} still baselined).`);
  process.exit(0);
}

console.error(`check:web-ui-invariants FAIL, ${added.length} new violation(s).\n`);
const adviceFor = Object.fromEntries([...RULES, ...SOURCE_RULES].map((r) => [r.id, r.advice]));
for (const v of added.slice(0, 40)) {
  console.error(`  ${v.file}:${v.line}  [${v.rule}]  ${v.literal}`);
  console.error(`    -> ${adviceFor[v.rule]}`);
}
if (added.length > 40) console.error(`  ... and ${added.length - 40} more`);
console.error('\nFix these rather than baselining them. The baseline only shrinks.\n');
process.exit(1);
