/** Every design token the website can use: its light and dark value, its owner and whether it is used. */
import path from 'node:path';

import ts from 'typescript';

import { collapse, leadingSentence, isTestPath } from './source.mjs';

const TOKENS_DIR = 'packages/ui/design-tokens/src';
const TOKENS_TS = `${TOKENS_DIR}/index.ts`;

/** The style sheets that define tokens for whole pages, in the order they are documented. */
export const TOKEN_SHEETS = [
  {
    file: `${TOKENS_DIR}/foundation.css`,
    title: 'Foundation, shared by every surface',
    about:
      'The canonical values. A component uses the roles (`--surface-*`, `--text-*`, `--rule-*`), never the raw colours they are made of.',
  },
  {
    file: `${TOKENS_DIR}/chat.css`,
    title: 'Chat, shared by the chat of every surface',
    about: 'What the shared chat components read. The pages inside the app use them too.',
  },
  {
    file: `${TOKENS_DIR}/tailwind.css`,
    title: 'Class names, shared',
    about:
      'Names that Tailwind turns into classes, such as `rounded-md` from `--radius-md`. Each one points at a foundation token. Tailwind writes the value into the class, so most of these names are not on the page as custom properties: use the class, not `var()`.',
  },
  {
    file: 'apps/web/app/globals.css',
    title: 'The web app on top of that',
    about:
      'What the web adds or maps for the signed-in pages: its class names, the `--agi-*` set of the pages marked `data-design="agi"`, and the measures of the chat column and of the desktop window.',
  },
  {
    file: 'apps/web/features/site/styles/tokens.css',
    title: 'The public site',
    about:
      'Valid only inside `[data-site]`. `--c-*` are its raw colours, `--s-*` its roles, `--art-*` the colours of its drawn pictures.',
  },
];

const GROUND = /^(?::root|html|@theme(?: inline)?|\[data-site\]|\[data-design='agi'\])$/;

/** Reads custom properties from a style sheet, each with the rules and media queries around it. */
export function readCustomProperties(css) {
  const found = [];
  const stack = [];
  let start = 0;
  let index = 0;
  const flush = (end) => {
    const match = /^\s*(--(?!tw-)[\w-]+)\s*:([\s\S]*)$/.exec(strip(css.slice(start, end)));
    if (match) {
      found.push({ name: match[1], value: tidy(match[2]), context: [...stack] });
    }
  };
  while (index < css.length) {
    const char = css[index];
    if (css.startsWith('/*', index)) {
      const end = css.indexOf('*/', index + 2);
      index = end === -1 ? css.length : end + 2;
      continue;
    }
    if (char === '"' || char === "'") {
      index += 1;
      while (index < css.length && css[index] !== char) index += css[index] === '\\' ? 2 : 1;
    } else if (char === '(') {
      // A url() or a function holds no declaration of its own.
      let depth = 1;
      while (depth > 0 && index + 1 < css.length) {
        index += 1;
        if (css[index] === '(') depth += 1;
        else if (css[index] === ')') depth -= 1;
        else if (css[index] === '"' || css[index] === "'") {
          const quote = css[index];
          index += 1;
          while (index < css.length && css[index] !== quote) index += css[index] === '\\' ? 2 : 1;
        }
      }
    } else if (char === ';') {
      flush(index);
      start = index + 1;
    } else if (char === '{') {
      stack.push(collapse(strip(css.slice(start, index))));
      start = index + 1;
    } else if (char === '}') {
      flush(index);
      stack.pop();
      start = index + 1;
    }
    index += 1;
  }
  return found;
}

function strip(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, ' ');
}

function tidy(value) {
  return collapse(value).replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
}

/** Splits a selector list at its top-level commas. */
function selectors(rule) {
  const parts = [];
  let depth = 0;
  let last = 0;
  for (let index = 0; index < rule.length; index += 1) {
    if ('(['.includes(rule[index])) depth += 1;
    else if (')]'.includes(rule[index])) depth -= 1;
    else if (rule[index] === ',' && depth === 0) {
      parts.push(rule.slice(last, index).trim());
      last = index + 1;
    }
  }
  return [...parts, rule.slice(last).trim()];
}

/** Which theme a declaration is for: both, light, dark, or a condition of its own. */
function themeOf(context) {
  const rules = context.filter((rule) => !/^@layer\b/.test(rule));
  const query = rules.find((rule) => rule.startsWith('@') && !/^@theme\b/.test(rule));
  const own = rules.filter((rule) => rule !== query);
  const list = selectors(own.at(-1) ?? '');
  const condition = [query, own.join(' ')].filter(Boolean).join(' ');
  if (query) return { themes: [], condition };
  if (list.every((rule) => GROUND.test(rule))) return { themes: ['base'], condition: null };
  const isDark = (rule) =>
    /^(?:\.dark|\[data-theme='dark'\](?: ?\[data-(?:site|design)[^\]]*\])?)$/.test(rule);
  const isLight = (rule) =>
    /^\[data-theme='light'\](?: ?\[data-(?:site|design)[^\]]*\])?$/.test(rule);
  const themes = [];
  if (list.some(isDark)) themes.push('dark');
  if (list.some(isLight)) themes.push('light');
  const rest = list.filter((rule) => !isDark(rule) && !isLight(rule));
  return { themes, condition: rest.length > 0 ? rest.join(', ') : null };
}

export function readSheet(workspace, file) {
  const tokens = new Map();
  for (const { name, value, context } of readCustomProperties(workspace.read(file))) {
    const token = tokens.get(name) ?? {
      name,
      file,
      base: null,
      light: null,
      dark: null,
      other: [],
    };
    tokens.set(name, token);
    const { themes, condition } = themeOf(context);
    for (const theme of themes) token[theme] = value;
    if (condition) token.other.push({ condition, value });
  }
  for (const token of tokens.values()) {
    token.light ??= token.base;
    token.dark ??= token.base;
  }
  return [...tokens.values()];
}

/** The first rule that matches a token's name says what it is for. */
const ROLES = [
  ['Colours of the drawn pictures', /^--art-/],
  ['Terminal colours', /terminal/],
  ['Raw colours', /^--(?:c|n|hue|neutral|brand|agi-mark-tone|accent-swatch)-/],
  ['Order of layers', /^--z-/],
  [
    'Movement',
    /(?:duration|curve|ease|animate|stagger|-dur-|^--s-(?:quick|move|enter|out|in-out)$)/,
  ],
  ['Shadows', /(?:shadow|elevation|lift|press-edge|ring-sheet|blur)/],
  ['Corners', /(?:corner|radius|^--s-r-)/],
  [
    'Type',
    /(?:font|-type-|^--type-|^--s-t-|^--s-(?:display|body|code)$|^--text-(?:display|h\d|caption|metadata|[123]$)|^--agi-text-|line-height|^--(?:sans|mono)$)/,
  ],
  [
    'Space, widths and heights',
    /(?:^--space-|spacing|gutter|measure|container|width|height|-pad-|inset|overhang|title-strip|-window-|^--agi-space|^--s-(?:wide|full|chapter|beat|bar|bar-gap|header)$|hairline)/,
  ],
  ['Code, diagrams and changes', /(?:code|mermaid|diff)/],
  ['Focus and choice', /(?:focus|(?:^--|-)ring(?:$|-)|selection|choice)/],
  ['Status', /(?:danger|destructive|success|warning|info|error|badge)/],
  [
    'Text',
    /(?:-text(?:$|-)|^--text|foreground|-ink|-fg(?:$|-)|^--s-(?:soft|quiet|tone)$|on-(?:fill|coal|solid|blue|surface|primary|secondary))/,
  ],
  ['Lines', /(?:border|rule|-line|field$|edge|^--s-field$)/],
  [
    'Actions and accents',
    /(?:accent|primary|secondary|action|button|switch|blue|link|solid|^--s-mark|auth-|agent$|select-arrow)/,
  ],
  [
    'Surfaces',
    /(?:surface|background|-bg|^--bg|card|popover|ground|paper|mist|cloud|sidebar|plate|scrim|wash|muted|chip|input|coal|sheet|great|square|bubble|loading|thinking|orb|scrollbar)/,
  ],
  ['Logo and mark', /(?:symbol|logo|-light-)/],
];

const ROLE_ORDER = [
  'Surfaces',
  'Text',
  'Lines',
  'Actions and accents',
  'Focus and choice',
  'Status',
  'Type',
  'Space, widths and heights',
  'Corners',
  'Shadows',
  'Movement',
  'Order of layers',
  'Code, diagrams and changes',
  'Terminal colours',
  'Logo and mark',
  'Raw colours',
  'Colours of the drawn pictures',
  'Other',
];

export function roleOf(name) {
  return ROLES.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Other';
}

/** The classes Tailwind makes from a name, by the first part of that name. */
const CLASS_PREFIXES = {
  color: [
    'bg',
    'text',
    'border',
    'border-t',
    'border-b',
    'border-l',
    'border-r',
    'border-s',
    'border-e',
    'border-x',
    'border-y',
    'ring',
    'ring-offset',
    'fill',
    'stroke',
    'from',
    'via',
    'to',
    'outline',
    'divide',
    'placeholder',
    'caret',
    'accent',
    'decoration',
    'shadow',
  ],
  text: ['text'],
  font: ['font'],
  container: ['max-w', 'min-w', 'w', 'basis', 'columns'],
  radius: [
    'rounded',
    'rounded-t',
    'rounded-b',
    'rounded-l',
    'rounded-r',
    'rounded-s',
    'rounded-e',
    'rounded-tl',
    'rounded-tr',
    'rounded-bl',
    'rounded-br',
    'rounded-ss',
    'rounded-se',
    'rounded-es',
    'rounded-ee',
  ],
  spacing: [
    'p',
    'px',
    'py',
    'pt',
    'pb',
    'pl',
    'pr',
    'ps',
    'pe',
    'm',
    'mx',
    'my',
    'mt',
    'mb',
    'ml',
    'mr',
    'ms',
    'me',
    'gap',
    'gap-x',
    'gap-y',
    'space-x',
    'space-y',
    'w',
    'h',
    'size',
    'min-w',
    'min-h',
    'max-w',
    'max-h',
    'inset',
    'inset-x',
    'inset-y',
    'top',
    'bottom',
    'left',
    'right',
    'start',
    'end',
    'scroll-m',
    'scroll-mt',
    'scroll-p',
    'basis',
  ],
  shadow: ['shadow'],
  blur: ['blur', 'backdrop-blur'],
  ease: ['ease'],
  'transition-duration': ['duration'],
  animate: ['animate'],
};

function classNames(name) {
  // A name such as --text-h1--line-height sets a part of the class text-h1.
  const base = name.replace(/^--/, '').replace(/--.*$/, '');
  for (const [space, prefixes] of Object.entries(CLASS_PREFIXES)) {
    if (base.startsWith(`${space}-`)) {
      return prefixes.map((prefix) => `${prefix}-${base.slice(space.length + 1)}`);
    }
  }
  return [];
}

const SOURCE = /\.(?:tsx?|css|mjs|mdx)$/;

/** Where each token is read, apart from where it is given a value. */
export function readUses(workspace) {
  const sheets = new Set(TOKEN_SHEETS.map(({ file }) => file));
  const uses = { web: new Set(), elsewhere: new Set(), classes: new Set(), built: [] };
  const files = [...workspace.list('apps/', SOURCE), ...workspace.list('packages/', SOURCE)].filter(
    (file) => !isTestPath(file) && !file.includes('/src-tauri/'),
  );
  for (const file of files) {
    const source = workspace.read(file);
    const inSheet = sheets.has(file) || file === TOKENS_TS;
    const onWeb =
      file.startsWith('apps/web/') || file.startsWith('packages/ui/') || !file.startsWith('apps/');
    const target = onWeb ? uses.web : uses.elsewhere;
    const text = file.endsWith('.css') ? strip(source) : source;
    for (const match of text.matchAll(/--[a-zA-Z][\w-]*/g)) {
      const end = match.index + match[0].length;
      if (/^['"`]?\]?\s*:/.test(text.slice(end, end + 3))) continue;
      // A token that points at another is no reader of its own; usesOf follows those.
      if (!inSheet || readsInARule(text, match.index)) target.add(match[0]);
    }
    if (onWeb && !inSheet) {
      for (const [name] of text.matchAll(/--[a-z][\w]*-[\w-]*(?:\$\{[^}]*\}[\w-]*)+/g)) {
        uses.built.push(new RegExp(`^${name.replace(/\$\{[^}]*\}/g, '[\\w-]+')}$`));
      }
    }
    if (onWeb && !inSheet) {
      for (const match of text.matchAll(/[a-z][\w]*(?:-[\w.]+)+/g)) uses.classes.add(match[0]);
    } else if (inSheet && file.endsWith('.css')) {
      for (const match of text.matchAll(/@apply ([^;]+);/g)) {
        for (const word of match[1].split(/\s+/))
          uses.classes.add(word.replace(/^.*:/, '').replace(/\/.*$/, ''));
      }
    }
  }
  return uses;
}

function readsInARule(text, index) {
  const start = Math.max(
    text.lastIndexOf(';', index),
    text.lastIndexOf('{', index),
    text.lastIndexOf('}', index),
  );
  return !/^\s*(?:--|['"]--)/.test(text.slice(start + 1, index));
}

/**
 * Says for every token whether something reads it. A token that only gives another one its value
 * counts as read when that other one is, so the answer is carried along the var() references.
 */
export function usesOf(sheets, uses) {
  const pointedAtBy = new Map();
  const names = new Set();
  for (const { tokens } of sheets) {
    for (const token of tokens) {
      names.add(token.name);
      const written = [token.light, token.dark, ...token.other.map(({ value }) => value)];
      for (const match of written.join(' ').matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (match[1] === token.name) continue;
        pointedAtBy.set(match[1], (pointedAtBy.get(match[1]) ?? new Set()).add(token.name));
      }
    }
  }
  const spread = (isRead) => {
    const through = new Map([...names].filter(isRead).map((name) => [name, null]));
    for (let grew = true; grew;) {
      grew = false;
      for (const name of names) {
        if (through.has(name)) continue;
        const reader = [...(pointedAtBy.get(name) ?? [])]
          .sort()
          .find((other) => through.has(other));
        if (reader) {
          through.set(name, reader);
          grew = true;
        }
      }
    }
    return through;
  };
  const web = spread(
    (name) =>
      uses.web.has(name) ||
      uses.built.some((pattern) => pattern.test(name)) ||
      classNames(name).some((word) => uses.classes.has(word)),
  );
  const elsewhere = spread((name) => uses.elsewhere.has(name));
  return (name) => {
    if (web.has(name)) return web.get(name) ? `Through \`${web.get(name)}\`` : 'Yes';
    return elsewhere.has(name) ? 'Other apps only' : 'No';
  };
}

function code(text) {
  const words = collapse(text).replace(/\|/g, '\\|');
  return words.includes('`') ? `\`\` ${words} \`\`` : `\`${words}\``;
}

const LONGEST_VALUE = 160;

function valueCell(value) {
  if (value === null) return 'not set';
  const words = collapse(value);
  return words.length > LONGEST_VALUE
    ? `${code(`${words.slice(0, LONGEST_VALUE)}...`)} (cut)`
    : code(words);
}

function themeCells(token) {
  if (token.light === null && token.dark === null) return ['only as in the last column', ''];
  if (token.light === token.dark) return [valueCell(token.light), 'same'];
  return [valueCell(token.light), valueCell(token.dark)];
}

export function readTokens(workspace) {
  const sheets = TOKEN_SHEETS.filter(({ file }) => workspace.has(file)).map((sheet) => ({
    ...sheet,
    tokens: readSheet(workspace, sheet.file),
  }));
  const useOf = usesOf(sheets, readUses(workspace));
  const owners = new Map();
  for (const sheet of sheets) {
    for (const token of sheet.tokens) {
      owners.set(token.name, [...(owners.get(token.name) ?? []), sheet.file]);
      token.role = roleOf(token.name);
      token.used = useOf(token.name);
    }
  }
  return { sheets, owners };
}

/** Raw values written more than once in one file and one role, equal in both themes. */
function repeated(sheet) {
  const groups = new Map();
  for (const token of sheet.tokens) {
    if (
      token.light === null ||
      token.other.length > 0 ||
      /var\(/.test(`${token.light}${token.dark}`)
    )
      continue;
    const key = [token.role, token.light, token.dark].join(' / ');
    groups.set(key, [...(groups.get(key) ?? []), token]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

function byRole(tokens) {
  return ROLE_ORDER.map((role) => ({
    role,
    tokens: tokens.filter((token) => token.role === role),
  })).filter((group) => group.tokens.length > 0);
}

function short(file) {
  return path.posix.basename(file);
}

export function renderTokens(workspace, header) {
  const { sheets, owners } = readTokens(workspace);
  const lines = [
    ...header,
    '# Design tokens',
    '',
    'Every CSS custom property and every exported value the website is drawn with, with its owner, its light and dark value and whether anything reads it. What the values mean and how they are used together is in `docs/architecture/web-frontend/design-system.md`; the rules for choosing one are in `docs/standards/ui-colour-and-interaction.md` and `docs/standards/public-site-design.md`.',
    '',
    '## How to read the tables',
    '',
    '- **Dark** says `same` when the token has one value for both themes. A token that points at another with `var()` can still look different, because the other one changes.',
    '- **Used** is `Yes` when a component, a page or a style rule of the web or of a shared package reads the token, by name or through a class such as `bg-card`. `Through` names a token that is read and takes its value from this one. `Other apps only` means that a surface other than the web reads it. `No` means that nothing in the repository does.',
    '- **Other values** lists the settings and places where the token changes apart from the theme, such as higher contrast or the desktop window.',
    '- The search reads names and class names as they are written. Read `No` as "not found", and search before you remove a token.',
    '',
    '| Set | Owner |',
    '| --- | --- |',
    ...sheets.map(({ title, file }) => `| [${title}](#${slug(title)}) | \`${file}\` |`),
    `| [Values for code](tokens-code.md) | \`${TOKENS_TS}\` |`,
    '| [Tokens of single components](#tokens-of-single-components) | the style sheet of the component |',
    '| [Unused, repeated and overridden tokens](#unused-repeated-and-overridden-tokens) | |',
    '',
  ];
  for (const sheet of sheets) {
    lines.push(`## ${sheet.title}`, '', `Owner: \`${sheet.file}\`. ${sheet.about}`, '');
    for (const { role, tokens } of byRole(sheet.tokens)) {
      const other = tokens.some((token) => token.other.length > 0);
      lines.push(
        `### ${role} (${short(sheet.file)})`,
        '',
        `| Token | Light | Dark | Used |${other ? ' Other values |' : ''}`,
        `| --- | --- | --- | --- |${other ? ' --- |' : ''}`,
        ...tokens.map((token) => {
          const [light, dark] = themeCells(token);
          const more = token.other
            .map(({ condition, value }) => `${valueCell(value)} in ${code(condition)}`)
            .join('<br>');
          return `| \`${token.name}\` | ${light} | ${dark} | ${token.used} |${other ? ` ${more} |` : ''}`;
        }),
        '',
      );
    }
  }
  lines.push(...renderLocal(workspace, owners));
  lines.push(...renderProblems(sheets, owners));
  return lines.join('\n');
}

function slug(title) {
  return title
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');
}

/** Runs the TypeScript owner of the tokens as plain JavaScript: it holds values and imports nothing. */
export async function readTokenValues(workspace) {
  const { outputText } = ts.transpileModule(workspace.read(TOKENS_TS), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

function flatten(value, prefix = '') {
  if (value === null || typeof value !== 'object') return [[prefix, String(value)]];
  if (Array.isArray(value) && value.every((entry) => typeof entry !== 'object')) {
    return [[prefix, value.join(', ')]];
  }
  return Object.entries(value).flatMap(([key, entry]) =>
    flatten(entry, prefix ? `${prefix}.${key}` : key),
  );
}

const LONGEST_LIST = 40;

function readersOf(workspace, name) {
  const pattern = new RegExp(`\\b${name}\\b`);
  const places = new Set();
  for (const file of [
    ...workspace.list('apps/', /\.(?:tsx?|mjs|cjs|js)$/),
    ...workspace.list('packages/', /\.tsx?$/),
  ]) {
    if (file === TOKENS_TS || isTestPath(file) || !pattern.test(workspace.read(file))) continue;
    places.add(
      file
        .split('/')
        .slice(0, file.startsWith('apps/') ? 2 : 3)
        .join('/'),
    );
  }
  return [...places].sort();
}

export function renderValues(workspace, values, header) {
  const tree = workspace.tree(TOKENS_TS);
  const lines = [
    ...header,
    '# Design tokens for code',
    '',
    `Owner: \`${TOKENS_TS}\`. For surfaces that cannot load a style sheet, such as the phone app and the panels of Chrome and VS Code, and for drawings made in code. The test \`theme-contrast.test.ts\` in \`apps/web/shared/components/__tests__/\` holds the copies equal to the style sheets in [tokens.md](tokens.md).`,
    '',
    '| Export | What it is | Read by |',
    '| --- | --- | --- |',
  ];
  const tables = [];
  for (const statement of tree.statements) {
    const flags = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
    if (!flags.some((flag) => flag.kind === ts.SyntaxKind.ExportKeyword)) continue;
    const name = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations[0].name.getText(tree)
      : statement.name?.text;
    if (!name) continue;
    const kind = ts.isVariableStatement(statement)
      ? null
      : ts.isFunctionDeclaration(statement)
        ? 'Function.'
        : 'Type.';
    const about = leadingSentence(tree, statement);
    const readers = readersOf(workspace, name);
    const inside = workspace.read(TOKENS_TS).split(new RegExp(`\\b${name}\\b`)).length > 2;
    const value = values[name];
    const entries = kind ? [] : flatten(value);
    const single = !kind && entries.length === 1 && entries[0][0] === '';
    const words = [
      kind,
      single ? valueCell(entries[0][1]) : null,
      about?.replace(/\|/g, '\\|'),
      !kind && !single ? `Values: [${name}](#${name.toLowerCase()}).` : null,
    ].filter(Boolean);
    lines.push(
      `| \`${name}\` | ${words.join(' ')} | ${readers.length > 0 ? readers.map((place) => `\`${place}\``).join(', ') : inside ? 'this file only' : 'nothing'} |`,
    );
    if (!kind && !single) tables.push({ name, value, entries });
  }
  lines.push('');
  for (const { name, value, entries } of tables) {
    lines.push(`### ${name}`, '');
    const themed =
      !Array.isArray(value) &&
      Object.keys(value).sort().join() === 'dark,light' &&
      typeof value.light === 'object';
    if (themed) {
      const light = new Map(flatten(value.light));
      const dark = new Map(flatten(value.dark));
      const names = [...new Set([...light.keys(), ...dark.keys()])];
      lines.push('| Value | Light | Dark |', '| --- | --- | --- |');
      for (const key of names) {
        const [a, b] = [light.get(key) ?? null, dark.get(key) ?? null];
        lines.push(`| \`${key}\` | ${valueCell(a)} | ${a === b ? 'same' : valueCell(b)} |`);
      }
    } else if (entries.every(([, text]) => text.length <= LONGEST_LIST) && entries.length <= 24) {
      lines.push(entries.map(([key, text]) => `\`${key}\`: ${code(text)}`).join(', '));
    } else {
      lines.push('| Value | Is |', '| --- | --- |');
      for (const [key, text] of entries) lines.push(`| \`${key}\` | ${valueCell(text)} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Custom properties that a single component gives itself, by its style sheet. */
function renderLocal(workspace, owners) {
  const sheets = new Set(TOKEN_SHEETS.map(({ file }) => file));
  const lines = [
    '## Tokens of single components',
    '',
    'Custom properties a component sets for itself. They are not design tokens: another component does not read them, and their values are in the file named here. A name in bold is a token of the tables above that the component gives another value inside itself.',
    '',
    '| Style sheet | Custom properties |',
    '| --- | --- |',
  ];
  for (const file of [
    ...workspace.list('apps/web/', /\.css$/),
    ...workspace.list('packages/ui/', /\.css$/),
  ]) {
    if (sheets.has(file)) continue;
    const names = [
      ...new Set(readCustomProperties(workspace.read(file)).map(({ name }) => name)),
    ].sort();
    if (names.length === 0) continue;
    lines.push(
      `| \`${file}\` | ${names.map((name) => (owners.has(name) ? `**\`${name}\`**` : `\`${name}\``)).join(', ')} |`,
    );
  }
  return [...lines, ''];
}

function renderProblems(sheets, owners) {
  const lines = ['## Unused, repeated and overridden tokens', ''];
  lines.push('### Nothing reads these', '');
  for (const sheet of sheets) {
    const none = sheet.tokens
      .filter((token) => token.used === 'No')
      .map((token) => `\`${token.name}\``);
    lines.push(`- \`${sheet.file}\`: ${none.length > 0 ? none.join(', ') : 'none'}.`);
  }
  lines.push('', '### Read by other apps and not by the web', '');
  for (const sheet of sheets) {
    const own = sheet.tokens
      .filter((token) => token.used === 'Other apps only')
      .map((token) => `\`${token.name}\``);
    lines.push(`- \`${sheet.file}\`: ${own.length > 0 ? own.join(', ') : 'none'}.`);
  }
  lines.push(
    '',
    '### The same value written more than once',
    '',
    'Tokens of one file and one role whose written value is equal in both themes. Two roles may agree today and part tomorrow, so an entry here is a question, not a fault.',
    '',
  );
  for (const sheet of sheets) {
    for (const group of repeated(sheet)) {
      const [first] = group;
      const value =
        first.light === first.dark
          ? valueCell(first.light)
          : `${valueCell(first.light)} light, ${valueCell(first.dark)} dark`;
      lines.push(
        `- ${short(sheet.file)}, ${first.role.toLowerCase()}: ${group.map((token) => `\`${token.name}\``).join(', ')} are ${value}.`,
      );
    }
  }
  lines.push(
    '',
    '### One name, more than one owner',
    '',
    'The web loads these files in the order of the table at the top, so the later one decides on its pages. The values are in the tables above.',
    '',
    '| Token | Given a value in |',
    '| --- | --- |',
  );
  for (const [name, files] of owners) {
    if (files.length > 1)
      lines.push(`| \`${name}\` | ${files.map((file) => `\`${file}\``).join(', ')} |`);
  }
  lines.push('');
  return lines;
}
