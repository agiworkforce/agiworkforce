import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { apiCodeSample } from '@/lib/developer-api/code-samples';
import { interpolateFacts } from '@/lib/support/agent/corpus';
import { headingAnchor } from '@/lib/support/doc-topics';
import type { DocsNavGroup, DocsNavLink } from '../lib/docs-nav';
import rawSite from './docs-content.generated.json';
import { apiReferenceIndexMarkdown, apiReferenceTags } from './api-reference';
import type { DocsSearchEntry } from './docs-search';
import { DOCS_BASE_PATH, docsAbsoluteUrl, docsMarkdownPath, docsPagePath } from './docs-paths';

interface RawPage {
  slug: string;
  title: string;
  description: string;
  updated: string;
  generated?: string;
  body: string;
}

interface RawSection {
  id: string;
  label: string;
  pages: RawPage[];
}

export interface DocsSection {
  id: string;
  label: string;
  pages: readonly DocsPage[];
}

export interface DocsPage {
  path: string;
  slug: readonly string[];
  sectionId: string;
  sectionLabel: string;
  title: string;
  description: string;
  updated: string;
  body: string;
}

export interface DocsPageSection {
  id: string;
  heading: string | null;
  text: string;
}

const MARKDOWN_LINK = /\]\((\/[^)\s]*)\)/g;
const SAMPLE_FENCE = /^```([a-z]+) sample=([^/\n]+)\/([^\n]+)\n\s*```$/gm;

function expandSamples(body: string, source: string): string {
  return body.replace(SAMPLE_FENCE, (_match, language: string, group: string, name: string) => {
    const code = apiCodeSample(group, name);
    if (code === null) throw new Error(`${source}: unknown API code sample ${group}/${name}`);
    return `\`\`\`${language}\n${code}\n\`\`\``;
  });
}

function interpolated(page: RawPage, source: string): RawPage {
  return {
    ...page,
    title: interpolateFacts(page.title, source),
    body: expandSamples(interpolateFacts(page.body, source), source),
  };
}

function expandPage(section: RawSection, raw: RawPage): DocsPage[] {
  const page = interpolated(raw, `docs/${section.id}/${raw.slug}`);
  const slug = [section.id, page.slug];
  const base: DocsPage = {
    path: docsPagePath(slug),
    slug,
    sectionId: section.id,
    sectionLabel: section.label,
    title: page.title,
    description: page.description,
    updated: page.updated,
    body: page.body,
  };
  if (page.generated !== 'api-reference') return [base];
  const tagPath = (tag: string) => docsPagePath([...slug, tag]);
  return [
    { ...base, body: `${page.body}\n\n${apiReferenceIndexMarkdown(tagPath)}` },
    ...apiReferenceTags().map((tag) => ({
      path: tagPath(tag.slug),
      slug: [...slug, tag.slug],
      sectionId: section.id,
      sectionLabel: section.label,
      title: `${tag.name} API`,
      description: `Every ${tag.name.toLowerCase()} operation in the ${COMPANY_SITE_NAME} API, with its credential, parameters and responses.`,
      updated: page.updated,
      body: tag.markdown,
    })),
  ];
}

let cachedSections: readonly DocsSection[] | null = null;

export function docsSections(): readonly DocsSection[] {
  cachedSections ??= (rawSite.sections as RawSection[]).map((section) => ({
    id: section.id,
    label: section.label,
    pages: section.pages.flatMap((page) => expandPage(section, page)),
  }));
  return cachedSections;
}

export function docsPages(): readonly DocsPage[] {
  return docsSections().flatMap((section) => section.pages);
}

export function findDocsPage(slug: readonly string[]): DocsPage | null {
  const path = docsPagePath(slug);
  return docsPages().find((page) => page.path === path) ?? null;
}

export function docsNavGroupsForSite(): readonly DocsNavGroup[] {
  return [
    {
      id: 'docs-home',
      label: 'Documentation',
      links: [{ href: DOCS_BASE_PATH, title: 'Overview' }],
    },
    ...docsSections().map((section) => ({
      id: section.id,
      label: section.label,
      links: section.pages.map((page) => ({ href: page.path, title: page.title })),
    })),
  ];
}

export function docsSiteNeighbours(path: string): {
  previous: DocsNavLink | null;
  next: DocsNavLink | null;
} {
  const pages = docsPages();
  const index = pages.findIndex((page) => page.path === path);
  if (index === -1) return { previous: null, next: null };
  const link = (page: DocsPage | undefined) =>
    page ? { href: page.path, title: page.title } : null;
  return { previous: link(pages[index - 1]), next: link(pages[index + 1]) };
}

export function docsPageSections(page: DocsPage): readonly DocsPageSection[] {
  const sections: { heading: string | null; lines: string[] }[] = [{ heading: null, lines: [] }];
  let fenced = false;
  for (const line of page.body.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const match = fenced ? null : /^##\s+(.+?)\s*$/.exec(line);
    if (match?.[1]) {
      sections.push({ heading: match[1], lines: [] });
      continue;
    }
    sections.at(-1)?.lines.push(line);
  }
  return sections
    .map((section, index) => ({
      id: `${page.path}#${index}`,
      heading: section.heading,
      text: section.lines.join('\n').trim(),
    }))
    .filter((section) => section.heading !== null || section.text.length > 0);
}

export function docsPageToc(page: DocsPage): { id: string; title: string }[] {
  return docsPageSections(page)
    .filter((section): section is DocsPageSection & { heading: string } => !!section.heading)
    .map((section) => ({ id: headingAnchor(section.heading), title: section.heading }));
}

function absoluteLinks(markdown: string): string {
  return markdown.replace(
    MARKDOWN_LINK,
    (_match, target: string) => `](${docsAbsoluteUrl(target)})`,
  );
}

export function docsPageMarkdown(page: DocsPage): string {
  return `# ${page.title}\n\n> ${page.description}\n\n${absoluteLinks(page.body)}\n`;
}

export function docsHomeMarkdown(): string {
  const sections = docsSections().map((section) =>
    [
      `## ${section.label}`,
      '',
      ...section.pages.map(
        (page) =>
          `- [${page.title}](${docsAbsoluteUrl(docsMarkdownPath(page.path))}): ${page.description}`,
      ),
    ].join('\n'),
  );
  return [
    `# ${COMPANY_SITE_NAME} documentation`,
    '',
    `> How the ${COMPANY_SITE_NAME} apps, models and API work. Every page is also served as Markdown by adding .md to its address.`,
    '',
    `For account and billing problems, use the help center: ${docsAbsoluteUrl('/help')}`,
    '',
    sections.join('\n\n'),
    '',
  ].join('\n');
}

export function docsLlmsText(): string {
  return docsHomeMarkdown();
}

export function docsLlmsFullText(): string {
  const pages = docsPages().map(
    (page) =>
      `${docsPageMarkdown(page).trimEnd()}\n\nSource: ${docsAbsoluteUrl(page.path)}\nUpdated: ${page.updated}`,
  );
  return `${[`# ${COMPANY_SITE_NAME} documentation, every page`, ...pages].join('\n\n---\n\n')}\n`;
}

function plainText(markdown: string): string {
  return markdown
    .replace(/```[a-z]*\n([\s\S]*?)```/g, '$1')
    .replace(/^\s*\|[\s:|-]+\|\s*$/gm, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*>|#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function docsSearchEntries(): readonly DocsSearchEntry[] {
  return docsPages().flatMap((page) =>
    docsPageSections(page).map((section) => ({
      href: section.heading ? `${page.path}#${headingAnchor(section.heading)}` : page.path,
      title: page.title,
      section: page.sectionLabel,
      heading: section.heading,
      text: plainText(section.heading ? section.text : `${page.description} ${section.text}`),
    })),
  );
}

export function newestDocsUpdate(): string | null {
  return (
    docsPages()
      .map((page) => page.updated)
      .sort()
      .at(-1) ?? null
  );
}

export function docsShellNavigation() {
  return {
    groups: docsNavGroupsForSite(),
    searchLinks: [
      { href: DOCS_BASE_PATH, title: 'Documentation home' },
      { href: '/help', title: 'Help center' },
    ],
    label: 'Documentation',
    search: 'docs' as const,
  };
}
