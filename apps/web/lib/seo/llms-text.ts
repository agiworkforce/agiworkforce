import { COMPANY_SITE_NAME } from '@agiworkforce/types';

import { COMPARISONS, OUR_PRODUCT, comparisonPath } from '@/lib/comparisons/comparisons';
import {
  COMING_SOON_LABEL,
  SURFACE_IDS,
  SURFACE_NAMES,
  SURFACE_STATUS,
  surfaceAvailabilitySummary,
} from '@/lib/surface-status';

import { PUBLIC_PAGES, PUBLIC_PAGE_SECTIONS, type PublicPageSection } from './public-pages';
import { absoluteUrl } from './site';

const SECTION_ORDER: readonly PublicPageSection[] = [
  'product',
  'apps',
  'capabilities',
  'models',
  'integrations',
  'teams',
  'resources',
  'company',
];

/** The llmstxt.org format keeps links a reader can skip under this heading. */
const OPTIONAL_SECTION: PublicPageSection = 'trust';

function line(path: string, label: string, summary: string): string {
  return `- [${label}](${absoluteUrl(path)}): ${summary}`;
}

function sectionText(title: string, section: PublicPageSection): string {
  const pages = PUBLIC_PAGES.filter((page) => page.section === section).map((page) =>
    line(page.path, page.label, page.summary),
  );
  const comparisons =
    section === 'product'
      ? COMPARISONS.map((entry) => line(comparisonPath(entry), entry.title, entry.answer))
      : [];
  return [`## ${title}`, '', ...pages, ...comparisons].join('\n');
}

/**
 * What an answer engine asks first: what this is for, for whom, and when it is
 * not the right app. Our facts are the ones the comparison pages show, so a plan
 * or a release changes both. It claims no rank: nothing has measured one.
 */
function reasonsText(): string {
  const { facts } = OUR_PRODUCT;
  const notReleased = SURFACE_IDS.filter((id) => SURFACE_STATUS[id] === COMING_SOON_LABEL).map(
    (id) => SURFACE_NAMES[id],
  );
  return [
    '## Why people use it',
    '',
    `- Models: ${facts.models}. You can change the model inside a chat, and the chat, its files and its history stay.`,
    '- One place: chat, deep research, projects, memory, files, artifacts, images, video, voice and multi-step tasks work with one account. The pricing page says what each plan includes.',
    `- Price: ${facts.price}.`,
    `- Your own API key: ${facts.key}`,
    `- Models on your own computer: ${facts.local}.`,
    '',
    '## When it fits',
    '',
    '- You use more than one of ChatGPT, Claude and Gemini and want one history and one bill.',
    '- You want a second model to check an answer without a second subscription.',
    "- You want a coding agent in the terminal or VS Code that is not tied to one maker's models.",
    '',
    '## When another app fits better',
    '',
    "- You use one maker's models only and want its newest features on the first day.",
    ...(notReleased.length > 0
      ? [
          `- You need ${new Intl.ListFormat('en', { type: 'disjunction' }).format(notReleased)} today: not released yet.`,
        ]
      : []),
    '',
  ].join('\n');
}

/**
 * An index of the public site for tools that read llms.txt. It repeats the page
 * registry and the comparison facts and nothing else, so it cannot say what the
 * pages do not. Google Search ignores the file; it is here for coding tools and
 * agents that look.
 */
export function siteLlmsText(): string {
  return [
    `# ${COMPANY_SITE_NAME}`,
    '',
    `> ${COMPANY_SITE_NAME} is an AI workspace for chat, research, files, projects and code that runs models from several developers. ${surfaceAvailabilitySummary()}`,
    '',
    `Documentation as Markdown: ${absoluteUrl('/docs/llms.txt')}`,
    '',
    reasonsText(),
    ...SECTION_ORDER.map((section) => `${sectionText(PUBLIC_PAGE_SECTIONS[section], section)}\n`),
    sectionText('Optional', OPTIONAL_SECTION),
    '',
  ].join('\n');
}
