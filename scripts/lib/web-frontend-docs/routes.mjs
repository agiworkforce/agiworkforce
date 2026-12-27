/** Every page of the web app: facts read from its files, joined with the notes people wrote. */
import path from 'node:path';

import ts from 'typescript';

import { addTests, testWords } from './page-tests.mjs';
import { collapse, propertyName } from './source.mjs';

const WEB = 'apps/web';
const APP_DIR = `${WEB}/app`;
const PROXY_FILE = `${WEB}/proxy.ts`;
const PRODUCT_ROUTES_FILE = 'packages/contracts/types/src/product-routes.ts';
const NEXT_CONFIG_FILE = `${WEB}/next.config.ts`;
export const NOTES_DIR = 'docs/architecture/web-frontend/routes';

const KNOWN = ['Seen', 'Read', 'Unverified'];
const TEXT_FIELDS = ['name', 'purpose', 'needs', 'responsive'];
const PAGE_FIELDS = new Set([...TEXT_FIELDS, 'actions', 'known']);
const REDIRECT_FIELDS = new Set(['redirectsTo', 'purpose']);
const COMPONENTS_SHOWN = 12;
const MAX_HOPS = 12;

/** Where a page goes while nobody has written its note yet. A note's own file decides afterwards. */
const AREA_PREFIXES = [
  ['chat', ['/chat', '/quick-ask', '/share', '/shared-artifact']],
  [
    'account',
    [
      '/admin',
      '/auth',
      '/billing',
      '/code',
      '/connect',
      '/dev',
      '/developers',
      '/device-auth',
      '/github',
      '/invite',
      '/login',
      '/models',
      '/open',
      '/operator',
      '/pair',
      '/payment-failure',
      '/recover',
      '/session-expired',
      '/settings',
      '/signup',
      '/slack',
      '/tasks',
      '/trial',
      '/upgrade',
      '/welcome',
      '/workspace',
    ],
  ],
];

function under(route, prefix) {
  return route === prefix || route.startsWith(`${prefix}/`) || route.startsWith(`${prefix}.`);
}

function guessArea(route) {
  const match = AREA_PREFIXES.find(([, prefixes]) =>
    prefixes.some((prefix) => under(route, prefix)),
  );
  return match ? match[0] : 'public';
}

/** The address Next.js serves a page file at. */
export function routeOf(file) {
  const segments = path.posix
    .dirname(file)
    .slice(APP_DIR.length)
    .split('/')
    .filter((segment) => segment && !/^\(.*\)$/.test(segment) && !segment.startsWith('@'));
  return `/${segments.join('/')}`;
}

function folderChain(file) {
  const parts = path.posix.dirname(file).split('/');
  const chain = [];
  for (let length = APP_DIR.split('/').length; length <= parts.length; length += 1) {
    chain.push(parts.slice(0, length).join('/'));
  }
  return chain;
}

function nearest(workspace, chain, name) {
  for (const folder of [...chain].reverse()) {
    if (workspace.has(`${folder}/${name}`)) return `${folder}/${name}`;
  }
  return null;
}

function stringArray(workspace, file, name) {
  const declaration = workspace.declaration(file, name);
  let value = declaration?.initializer;
  while (value && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))) {
    value = value.expression;
  }
  if (!value || !ts.isArrayLiteralExpression(value)) {
    throw new Error(`${file}: ${name} is not a list this generator can read`);
  }
  return value.elements.map((element) => {
    const text = workspace.constantText(file, element);
    if (text === null) throw new Error(`${file}: ${name} holds a value that is not a constant`);
    return text;
  });
}

/** What the proxy does before a page is reached. Reads proxy.ts, so a change there shows here. */
export function readProxy(workspace) {
  const source = workspace.read(PROXY_FILE);
  const constant = (name) =>
    /^['"]/.test(name)
      ? name.slice(1, -1)
      : workspace.constantText(PROXY_FILE, workspace.declaration(PROXY_FILE, name)?.initializer);

  if (!/isProtectedAppRoute\s*=[^;]*PRODUCT_ROUTE_PREFIXES/.test(source)) {
    throw new Error(
      `${PROXY_FILE}: the sign-in rule is no longer built from PRODUCT_ROUTE_PREFIXES`,
    );
  }
  const exceptions = [
    ...source.matchAll(
      /isProtectedAppRoute\(request\) &&\s*!hasBrowserSessionCookie\(request\) &&\s*request\.nextUrl\.pathname !== (\w+)/g,
    ),
  ].map((match) => constant(match[1]));

  const targets = new Map(
    [
      ...source.matchAll(
        /function (build\w+)\([^)]*\)[^{]*\{\s*return buildProductRewriteResponse\(request, (\w+)\)/g,
      ),
    ].map((match) => [match[1], constant(match[2])]),
  );
  const rewrites = new Map(
    [
      ...source.matchAll(/nextUrl\.pathname === ('[^']*'|\w+)\) return (build\w+)\(request\)/g),
    ].flatMap((match) =>
      targets.has(match[2]) ? [[constant(match[1]), targets.get(match[2])]] : [],
    ),
  );
  return {
    prefixes: stringArray(workspace, PRODUCT_ROUTES_FILE, 'PRODUCT_ROUTE_PREFIXES'),
    exceptions,
    rewrites,
  };
}

const SERVER_IDENTITY = /\b(?:getRequestIdentity|getCurrentUserRlsDb)\(/;
const REFUSES_SIGNED_OUT =
  /if \(!(?:userId|subject|scoped)\b[^)]*\)[\s\S]{0,40}?(?:redirect|notFound)\(/;
const BROWSER_IDENTITY = /\buse(?:CurrentUser|Session)\(/;

/** Names of the checks beyond "is somebody signed in", in the order they are met. */
const EXTRA_CHECKS = [
  [/\brefusedAccountScreen\(/, 'the account is not refused'],
  [/\brequireCurrentTermsAcceptance\(/, 'the current terms are accepted'],
  [/\brequireAdultEligibility\(/, 'the person is confirmed as an adult'],
  [
    /\bopenAccountPages\(/,
    'the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`)',
  ],
  [/\bassertAccountActive\(/, 'the account is active'],
  [/\brequireOrgAdminPage\(/, 'a workspace admin or a platform admin (`requireOrgAdminPage`)'],
  [/\brequireSupportDeskPage\(/, 'a support role (`requireSupportDeskPage`)'],
  [/\brequireImprovementPage\(/, 'an improvement role (`requireImprovementPage`)'],
  [/\brequireCeoStaffPage\(/, 'a platform admin (`requireCeoStaffPage`)'],
  [/\brequireRoleStaffPage\(/, 'the staff role in the address (`requireRoleStaffPage`)'],
  [/NODE_ENV'?\]? === 'production'\) (?:\{\s*)?notFound\(/, 'a development build'],
];

function extraChecks(workspace, files) {
  const found = [];
  for (const file of files) {
    const source = workspace.read(file);
    for (const [pattern, words] of EXTRA_CHECKS) {
      if (pattern.test(source) && !found.includes(words)) found.push(words);
    }
  }
  const page = workspace.read(files.at(-1));
  if (/\brequire\w+Page\(/.test(page)) return found;
  if (/\bisPlatformAdmin\(/.test(page)) found.push('a platform admin (`isPlatformAdmin`)');
  const right = /\broleHasCapability\([^,()]+,\s*'([^']+)'\)/.exec(page)?.[1];
  if (right) found.push(`a platform admin or a member of staff with the right \`${right}\``);
  return found;
}

/** A file of the app folder, named from the web app's own folder. */
function shortPath(file) {
  return file.startsWith(`${WEB}/`) ? file.slice(WEB.length + 1) : file;
}

/** Who may open the page, and which file decides. */
function signIn(workspace, page, layouts, proxy) {
  const source = workspace.read(page.file);
  const listed = proxy.prefixes.some((prefix) => under(page.route, prefix));
  const excepted = proxy.exceptions.includes(page.route);
  const guard = layouts.find((file) => /\bsessionExpiredRedirect\(/.test(workspace.read(file)));
  const layout = guard ? `\`${shortPath(guard)}\`` : null;

  if (listed && excepted && guard && /<GuestChat\b/.test(workspace.read(guard))) {
    return {
      answer: 'Not always',
      why: `the proxy lets this one address through, and ${layout} shows the guest chat while it is open; otherwise it sends the visitor to sign in`,
    };
  }
  if (guard) {
    return {
      answer: 'Yes',
      why: listed ? `the proxy and ${layout} check it` : `${layout} checks it`,
    };
  }
  const helper = /\brequire\w+Page\(/.test(source);
  const ownCheck = SERVER_IDENTITY.test(source) && REFUSES_SIGNED_OUT.test(source);
  if (ownCheck || helper) {
    return {
      answer: 'Yes',
      why: listed ? 'the proxy and the page check it' : 'the page checks it',
    };
  }
  if (listed) {
    return {
      answer: 'Yes',
      why: page.onlyRedirects
        ? 'the proxy checks only that a session cookie is there; the page it leads to decides the rest'
        : 'the proxy checks only that a session cookie is there; the requests of the page check the session',
    };
  }
  const rewrite = proxy.rewrites.get(page.route);
  if (rewrite) {
    return { answer: 'No', why: `a signed-in person sees \`${rewrite}\` at this address` };
  }
  if (SERVER_IDENTITY.test(source)) {
    return {
      answer: 'No',
      why: 'the page reads the session when there is one and answers accordingly',
    };
  }
  if (usesBrowserIdentity(workspace, page.file)) {
    return {
      answer: 'To finish',
      why: 'anyone can open it; the page asks for sign-in where it needs one',
    };
  }
  return { answer: 'No', why: null };
}

function usesBrowserIdentity(workspace, file) {
  if (BROWSER_IDENTITY.test(workspace.read(file))) return true;
  const shell = /\/(?:layout|site|components\/system)\//;
  return renderedComponents(workspace, file).some(
    (component) =>
      !shell.test(component.file) && BROWSER_IDENTITY.test(workspace.read(component.file)),
  );
}

/** Components of this repository a page puts on the screen, in the order it names them. */
export function renderedComponents(workspace, file) {
  const tree = workspace.tree(file);
  const names = [];
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText(tree);
      if (/^[A-Z]\w*$/.test(name) && !names.includes(name)) names.push(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  const imports = workspace.imports(file);
  return names.flatMap((name) => {
    const imported = imports.get(name);
    if (!imported) return [];
    const origin = workspace.origin(workspace.resolve(file, imported.specifier), imported.name);
    return origin?.file.endsWith('.tsx') ? [{ name, file: origin.file }] : [];
  });
}

/** A page that has no markup of its own and always sends the visitor somewhere else. */
export function onlyRedirects(workspace, file) {
  const tree = workspace.tree(file);
  let markup = false;
  let sends = false;
  const visit = (node) => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) {
      markup = true;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      /^(?:permanentRedirect|redirect)$/.test(node.expression.text)
    ) {
      sends = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return sends && !markup;
}

/** The title is set, in a form that syntax alone does not answer. */
const UNREAD = Symbol('unread');
const NAME_OF_PRODUCT = new Set(['APP_PAGE_TITLE_METADATA', 'NEW_CHAT_METADATA']);

/** What an expression says about the title: words or a rule, null when it says nothing, or UNREAD. */
function objectTitle(workspace, file, node, hops = 0) {
  let value = node;
  while (value && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))) {
    value = value.expression;
  }
  if (!value || hops > MAX_HOPS) return UNREAD;
  if (ts.isCallExpression(value)) {
    const first = value.arguments[0];
    return first && ts.isObjectLiteralExpression(first)
      ? objectTitle(workspace, file, first, hops + 1)
      : (titleWords(workspace, file, first) ?? UNREAD);
  }
  if (ts.isIdentifier(value)) {
    if (NAME_OF_PRODUCT.has(value.text)) return { text: null, rule: 'the name of the product' };
    const found = workspace.lookup(file, value.text);
    return found?.node && ts.isVariableDeclaration(found.node)
      ? objectTitle(workspace, found.file, found.node.initializer, hops + 1)
      : UNREAD;
  }
  if (!ts.isObjectLiteralExpression(value)) return UNREAD;
  // The last title wins, whether it is written out or spread in from a helper.
  for (const property of [...value.properties].reverse()) {
    if (ts.isPropertyAssignment(property) && propertyName(property.name) === 'title') {
      const inner = property.initializer;
      return ts.isObjectLiteralExpression(inner)
        ? (defaultTitle(workspace, file, inner) ?? UNREAD)
        : titleWords(workspace, file, inner);
    }
    if (ts.isShorthandPropertyAssignment(property) && property.name.text === 'title') {
      return UNREAD;
    }
    if (ts.isSpreadAssignment(property)) {
      const spread = objectTitle(workspace, file, property.expression, hops + 1);
      if (spread) return spread;
    }
  }
  return null;
}

function defaultTitle(workspace, file, node) {
  for (const key of ['absolute', 'default']) {
    const property = node.properties.find(
      (entry) => ts.isPropertyAssignment(entry) && propertyName(entry.name) === key,
    );
    if (property) return titleWords(workspace, file, property.initializer);
  }
  return null;
}

function titleWords(workspace, file, node) {
  if (!node) return null;
  const text = workspace.constantText(file, node);
  return text === null
    ? { text: null, rule: `\`${collapse(node.getText(workspace.tree(file)))}\`` }
    : { text, rule: null };
}

function titleOf(workspace, chainFiles) {
  for (const file of [...chainFiles].reverse()) {
    const { named, declarations } = workspace.exportsOf(file);
    if (named.has('generateMetadata')) {
      return {
        text: null,
        rule: `built for each address by \`generateMetadata\` in \`${shortPath(file)}\``,
      };
    }
    if (!named.has('metadata')) continue;
    const declaration = declarations.get('metadata');
    const title = objectTitle(workspace, file, declaration?.initializer);
    if (title === UNREAD) {
      return {
        text: null,
        rule: `set in \`${shortPath(file)}\`, in a form this list cannot read`,
      };
    }
    if (title) return { ...title, from: file };
  }
  return { text: null, rule: 'not set' };
}

function rendering(workspace, file) {
  const source = workspace.read(file);
  const { declarations, named } = workspace.exportsOf(file);
  const parts = [/^\s*['"]use client['"]/.test(source) ? 'In the browser' : 'On the server'];
  const dynamic = workspace.constantText(file, declarations.get('dynamic')?.initializer);
  if (named.has('dynamic') && dynamic) parts.push(`\`dynamic\` is \`${dynamic}\``);
  if (named.has('revalidate')) {
    parts.push(`\`revalidate\` is \`${declarations.get('revalidate').initializer.getText()}\``);
  }
  if (named.has('generateStaticParams'))
    parts.push('its addresses are listed by `generateStaticParams`');
  return parts.join('; ');
}

export function readRoutes(workspace) {
  const proxy = readProxy(workspace);
  const files = workspace.list(`${APP_DIR}/`, /(?:^|\/)page\.tsx$/);
  const pages = files.map((file) => {
    const chain = folderChain(file);
    const layouts = chain
      .map((folder) => `${folder}/layout.tsx`)
      .filter((layout) => workspace.has(layout));
    const page = {
      file,
      route: routeOf(file),
      layouts,
      onlyRedirects: onlyRedirects(workspace, file),
    };
    return {
      ...page,
      signIn: signIn(workspace, page, layouts, proxy),
      checks: extraChecks(workspace, [...layouts, file]),
      loading: nearest(workspace, chain, 'loading.tsx'),
      error: nearest(workspace, chain, 'error.tsx'),
      notFound: nearest(workspace, chain, 'not-found.tsx'),
      title: titleOf(workspace, [...layouts, file]),
      components: renderedComponents(workspace, file),
      rendering: rendering(workspace, file),
    };
  });
  return { pages: addTests(workspace, pages).sort((a, b) => compare(a.route, b.route)), proxy };
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The `redirects()` of next.config.ts as written there. */
export function readRedirects(workspace) {
  const tree = workspace.tree(NEXT_CONFIG_FILE);
  const found = [];
  const visit = (node, inside) => {
    const here =
      inside || (ts.isMethodDeclaration(node) && propertyName(node.name) === 'redirects');
    if (here && ts.isObjectLiteralExpression(node)) {
      const field = (name) =>
        node.properties.find(
          (entry) => ts.isPropertyAssignment(entry) && propertyName(entry.name) === name,
        )?.initializer;
      const from = workspace.constantText(NEXT_CONFIG_FILE, field('source'));
      const to = workspace.constantText(NEXT_CONFIG_FILE, field('destination'));
      if (from && to) {
        const host =
          field('has')
            ?.getText(tree)
            .match(/value: '([^']+)'/)?.[1] ?? null;
        found.push({
          from: host ? `${host}${from}` : from,
          to,
          permanent: field('permanent')?.kind === ts.SyntaxKind.TrueKeyword,
        });
        return;
      }
    }
    ts.forEachChild(node, (child) => visit(child, here));
  };
  visit(tree, false);
  return found;
}

/** Reads the notes and says what is wrong with them, page by page. */
export function readNotes(workspace, pages) {
  const notes = new Map();
  const problems = [];
  const byRoute = new Map(pages.map((page) => [page.route, page]));
  for (const file of workspace.list(`${NOTES_DIR}/`, /\.json$/)) {
    const area = path.posix.basename(file, '.json');
    let entries;
    try {
      entries = JSON.parse(workspace.read(file));
    } catch (error) {
      problems.push(`${file}: not valid JSON (${error.message})`);
      continue;
    }
    for (const [route, note] of Object.entries(entries)) {
      if (notes.has(route)) {
        problems.push(`${file}: ${route} already has a note in ${notes.get(route).file}`);
        continue;
      }
      notes.set(route, { area, file, note });
      const page = byRoute.get(route);
      if (!page) problems.push(`${file}: ${route} has a note and no page`);
      else problems.push(...noteProblems(note, page).map((words) => `${file}: ${route} ${words}`));
    }
  }
  for (const page of pages) {
    if (!notes.has(page.route)) problems.push(`${page.file}: ${page.route} has no note`);
  }
  return { notes, problems };
}

function filled(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function noteProblems(note, page) {
  if (note === null || typeof note !== 'object' || Array.isArray(note)) return ['is not an object'];
  const problems = [];
  const redirect = 'redirectsTo' in note;
  if (page.onlyRedirects && !redirect) {
    problems.push('only redirects, so its note needs "redirectsTo" and "purpose" alone');
  }
  const allowed = redirect ? REDIRECT_FIELDS : PAGE_FIELDS;
  for (const key of Object.keys(note)) {
    if (!allowed.has(key))
      problems.push(`has the field "${key}", which the generator does not read`);
  }
  if (redirect) {
    for (const key of REDIRECT_FIELDS) {
      if (!filled(note[key])) problems.push(`needs "${key}"`);
    }
    return problems;
  }
  for (const key of TEXT_FIELDS) {
    if (!filled(note[key])) problems.push(`needs "${key}"`);
  }
  if (!Array.isArray(note.actions) || !note.actions.every(filled)) {
    problems.push('needs "actions", a list of sentences');
  }
  if (!KNOWN.includes(note.known)) problems.push(`needs "known", one of ${KNOWN.join(', ')}`);
  return problems;
}

export function areaOf(page, notes) {
  return notes.get(page.route)?.area ?? guessArea(page.route);
}

const MISSING = 'note missing';

/** Tests come and go without the page changing, so the check does not compare this line. */
export const TESTS_LINE = '- **Tests:** ';

function cell(text) {
  return collapse(text).replace(/\|/g, '\\|');
}

function sentence(text) {
  const words = collapse(text);
  return /[.!?]$/.test(words) ? words : `${words}.`;
}

function link(file, label, depth) {
  return `[${label}](${'../'.repeat(depth)}${file})`;
}

function anchor(route) {
  return `page-${
    route === '/'
      ? 'home'
      : route
          .slice(1)
          .replace(/[^a-z0-9]+/gi, '-')
          .replace(/-+$/, '')
  }`;
}

const AREA_TITLES = {
  public: 'Public pages',
  chat: 'Chat pages',
  account: 'Account, settings, workspace, admin and Code pages',
};

export function areaTitle(area) {
  return AREA_TITLES[area] ?? area;
}

function boundaryWords(page) {
  const part = (label, file) => `${label} ${file ? `\`${shortPath(file)}\`` : 'none'}`;
  return [
    part('loading', page.loading),
    part('error', page.error),
    part('not found', page.notFound),
  ].join('; ');
}

function titleSentence(title) {
  if (title.text === null) return title.rule;
  const words = `"${collapse(title.text)}"`;
  return title.from === `${APP_DIR}/layout.tsx`
    ? `none of its own; the site's default is ${words}`
    : words;
}

function pageBlock(page, entry, depth) {
  const note = entry?.note ?? null;
  const lines = [`<a id="${anchor(page.route)}"></a>`, ''];
  const heading = note?.name ?? (note?.redirectsTo ? 'Redirect' : MISSING);
  lines.push(`### \`${page.route}\` ${heading}`, '');
  if (note?.redirectsTo) {
    lines.push(sentence(note.purpose), '');
    lines.push(`- **Sends the visitor to:** ${collapse(note.redirectsTo)}`);
  } else {
    lines.push(note?.purpose ? sentence(note.purpose) : `Purpose: ${MISSING}.`, '');
    if (note?.actions?.length) {
      lines.push('- **A person can:**', ...note.actions.map((action) => `  - ${collapse(action)}`));
    } else {
      lines.push(`- **A person can:** ${note ? 'read it; it has no control of its own' : MISSING}`);
    }
    lines.push(`- **Needs:** ${note?.needs ? sentence(note.needs) : MISSING}`);
    lines.push(
      `- **On a narrow window:** ${note?.responsive ? sentence(note.responsive) : MISSING}`,
    );
  }
  const { answer, why } = page.signIn;
  lines.push(`- **Sign-in:** ${answer}${why ? `: ${why}` : ''}.`);
  if (page.checks.length > 0) lines.push(`- **Also checked:** ${page.checks.join('; ')}.`);
  if (!note?.redirectsTo) {
    lines.push(`- **Title:** ${titleSentence(page.title)}`);
  }
  lines.push(`- **Layouts:** ${page.layouts.map((file) => `\`${shortPath(file)}\``).join(' > ')}`);
  lines.push(`- **Boundaries:** ${boundaryWords(page)}`);
  if (page.components.length > 0) {
    const shown = page.components.slice(0, COMPONENTS_SHOWN);
    const more = page.components.length - shown.length;
    lines.push(
      `- **Built from:** ${shown.map(({ name, file }) => link(file, `\`${name}\``, depth)).join(', ')}${more > 0 ? ` and ${more} more` : ''}`,
    );
  }
  lines.push(`- **Rendered:** ${page.rendering}`);
  if (!note?.redirectsTo) lines.push(`${TESTS_LINE}${testWords(page.tests)}`);
  lines.push(`- **Page file:** ${link(page.file, `\`${page.file}\``, depth)}`);
  if (!note?.redirectsTo) lines.push(`- **Known:** ${note?.known ?? MISSING}`);
  lines.push('');
  return lines;
}

export function renderArea(area, pages, notes, header, depth = 3) {
  return [
    ...header,
    `# ${areaTitle(area)}`,
    '',
    `One entry for each page. The list of all pages, how the sign-in answer is found and what the words mean are in [routes.md](routes.md). The words of an entry come from \`${NOTES_DIR}/${area}.json\`, the rest from the code.`,
    '',
    ...pages.flatMap((page) => pageBlock(page, notes.get(page.route), depth)),
  ].join('\n');
}

export function areaFile(area) {
  return `routes-${area}.md`;
}

export function renderIndex({ areas, notes, proxy, redirects, header }) {
  const lines = [
    ...header,
    '# Pages and routes',
    '',
    `Every \`page.tsx\` under \`${APP_DIR}\`, by area. Open a page's entry for its actions, dependencies, layouts, components and files. What a page looks like and how its controls behave is described in \`docs/architecture/web-frontend/\`; the addresses under \`/api\` are in \`docs/standards/http-api-surface.md\`.`,
    '',
    '## How to read this list',
    '',
    `- **Sign-in** is read from the code that decides it. First \`${PROXY_FILE}\`: \`isProtectedAppRoute\` sends a visitor without a session cookie to sign in when the address starts with one of \`PRODUCT_ROUTE_PREFIXES\` in \`${PRODUCT_ROUTES_FILE}\`. The proxy only looks whether the cookie is there. Then the layouts of the page: one that calls \`sessionExpiredRedirect\` reads the session on the server and refuses without one. Then the page itself.`,
    '- **To finish** means that anybody can open the page and it asks for sign-in at the step that needs one.',
    '- **Known** says how the entry was checked. Seen: somebody looked at the page in the running app. Read: from the code only. Unverified: neither.',
    '- **Boundaries** are the nearest `loading.tsx`, `error.tsx` and `not-found.tsx` in the folder of the page or above it. An error in the root layout itself is caught by `global-error.tsx`.',
    `- **Title** is the one the code writes. What a layout or a helper adds to it, such as the name of the site, is left out.`,
    '- **Tests** names test files beside the page and browser tests that contain its address, in `apps/web/e2e`. A test that takes its addresses from a list in the code, as the public matrix does, is not found this way. Naming an address is less than testing a page: open the test to see what it proves, and see `docs/architecture/web-frontend/quality.md` for what each kind is worth. The line is as old as the last render.',
    '- **Layouts** are listed from the root to the page. Their paths, and those of the boundaries, start at `apps/web`.',
    '',
    '### What the proxy protects',
    '',
    `The prefixes, each with everything below it: ${proxy.prefixes.map((prefix) => `\`${prefix}\``).join(', ')}.`,
    '',
    `Let through although it is on the list: ${proxy.exceptions.map((route) => `\`${route}\``).join(', ')}.`,
    '',
    'A signed-in person gets the product at these public addresses, without a change of the address:',
    '',
    '| Address | Shows |',
    '| --- | --- |',
    ...[...proxy.rewrites].map(([from, to]) => `| \`${from}\` | \`${to}\` |`),
    '',
  ];
  for (const { area, pages } of areas) {
    lines.push(
      `## ${areaTitle(area)}`,
      '',
      `Entries: [${areaFile(area)}](${areaFile(area)}).`,
      '',
      '| Path | Page | Sign-in | Known |',
      '| --- | --- | --- | --- |',
      ...pages.map((page) => {
        const note = notes.get(page.route)?.note;
        const name = note?.redirectsTo
          ? `Goes to ${collapse(note.redirectsTo)}`
          : (note?.name ?? MISSING);
        const known = note?.redirectsTo ? 'Redirect' : (note?.known ?? MISSING);
        return `| [\`${page.route}\`](${areaFile(area)}#${anchor(page.route)}) | ${cell(name)} | ${page.signIn.answer} | ${known} |`;
      }),
      '',
    );
  }
  lines.push(
    '## Old and short addresses',
    '',
    `Answered by \`redirects()\` in \`${NEXT_CONFIG_FILE}\` before any page. Permanent ones are cached by browsers and search engines.`,
    '',
    '| Address | Goes to | Permanent |',
    '| --- | --- | --- |',
    ...redirects.map(
      ({ from, to, permanent }) =>
        `| \`${cell(from)}\` | \`${cell(to)}\` | ${permanent ? 'Yes' : 'No'} |`,
    ),
    '',
  );
  return lines.join('\n');
}
