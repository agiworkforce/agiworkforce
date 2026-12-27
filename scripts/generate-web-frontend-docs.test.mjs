import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { compareWithCommitted, OUT_DIR, render, write } from './generate-web-frontend-docs.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';
import { componentsOf, countImporters } from './lib/web-frontend-docs/components.mjs';
import { cellCode, cellWords, paragraphWords } from './lib/web-frontend-docs/markdown.mjs';
import { noteProblems, routeOf } from './lib/web-frontend-docs/routes.mjs';
import { Workspace } from './lib/web-frontend-docs/source.mjs';
import { readCustomProperties } from './lib/web-frontend-docs/tokens.mjs';

const NOTE = {
  name: 'Prices',
  purpose: 'Compare the plans.',
  actions: ['Choose a plan'],
  needs: 'Nothing beyond the page itself.',
  responsive: 'The table becomes one plan at a time.',
  known: 'Read',
};

const PROXY = `
import { PRODUCT_ROUTE_PREFIXES, routeMatcherPatterns } from '@agiworkforce/types/product-routes';
const CHAT_ROOT_PATH = '/chat';
const WORK_PATH = '/work';
function buildWorkResponse(request: NextRequest): NextResponse {
  return buildProductRewriteResponse(request, CHAT_ROOT_PATH);
}
const isProtectedAppRoute = matcher(routeMatcherPatterns(PRODUCT_ROUTE_PREFIXES));
const aware = (request: NextRequest) => {
  if (request.nextUrl.pathname === WORK_PATH) return buildWorkResponse(request);
};
export const proxy = async (request) => {
  if (
    isProtectedAppRoute(request) &&
    !hasBrowserSessionCookie(request) &&
    request.nextUrl.pathname !== CHAT_ROOT_PATH
  ) {
    return buildSignedOutRedirect(request);
  }
};
`;

const FILES = {
  'packages/contracts/types/package.json': JSON.stringify({
    name: '@agiworkforce/types',
    exports: { './product-routes': './src/product-routes.ts' },
  }),
  'packages/contracts/types/src/product-routes.ts':
    "const PLANS = '/plans';\nexport const PRODUCT_ROUTE_PREFIXES = ['/chat', '/settings', PLANS] as const;\n",
  'packages/ui/design-tokens/package.json': JSON.stringify({ name: '@agiworkforce/design-tokens' }),
  'packages/ui/design-tokens/src/index.ts':
    "/** Corners for the phone. */\nexport const radii = { small: '6px' } as const;\n",
  'packages/ui/design-tokens/src/foundation.css': `
@layer base {
  :root {
    --n-0: #ffffff; /* a comment; with a semicolon */
    --n-1: #000000;
    --surface-page: var(--n-0);
    --surface-spare: var(--n-0);
  }
  .dark { --surface-page: var(--n-1); }
}
`,
  'packages/ui/ui/package.json': JSON.stringify({
    name: '@agiworkforce/ui',
    main: './src/index.ts',
  }),
  'packages/ui/ui/src/index.ts':
    "export { Badge } from './Badge';\nexport { Spare } from './Badge';\n",
  'packages/ui/ui/src/Badge.tsx': `
import { cva, type VariantProps } from 'class-variance-authority';
const badge = cva('p-1', {
  variants: { tone: { calm: 'a', loud: 'b' } },
  defaultVariants: { tone: 'calm' },
});
interface Base { label: string }
export interface BadgeProps extends Base, VariantProps<typeof badge> { round?: boolean }
/** A short word on a coloured ground. It never wraps. */
export function Badge({ label, round = false, tone }: BadgeProps) {
  return <span className={badge({ tone })}>{round ? label : null}</span>;
}
export const Spare = () => null;
`,
  'packages/ui/icons/package.json': JSON.stringify({ name: '@agiworkforce/icons' }),
  'packages/ui/icons/src/glyphs/RowActions.tsx':
    "export const Pin = createIcon('Pin', null);\nexport const Bell = createIcon('Bell', null);\n",
  'apps/web/features/site/Bar.tsx':
    "import { Bell, Moon } from 'lucide-react';\nexport function Bar() { return <Bell />; }\n",
  'apps/web/proxy.ts': PROXY,
  'apps/web/next.config.ts':
    "export default { async redirects() { return [{ source: '/old', destination: '/prices', permanent: true }]; } };\n",
  'apps/web/app/layout.tsx':
    "export const metadata = { title: { default: 'The site', template: '%s | The site' } };\nexport default function Root({ children }) { return children; }\n",
  'apps/web/app/loading.tsx': 'export default function Loading() { return null; }\n',
  'apps/web/app/(site)/prices/page.tsx': `
import { Badge } from '@agiworkforce/ui';
export const metadata = buildMetadata({ title: 'Prices', path: '/prices' });
export default function PricesPage() { return <main><Badge label="New" /></main>; }
`,
  'apps/web/app/settings/layout.tsx':
    "export default async function Layout({ children }) { if (!userId) return redirect(sessionExpiredRedirect('/settings')); return children; }\n",
  'apps/web/app/settings/page.tsx': 'export default function SettingsPage() { return <main />; }\n',
  'apps/web/app/plans/page.tsx': 'export default function PlansPage() { return <main />; }\n',
  'apps/web/app/start/page.tsx':
    "import { redirect } from 'next/navigation';\nexport default function Start() { redirect('/prices'); }\n",
  'apps/web/app/globals.css': '.page { background: var(--surface-page); }\n',
  'docs/architecture/web-frontend/components.md': '# Parts\n\n### Badge\n',
  'docs/architecture/web-frontend/routes/public.json': JSON.stringify({
    '/prices': NOTE,
    '/start': { redirectsTo: '/prices', purpose: 'An old address of the prices.' },
  }),
  'docs/architecture/web-frontend/routes/account.json': JSON.stringify({
    '/settings': { ...NOTE, name: 'Settings' },
    '/plans': { ...NOTE, name: 'Plans' },
  }),
};

function repository(changes = {}) {
  const root = makeTempDir('web-frontend-docs-');
  for (const [file, body] of Object.entries({ ...FILES, ...changes })) {
    fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), body);
  }
  return root;
}

test('a repository with a note for every page and fresh copies passes', async () => {
  const root = repository();
  const { files, problems } = await render(root);
  assert.deepEqual(problems, []);
  write(root, files);
  const again = await render(root);
  assert.deepEqual(compareWithCommitted(root, again.files), []);
});

test('a page without a note, a note without a page and a half-filled note each fail', async () => {
  const root = repository({
    'docs/architecture/web-frontend/routes/account.json': JSON.stringify({
      '/plans': { ...NOTE, needs: '' },
      '/gone': NOTE,
    }),
  });
  const { problems } = await render(root);
  const has = (words) =>
    assert.ok(
      problems.some((line) => line.includes(words)),
      words,
    );
  has('/settings has no note');
  has('/gone has a note and no page');
  has('/plans needs "needs"');
  assert.equal(problems.length, 3);
});

test('two notes for one page fail', async () => {
  const root = repository({
    'docs/architecture/web-frontend/routes/chat.json': JSON.stringify({ '/prices': NOTE }),
  });
  const { problems } = await render(root);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /\/prices already has a note/);
});

test('a stale, a missing and a left-over copy each fail', async () => {
  const root = repository();
  const { files } = await render(root);
  write(root, files);
  const folder = path.join(root, OUT_DIR);
  fs.appendFileSync(path.join(folder, 'tokens.md'), 'typed by hand\n');
  fs.rmSync(path.join(folder, 'routes.md'));
  fs.writeFileSync(path.join(folder, 'routes-old.md'), '');
  assert.deepEqual(compareWithCommitted(root, files).sort(), [
    `${OUT_DIR}/routes-old.md: nothing renders it any more`,
    `${OUT_DIR}/routes.md: missing`,
    `${OUT_DIR}/tokens.md: differs from a fresh render`,
  ]);
});

test('one more importer is no reason to render again, the first one is', async () => {
  const root = repository();
  write(root, (await render(root)).files);
  const page = (name) =>
    `import { ${name} } from '@agiworkforce/ui';\nexport const part = ${name};\n`;
  fs.writeFileSync(path.join(root, 'apps/web/app/part.ts'), page('Badge'));
  assert.deepEqual(compareWithCommitted(root, (await render(root)).files), []);
  fs.writeFileSync(path.join(root, 'apps/web/app/part.ts'), page('Spare'));
  const stale = compareWithCommitted(root, (await render(root)).files);
  assert.ok(stale.some((line) => line.includes('components-ui.md')));
});

test('the sign-in answer follows the proxy, the layout and the page', async () => {
  const { files } = await render(repository());
  const entry = (file, route) =>
    files[file].split('\n### ').find((part) => part.startsWith(`\`${route}\``));
  assert.match(entry('routes-public.md', '/prices'), /\*\*Sign-in:\*\* No\./);
  assert.match(
    entry('routes-account.md', '/settings'),
    /Yes: the proxy and `app\/settings\/layout\.tsx` check it/,
  );
  assert.match(
    entry('routes-account.md', '/plans'),
    /Yes: the proxy checks only that a session cookie/,
  );
  assert.match(files['routes.md'], /\| `\/work` \| `\/chat` \|/);
  assert.match(files['routes.md'], /\| `\/old` \| `\/prices` \| Yes \|/);
});

test('a page that only redirects needs a note that says so', () => {
  const page = { onlyRedirects: true };
  assert.deepEqual(noteProblems({ redirectsTo: '/prices', purpose: 'Old address.' }, page), []);
  assert.match(noteProblems(NOTE, page)[0], /only redirects/);
  assert.match(noteProblems({ ...NOTE, known: 'Maybe' }, {})[0], /known/);
  assert.match(noteProblems({ ...NOTE, extra: '' }, {})[0], /extra/);
});

test('a title is found through constants, and one that cannot be read is not called missing', async () => {
  const page = (metadata) => `${metadata}\nexport default function Page() { return <main />; }\n`;
  const { files } = await render(
    repository({
      'apps/web/app/plans/words.ts':
        "export const WORDS = { title: 'Our plans' };\nexport const META = buildMetadata({ ...WORDS, path: '/plans' });\n",
      'apps/web/app/plans/page.tsx': page(
        "import { META } from './words';\nexport const metadata = META;",
      ),
      'apps/web/app/settings/page.tsx': page('export const metadata = pick(now) ?? other;'),
    }),
  );
  const title = (file, route) =>
    /\*\*Title:\*\* (.*)/.exec(
      files[file].split('\n### ').find((part) => part.startsWith(`\`${route}\``)),
    )[1];
  assert.equal(title('routes-account.md', '/plans'), '"Our plans"');
  assert.match(title('routes-account.md', '/settings'), /in a form this list cannot read/);
});

test('a page names the right its staff check asks for and the tests with its address', async () => {
  const { files } = await render(
    repository({
      'apps/web/app/plans/page.tsx':
        "export default async function Page() { if (!roleHasCapability(staff.role, 'refund.read')) notFound(); return <main />; }\n",
      'apps/web/e2e/plans.spec.ts': "await page.goto('/plans?seats=2');\n",
      'apps/web/e2e/plans-account.spec.ts':
        "import { open } from './qa-capability-harness';\nawait page.goto(`/plans#${part}`);\n",
      'apps/web/e2e/plans-instrument.spec.ts': "await page.goto('/plans');\n",
    }),
  );
  const entry = files['routes-account.md']
    .split('\n### ')
    .find((part) => part.startsWith('`/plans`'));
  assert.match(entry, /member of staff with the right `refund\.read`/);
  assert.match(
    entry,
    /\*\*Tests:\*\* in a browser, signed out, by CI `plans\.spec\.ts`; in a browser, started by hand `plans-account\.spec\.ts`\n/,
  );
});

test('a component says where it is used, on which pages and what it is made of', async () => {
  const { files } = await render(repository());
  const entry = files['components-ui.md'].split('\n### ').find((part) => part.startsWith('Badge'));
  assert.match(entry, /Used in: `app\/\(site\)\/prices\/page\.tsx`\./);
  assert.match(entry, /Shown on: `\/prices`\./);
  assert.match(entry, /Described in: \[components\.md\]/);
  assert.match(files['components.md'], /\| 2 \| 1 \|/);
});

test('icons are listed by our set, with who takes the same one from Lucide', async () => {
  const root = repository();
  const { files } = await render(root);
  assert.match(files['icons.md'], /\| `Pin` \| No \| No \|/);
  assert.match(files['icons.md'], /\| `Bell` \| No \| By the site \|/);
  assert.match(files['icons.md'], /only by the public site: `Moon`\./);
  write(root, files);
  fs.writeFileSync(
    path.join(root, 'apps/web/app/part.ts'),
    "import { Pin } from '@agiworkforce/icons';\nexport const part = Pin;\n",
  );
  assert.deepEqual(compareWithCommitted(root, (await render(root)).files), []);
});

test('route groups are left out of an address and parameters stay', () => {
  assert.equal(routeOf('apps/web/app/page.tsx'), '/');
  assert.equal(routeOf('apps/web/app/(site)/blog/[slug]/page.tsx'), '/blog/[slug]');
});

test('custom properties are read with their rules, past comments, strings and functions', () => {
  const css = `/* --no: 1; */ :root { --a: url("x;}y"); --b: rgb(0 0 0 / 0.5) }
    @media (min-width: 1px) { .x { color: red; --c: "{"; } }`;
  assert.deepEqual(readCustomProperties(css), [
    { name: '--a', value: 'url("x;}y")', context: [':root'] },
    { name: '--b', value: 'rgb(0 0 0 / 0.5)', context: [':root'] },
    { name: '--c', value: '"{"', context: ['@media (min-width: 1px)', '.x'] },
  ]);
});

test('a token says its light and dark value and whether something reads it', async () => {
  const { files } = await render(repository());
  const row = (name) =>
    files['tokens.md'].split('\n').find((line) => line.startsWith(`| \`${name}\``));
  assert.equal(row('--surface-page'), '| `--surface-page` | `var(--n-0)` | `var(--n-1)` | Yes |');
  assert.equal(row('--surface-spare'), '| `--surface-spare` | `var(--n-0)` | same | No |');
  assert.match(row('--n-1'), /Through `--surface-page`/);
  assert.match(files['tokens-code.md'], /`radii` \| Corners for the phone\./);
});

test('props are read with inherited ones, variants, defaults and importers', () => {
  const workspace = new Workspace(repository());
  const components = componentsOf(workspace, 'packages/ui/ui/src/Badge.tsx');
  assert.deepEqual(
    components.map(({ name }) => name),
    ['Badge', 'Spare'],
  );
  const [badge, spare] = components;
  assert.equal(badge.sentence, 'A short word on a coloured ground.');
  assert.deepEqual(
    badge.props.list.map(({ name, type, optional, initial }) => [name, type, optional, initial]),
    [
      ['round', 'boolean', true, 'false'],
      ['label', 'string', false, null],
      ['tone', "'calm' | 'loud'", true, "'calm'"],
    ],
  );
  countImporters(workspace, components);
  assert.equal(badge.importers.web.size, 1);
  assert.equal(spare.importers.web.size + spare.importers.elsewhere.size, 0);
});

test('no text ends its table cell or opens a tag, also with a backslash before the sign', () => {
  assert.equal(cellWords('Free | Premium'), 'Free \\| Premium');
  assert.equal(cellWords('a \\| b'), 'a \\\\\\| b');
  assert.equal(paragraphWords('Opens <Menu> at C:\\'), 'Opens \\<Menu\\> at C:\\\\');
  assert.equal(cellCode("'a' | 'b'"), "`'a' \\| 'b'`");
  assert.equal(cellCode('`x` | y'), '`` `x` \\| y ``');
  assert.equal(cellCode('/:id(\\d+|new)'), '<code>/:id(&#92;d+&#124;new)</code>');
});
