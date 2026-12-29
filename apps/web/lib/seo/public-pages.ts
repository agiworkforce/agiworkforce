import { PRODUCT_NAMES } from '@agiworkforce/types';

/**
 * Every fixed public page that search engines may index, once. sitemap.xml, the
 * HTML sitemap, /llms.txt and the breadcrumb markup all read this list, so a
 * page added here appears in all four and a page removed here leaves all four.
 * Pages made from data (help, docs, releases, blog, comparisons, use cases) are
 * added by the module that owns their data.
 *
 * `label` names the page in lists and breadcrumbs. `summary` is one sentence
 * saying what the page answers. A page's own title and description stay with
 * the page.
 */
export const PUBLIC_PAGE_SECTIONS = {
  product: 'Product',
  apps: 'Apps',
  capabilities: 'What it does',
  models: 'Models and where they run',
  integrations: 'Integrations',
  teams: 'Teams and enterprise',
  resources: 'Resources and support',
  company: 'Company',
  trust: 'Trust and legal',
} as const;

export type PublicPageSection = keyof typeof PUBLIC_PAGE_SECTIONS;

export interface PublicPage {
  readonly path: string;
  readonly label: string;
  readonly summary: string;
  readonly section: PublicPageSection;
}

export const PUBLIC_PAGES: readonly PublicPage[] = [
  {
    path: '/',
    label: 'Home',
    summary: 'What AGI Workforce is, what it does and how to start.',
    section: 'product',
  },
  {
    path: '/pricing',
    label: 'Pricing',
    summary: 'Every plan, its price, its models and its limits.',
    section: 'product',
  },
  {
    path: '/compare',
    label: 'Compare AI apps',
    summary: 'AI apps side by side on models, price, platforms, own keys and local models.',
    section: 'product',
  },
  {
    path: '/get-started',
    label: 'Get started',
    summary: 'Open the web chat, pick a model and send a first message.',
    section: 'product',
  },
  {
    path: '/download',
    label: 'Download',
    summary: 'Every app, what is released and where to install it.',
    section: 'product',
  },
  {
    path: '/faq',
    label: 'FAQ',
    summary: 'Short answers about plans, models, keys, local use and data.',
    section: 'product',
  },

  {
    path: '/web',
    label: `${PRODUCT_NAMES.chat} on the web`,
    summary: 'Multi-model chat with projects, memory, files and artifacts in the browser.',
    section: 'apps',
  },
  {
    path: '/cli',
    label: PRODUCT_NAMES.cli,
    summary: 'A coding agent for the terminal that runs on your key or a local model.',
    section: 'apps',
  },
  {
    path: '/vscode-extension',
    label: `${PRODUCT_NAMES.code} for VS Code`,
    summary: 'Chat, diffs and slash commands inside the editor.',
    section: 'apps',
  },
  {
    path: '/chrome-extension',
    label: `${PRODUCT_NAMES.extension} for Chrome`,
    summary: 'A side panel that reads the page you are on when you ask.',
    section: 'apps',
  },
  {
    path: '/desktop',
    label: PRODUCT_NAMES.desktop,
    summary: 'The macOS app: what it will do and its release status.',
    section: 'apps',
  },
  {
    path: '/mobile',
    label: PRODUCT_NAMES.mobile,
    summary: 'The iPhone and Android app: what it will do and its release status.',
    section: 'apps',
  },

  {
    path: '/features',
    label: 'Features',
    summary: 'Everything the workspace does, with a page for each part.',
    section: 'capabilities',
  },
  {
    path: '/features/ai-chat',
    label: 'AI chat',
    summary: 'How the composer, model choice, files and replies work.',
    section: 'capabilities',
  },
  {
    path: '/features/projects',
    label: 'Projects',
    summary: 'Chats, files and instructions kept together for one piece of work.',
    section: 'capabilities',
  },
  {
    path: '/features/memory',
    label: 'Memory',
    summary: 'Saved facts you can read, edit and delete.',
    section: 'capabilities',
  },
  {
    path: '/features/deep-research',
    label: 'Deep research',
    summary: 'Research plans, sources and cited reports.',
    section: 'capabilities',
  },
  {
    path: '/features/artifacts',
    label: 'Artifacts',
    summary: 'Documents, code and previews beside the chat, with versions.',
    section: 'capabilities',
  },
  {
    path: '/features/images',
    label: 'Image generation',
    summary: 'Create and revise images in a chat.',
    section: 'capabilities',
  },
  {
    path: '/features/video',
    label: 'Video generation',
    summary: 'How a video is made from a prompt in a chat, and which plans include it.',
    section: 'capabilities',
  },
  {
    path: '/features/voice',
    label: 'Voice',
    summary: 'Spoken conversation and dictation.',
    section: 'capabilities',
  },
  {
    path: '/features/agents',
    label: 'Coding agents',
    summary: 'Subagents, hooks and approvals in the command line.',
    section: 'capabilities',
  },
  {
    path: '/agi-work',
    label: 'Multi-step tasks',
    summary: 'Give a chat a goal and it plans, runs tools and asks before sensitive steps.',
    section: 'capabilities',
  },
  {
    path: '/agi-code',
    label: PRODUCT_NAMES.code,
    summary: 'One coding agent across the terminal and VS Code.',
    section: 'capabilities',
  },
  {
    path: '/gallery',
    label: 'Artifact gallery',
    summary: 'Example artifacts to look at and build from.',
    section: 'capabilities',
  },

  {
    path: '/ai-models',
    label: 'AI models',
    summary: 'Every model in the workspace by developer, plan, context window and API price.',
    section: 'models',
  },
  {
    path: '/ai-models/cost-calculator',
    label: 'LLM API cost calculator',
    summary: 'Work out what a workload costs per month on each model at published API prices.',
    section: 'models',
  },
  {
    path: '/providers',
    label: 'Providers',
    summary: 'The model providers and local runtimes the command line works with.',
    section: 'models',
  },
  {
    path: '/byok',
    label: 'Bring your own key',
    summary: 'Use your own provider API key and pay the provider directly.',
    section: 'models',
  },
  {
    path: '/local',
    label: 'Local models',
    summary: 'Run models on your own hardware through Ollama or LM Studio.',
    section: 'models',
  },

  {
    path: '/integrations',
    label: 'Integrations',
    summary: 'Connected apps, MCP servers and the browser and editor extensions.',
    section: 'integrations',
  },
  {
    path: '/connectors',
    label: 'Connectors',
    summary: 'Which apps connect today and how their permissions work.',
    section: 'integrations',
  },
  {
    path: '/connectors/mcp-directory',
    label: 'MCP server directory',
    summary: 'Search remote MCP servers by publisher, category and tool.',
    section: 'integrations',
  },
  {
    path: '/plugins',
    label: 'Plugins',
    summary: 'Packs of skills, commands and connector wiring you can install.',
    section: 'integrations',
  },
  {
    path: '/skills',
    label: 'Skills',
    summary: 'Reusable instructions the assistant can load for a task.',
    section: 'integrations',
  },
  {
    path: '/features/tools',
    label: 'Tool permissions',
    summary: 'What a tool may do on its own and when it asks.',
    section: 'integrations',
  },
  {
    path: '/api-docs',
    label: 'API',
    summary: 'OpenAI-compatible endpoints, authentication and the OpenAPI file.',
    section: 'integrations',
  },

  {
    path: '/teams',
    label: 'Teams',
    summary: 'Shared workspace, seats, roles and admin controls.',
    section: 'teams',
  },
  {
    path: '/enterprise',
    label: 'Enterprise',
    summary: 'Identity, audit, retention and contract terms.',
    section: 'teams',
  },
  {
    path: '/use-cases',
    label: 'Use cases',
    summary: 'How startups, consultants, sales teams and IT providers use it.',
    section: 'teams',
  },
  {
    path: '/contact-sales',
    label: 'Contact sales',
    summary: 'Ask about a team or enterprise contract.',
    section: 'teams',
  },

  {
    path: '/docs',
    label: 'Documentation',
    summary: 'Guides for every app and the API.',
    section: 'resources',
  },
  {
    path: '/docs/byok-env',
    label: 'Provider key configuration',
    summary: 'The environment variables the command line reads for each provider.',
    section: 'resources',
  },
  {
    path: '/help',
    label: 'Help center',
    summary: 'Step-by-step help articles by topic.',
    section: 'resources',
  },
  {
    path: '/blog',
    label: 'Blog',
    summary: 'Guides to AI models, plans and workflows.',
    section: 'resources',
  },
  {
    path: '/release-notes',
    label: 'Release notes',
    summary: 'What shipped, on which app and when.',
    section: 'resources',
  },
  {
    path: '/status',
    label: 'Status',
    summary: 'Current service checks.',
    section: 'resources',
  },
  {
    path: '/support',
    label: 'Support',
    summary: 'How to reach support and what each plan includes.',
    section: 'resources',
  },
  {
    path: '/beta',
    label: 'Beta programme',
    summary: 'Apply to test apps before they are released.',
    section: 'resources',
  },
  {
    path: '/recover',
    label: 'Account recovery',
    summary: 'Get back into an account you cannot sign in to.',
    section: 'resources',
  },
  {
    path: '/appeal',
    label: 'Appeal a suspension',
    summary: 'Ask for a suspended account to be reviewed.',
    section: 'resources',
  },

  {
    path: '/about',
    label: 'About',
    summary: 'What the company builds and why.',
    section: 'company',
  },
  {
    path: '/founder',
    label: 'Founder',
    summary: 'Who founded and runs the company.',
    section: 'company',
  },
  {
    path: '/press',
    label: 'Press',
    summary: 'Company facts, boilerplate and logo files.',
    section: 'company',
  },
  {
    path: '/partners',
    label: 'Partners',
    summary: 'Ways to work with the company today.',
    section: 'company',
  },
  {
    path: '/careers',
    label: 'Careers',
    summary: 'Hiring status.',
    section: 'company',
  },
  {
    path: '/contact',
    label: 'Contact',
    summary: 'The address for every question and what to send where.',
    section: 'company',
  },

  {
    path: '/trust',
    label: 'Trust center',
    summary: 'Security and compliance claims with dates, and what is not claimed.',
    section: 'trust',
  },
  {
    path: '/security',
    label: 'Security',
    summary: 'How accounts, data and tool use are protected.',
    section: 'trust',
  },
  {
    path: '/data-use',
    label: 'How we use your data',
    summary: 'What is stored, what is used and what trains models.',
    section: 'trust',
  },
  {
    path: '/agent-permissions',
    label: 'Approvals',
    summary: 'What the assistant may do and what it must ask first.',
    section: 'trust',
  },
  {
    path: '/privacy',
    label: 'Privacy policy',
    summary: 'The privacy policy.',
    section: 'trust',
  },
  {
    path: '/privacy/requests',
    label: 'Privacy requests',
    summary: 'Ask for a copy, a correction or deletion.',
    section: 'trust',
  },
  {
    path: '/privacy/india',
    label: 'Privacy notice for India',
    summary: 'The notice under the DPDP Act.',
    section: 'trust',
  },
  { path: '/terms', label: 'Terms', summary: 'The terms of service.', section: 'trust' },
  {
    path: '/acceptable-use',
    label: 'Acceptable use',
    summary: 'What the service may not be used for.',
    section: 'trust',
  },
  {
    path: '/cookies',
    label: 'Cookies',
    summary: 'Which cookies the site sets.',
    section: 'trust',
  },
  {
    path: '/subprocessors',
    label: 'Subprocessors',
    summary: 'Companies that process data for the service.',
    section: 'trust',
  },
  {
    path: '/dpa',
    label: 'Data processing addendum',
    summary: 'The data processing terms.',
    section: 'trust',
  },
  {
    path: '/sla',
    label: 'Service levels',
    summary: 'Support commitments, and what we do not promise about uptime.',
    section: 'trust',
  },
  {
    path: '/refund-policy',
    label: 'Refunds',
    summary: 'When a payment can be refunded.',
    section: 'trust',
  },
  {
    path: '/referral-terms',
    label: 'Referral terms',
    summary: 'The rules of the referral program.',
    section: 'trust',
  },
  {
    path: '/supported-countries',
    label: 'Supported countries',
    summary: 'Where the service is available.',
    section: 'trust',
  },
  {
    path: '/accessibility',
    label: 'Accessibility',
    summary: 'The accessibility target and known gaps.',
    section: 'trust',
  },
  {
    path: '/disclaimer',
    label: 'Disclaimer',
    summary: 'Limits of AI output and of this site.',
    section: 'trust',
  },
  {
    path: '/copyright',
    label: 'Copyright',
    summary: 'How to complain about copyright.',
    section: 'trust',
  },
  {
    path: '/copyright/report',
    label: 'Report a copyright issue',
    summary: 'The form for a copyright or impersonation report.',
    section: 'trust',
  },
  {
    path: '/model-licenses',
    label: 'Model licenses',
    summary: 'Licenses and terms of the models offered.',
    section: 'trust',
  },
  {
    path: '/mobile/legal',
    label: 'Mobile legal',
    summary: 'Privacy and terms for the phone app.',
    section: 'trust',
  },
  { path: '/legal', label: 'Legal index', summary: 'Every legal page.', section: 'trust' },
  {
    path: '/legal/eu-representative',
    label: 'EU representative',
    summary: 'Status of the EU representative.',
    section: 'trust',
  },
  {
    path: '/legal/government-requests',
    label: 'Government requests',
    summary: 'How legal requests for data are handled.',
    section: 'trust',
  },
  {
    path: '/legal/open-source',
    label: 'Open source licenses',
    summary: 'Notices for open source software in the product.',
    section: 'trust',
  },
  {
    path: '/sitemap-page',
    label: 'Sitemap',
    summary: 'The main public pages, grouped by section.',
    section: 'resources',
  },
];

const PAGES_BY_PATH: ReadonlyMap<string, PublicPage> = new Map(
  PUBLIC_PAGES.map((page) => [page.path, page]),
);

export function findPublicPage(path: string): PublicPage | null {
  return PAGES_BY_PATH.get(path) ?? null;
}

export interface Crumb {
  readonly name: string;
  readonly path: string;
}

/** Home, then each listed page the address sits under, then the page itself. */
export function publicPageCrumbs(path: string): readonly Crumb[] {
  const page = findPublicPage(path);
  if (!page || path === '/') return [];
  const segments = path.split('/').filter(Boolean);
  const ancestors = segments
    .slice(0, -1)
    .map((_, depth) => findPublicPage(`/${segments.slice(0, depth + 1).join('/')}`))
    .filter((ancestor): ancestor is PublicPage => ancestor !== null);
  return [
    { name: 'Home', path: '/' },
    ...[...ancestors, page].map(({ label, path: pagePath }) => ({ name: label, path: pagePath })),
  ];
}
