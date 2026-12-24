import { PRODUCT_NAMES } from '@agiworkforce/types';
import { BLOG_DESCRIPTION } from '@/lib/blog-posts';
import { SURFACE_STATUS } from '@/lib/surface-status';
import {
  AUTH_LOGIN_PATH,
  buildLoginUrl,
  buildSignupUrl,
  type AuthRouteContext,
} from '@/features/auth/authRoutes';

function webAuthContext(redirectTo: string): AuthRouteContext {
  return { redirectTo, desktopSurface: false, authRetry: false, requestedRedirect: true };
}

export function webEntryHref(redirectTo: string): string {
  return buildSignupUrl(webAuthContext(redirectTo));
}

export function webSignInHref(redirectTo: string): string {
  return buildLoginUrl(webAuthContext(redirectTo));
}

export const SIGN_IN_HREF = AUTH_LOGIN_PATH;
export const CREATE_ACCOUNT_LABEL = 'Create an account';

export const WEB_ENTRY_HREF = '/login?redirectTo=%2F';
export const CHAT_ROOT_HREF = '/chat';

export const CONTACT_SALES_HREF = '/contact-sales';

const CLI_ROUTE_STATE = `in the CLI, ${SURFACE_STATUS.cli.toLowerCase()}`;

export interface NavGroupItem {
  href: string;
  label: string;
  description?: string;
}

export interface NavGroupDefinition {
  label: string;
  columns?: 1 | 2;
  items: readonly NavGroupItem[];
  footer?: { href: string; label: string };
}

const PRODUCT_ITEMS: readonly NavGroupItem[] = [
  {
    href: '/web',
    label: PRODUCT_NAMES.chat,
    description: 'Chat, projects and artifacts in the browser',
  },
  {
    href: '/cli',
    label: PRODUCT_NAMES.cli,
    description: 'A coding agent for the terminal',
  },
  {
    href: '/vscode-extension',
    label: `${PRODUCT_NAMES.code} for VS Code`,
    description: 'Chat, diffs and commands inside the editor',
  },
  {
    href: '/chrome-extension',
    label: PRODUCT_NAMES.extension,
    description: 'A side panel that reads the page you are on',
  },
  {
    href: '/desktop',
    label: PRODUCT_NAMES.desktop,
    description: `The macOS app, ${SURFACE_STATUS.desktop.toLowerCase()}`,
  },
  {
    href: '/mobile',
    label: PRODUCT_NAMES.mobile,
    description: `The iPhone and Android app, ${SURFACE_STATUS.mobile.toLowerCase()}`,
  },
  {
    href: '/features',
    label: 'Features',
    description: 'Research, projects, memory, artifacts, tasks and more',
  },
  {
    href: '/agi-code',
    label: PRODUCT_NAMES.code,
    description: 'One coding agent across the CLI and VS Code',
  },
  {
    href: '/ai-models',
    label: 'AI models',
    description: 'Every model by plan, context window and API price',
  },
  {
    href: '/download',
    label: 'Downloads',
    description: 'Every app and its release status',
  },
];

const SOLUTION_ITEMS: readonly NavGroupItem[] = [
  { href: '/teams', label: 'Teams', description: 'Shared workspace, seats and roles' },
  {
    href: '/enterprise',
    label: 'Enterprise',
    description: 'Policy, SCIM, audit export and retention',
  },
  {
    href: '/byok',
    label: 'Bring your own key',
    description: `Your API key and your bill, ${CLI_ROUTE_STATE}`,
  },
  {
    href: '/local',
    label: 'Local models',
    description: `Models on your own computer, ${CLI_ROUTE_STATE}`,
  },
  {
    href: '/compare',
    label: 'Compare AI apps',
    description: 'Models, prices, keys and platforms side by side',
  },
];

const RESOURCE_ITEMS: readonly NavGroupItem[] = [
  { href: '/docs', label: 'Documentation', description: 'Guides for every app' },
  { href: '/help', label: 'Help center', description: 'Step-by-step answers' },
  { href: '/api-docs', label: 'API', description: 'OpenAI compatible endpoints' },
  {
    href: '/integrations',
    label: 'Integrations',
    description: 'Connected apps, MCP servers and extensions',
  },
  {
    href: '/connectors/mcp-directory',
    label: 'MCP directory',
    description: 'Remote MCP servers, with publisher and tools',
  },
  {
    href: '/ai-models/cost-calculator',
    label: 'API cost calculator',
    description: 'What your workload costs on each model',
  },
  {
    href: '/blog',
    label: 'Blog',
    description: BLOG_DESCRIPTION,
  },
  { href: '/release-notes', label: 'Release notes', description: 'What shipped, and when' },
  { href: '/about', label: 'About', description: 'Who makes this and why' },
  { href: '/trust', label: 'Trust center', description: 'Claims with dates' },
  { href: '/security', label: 'Security', description: 'How accounts and data are protected' },
  { href: '/contact', label: 'Contact', description: 'One inbox, one human' },
];

export const NAV_GROUPS: readonly NavGroupDefinition[] = [
  { label: 'Products', columns: 2, items: PRODUCT_ITEMS },
  {
    label: 'Solutions',
    items: SOLUTION_ITEMS,
    footer: { href: '/use-cases', label: 'All use cases' },
  },
  { label: 'Resources', columns: 2, items: RESOURCE_ITEMS },
];

export const FOOTER_COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/features', label: 'Features' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/compare', label: 'Compare AI apps' },
      { href: '/teams', label: 'Teams' },
      { href: '/enterprise', label: 'Enterprise' },
      { href: '/use-cases', label: 'Use cases' },
      { href: '/integrations', label: 'Integrations' },
    ],
  },
  {
    title: 'Apps',
    links: [
      { href: '/web', label: 'Web' },
      { href: '/cli', label: 'CLI' },
      { href: '/vscode-extension', label: 'VS Code' },
      { href: '/chrome-extension', label: 'Chrome' },
      { href: '/desktop', label: 'Desktop' },
      { href: '/mobile', label: 'Mobile' },
      { href: '/download', label: 'Download' },
    ],
  },
  {
    title: 'Models',
    links: [
      { href: '/ai-models', label: 'AI models' },
      { href: '/ai-models/cost-calculator', label: 'API cost calculator' },
      { href: '/byok', label: 'Bring your own key' },
      { href: '/local', label: 'Local models' },
      { href: '/providers', label: 'Providers' },
      { href: '/agi-code', label: PRODUCT_NAMES.code },
    ],
  },
  {
    title: 'Resources',
    links: [
      { href: '/docs', label: 'Docs' },
      { href: '/help', label: 'Help' },
      { href: '/faq', label: 'FAQ' },
      { href: '/blog', label: 'Blog' },
      { href: '/skills', label: 'Skills' },
      { href: '/release-notes', label: 'Release notes' },
      { href: '/status', label: 'Status' },
    ],
  },
  {
    title: 'Company',
    links: [
      { href: '/about', label: 'About' },
      { href: '/press', label: 'Press' },
      { href: '/partners', label: 'Partners' },
      { href: '/careers', label: 'Careers' },
      { href: '/support', label: 'Support' },
      { href: '/contact', label: 'Contact' },
    ],
  },
] as const;

export const FOOTER_LEGAL = [
  { href: '/privacy/requests', label: 'Privacy choices' },
  { href: '/legal', label: 'Legal' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/acceptable-use', label: 'Acceptable use' },
  { href: '/cookies', label: 'Cookies' },
  { href: '/security', label: 'Security' },
  { href: '/trust', label: 'Trust centre' },
  { href: '/accessibility', label: 'Accessibility' },
  { href: '/sitemap-page', label: 'Sitemap' },
] as const;

/** The one header group a path belongs to: the group holding its longest matching address. */
export function currentNavGroup(pathname: string): string | null {
  let best: { label: string; length: number } | null = null;
  for (const group of NAV_GROUPS) {
    const hrefs = [
      ...group.items.map((item) => item.href),
      ...(group.footer ? [group.footer.href] : []),
    ];
    for (const href of hrefs) {
      if (pathname !== href && !pathname.startsWith(`${href}/`)) continue;
      if (!best || href.length > best.length) best = { label: group.label, length: href.length };
    }
  }
  return best?.label ?? null;
}
