import { COMPANY_SITE_NAME } from '@agiworkforce/types';

import { COMPARISONS, comparisonPath } from '@/lib/comparisons/comparisons';
import { surfaceAvailabilitySummary } from '@/lib/surface-status';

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
 * An index of the public site for tools that read llms.txt. It repeats the page
 * registry and nothing else, so it cannot say what the pages do not. Google
 * Search ignores the file; it is here for coding tools and agents that look.
 */
export function siteLlmsText(): string {
  return [
    `# ${COMPANY_SITE_NAME}`,
    '',
    `> ${COMPANY_SITE_NAME} is an AI workspace for chat, research, files, projects and code that runs models from several developers. ${surfaceAvailabilitySummary()}`,
    '',
    `Documentation as Markdown: ${absoluteUrl('/docs/llms.txt')}`,
    '',
    ...SECTION_ORDER.map((section) => `${sectionText(PUBLIC_PAGE_SECTIONS[section], section)}\n`),
    sectionText('Optional', OPTIONAL_SECTION),
    '',
  ].join('\n');
}
