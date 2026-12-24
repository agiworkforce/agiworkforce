import Link from 'next/link';
import { Plus } from 'lucide-react';

import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import {
  Button,
  ButtonRow,
  MarketingFooter,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import { CREATE_ACCOUNT_LABEL, webEntryHref } from '@/features/marketing/components/system/nav';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { DIRECTORY_CATEGORIES } from '@/lib/connectors/directory/categorize';
import { getSnapshotView } from '@/lib/connectors/directory/memory-cache';
import {
  DEFAULT_LIST_SHORT_BELOW,
  isEligibleForListing,
  isInDefaultListing,
} from '@/lib/connectors/directory/listing';
import { isConnectableNow, isFeatured } from '@/lib/connectors/directory/snapshot-view';
import { helpEntryPoint, helpHref } from '@/lib/support/help-entry-points';
import { CLI_AVAILABILITY_NOTE } from '@/lib/surface-status';
import { DirectoryRecordCard } from './DirectoryRecordCard';
import { buildSettingsCustomConnectorHash } from '@/features/directory/routing';
import { isDirectoryVisitorSignedIn } from './directory-visitor';
import {
  BADGE_NOTE,
  BASE_PATH,
  COMMUNITY_VIEW,
  COMMUNITY_VIEW_NOTICE,
  CONNECTORS_RELEASE_NOTE,
  CONNECTORS_RELEASED,
  DEFAULT_VIEW_LINK_LABEL,
  INDEX_BUILDING_COUNT_COPY,
  SHORT_LIST_COMMUNITY_LINK_LABEL,
  SHORT_LIST_NOTICE,
  VIEW_PARAM,
  connectCta,
} from './directory-public';
import type { DirectoryRecord } from '@/lib/connectors/directory/types';
import '@/features/marketing/components/pages/company/company.css';

export const dynamic = 'force-dynamic';

export const metadata = buildMetadata({
  title: 'MCP connector directory',
  description: CONNECTORS_RELEASED
    ? 'Browse indexed remote MCP servers, inspect their publisher and listed tools, then sign in to connect one.'
    : `Browse indexed remote MCP servers and inspect their publisher and listed tools. ${CONNECTORS_RELEASE_NOTE}`,
  path: '/connectors/mcp-directory',
});

const HERO_LEDE = CONNECTORS_RELEASED
  ? 'Search the remote MCP servers indexed here. Open a listing to inspect its publisher and tools before you connect.'
  : `Search the remote MCP servers indexed here. Open a listing to inspect its publisher and tools. ${CONNECTORS_RELEASE_NOTE}`;
const CUSTOM_CONNECTOR_NOTE = CONNECTORS_RELEASED
  ? 'Signed in, the custom connector dialog also accepts any remote HTTP or SSE MCP endpoint and your own token, and every tool a connector offers stays behind your per-tool permission.'
  : `${CONNECTORS_RELEASE_NOTE} Once custom connectors open, their dialog accepts any remote HTTP or SSE MCP endpoint and your own token, and every tool a connector offers stays behind your per-tool permission.`;

const SIGN_UP_HREF = webEntryHref('/connectors');
const PAGE_SIZE = 60;
const SEARCH_PARAM = 'q';
const CATEGORY_PARAM = 'category';
const ALL_CATEGORIES_LABEL = 'All';
const FEATURED_LABEL = 'Featured';
const ALL_CONNECTORS_LABEL = 'All connectors';
const FEATURED_LABEL_ID = 'agi-mcp-directory-featured';
const ALL_CONNECTORS_LABEL_ID = 'agi-mcp-directory-all';
const CUSTOM_ROW_TITLE = 'Custom connector';
const CUSTOM_ROW_SUBTITLE = 'Add any remote MCP server by its URL.';
// A signed-in visitor goes straight to the custom connector form, inside Plugins.
const CUSTOM_ROW_SUBTITLE_SIGNED_IN = 'Add any remote MCP server by its URL. Opens in Plugins.';
const CUSTOM_CONNECTOR_FORM_HREF = `/chat${buildSettingsCustomConnectorHash()}`;
const GROUP_LABEL_CLASS = 'text-sm font-medium text-muted-foreground';
const GRID_CLASS = 'grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-3';
const SEARCH_INPUT_ID = 'agi-mcp-directory-search';
const CATEGORY_SELECT_ID = 'agi-mcp-directory-category';

const PILL_CLASS =
  'inline-flex min-h-9 items-center rounded-md border border-border px-3 text-sm text-foreground pointer-coarse:min-h-11 aria-[current=page]:border-foreground aria-[current=page]:font-medium';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

function matches(record: DirectoryRecord, needle: string): boolean {
  if (!needle) return true;
  return [record.name, record.publisher, record.description, ...record.toolNames]
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

function href(search: string, category: string, community = false): string {
  const params = new URLSearchParams();
  if (community) params.set(VIEW_PARAM, COMMUNITY_VIEW);
  if (search) params.set(SEARCH_PARAM, search);
  if (category) params.set(CATEGORY_PARAM, category);
  const query = params.toString();
  return query ? `${BASE_PATH}?${query}` : BASE_PATH;
}

function activeFilterSummary(search: string, category: string): string {
  if (search && category) return `Matching "${search}" in ${category}.`;
  if (search) return `Matching "${search}".`;
  return `In ${category}.`;
}

export default async function McpDirectoryPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const signedIn = await isDirectoryVisitorSignedIn(BASE_PATH);
  const cta = connectCta(signedIn);
  const searchText = firstValue(params[SEARCH_PARAM]);
  const search = searchText.toLowerCase();
  const category = firstValue(params[CATEGORY_PARAM]);
  const community = firstValue(params[VIEW_PARAM]) === COMMUNITY_VIEW;
  const filtered = Boolean(search || category);

  const view = await getSnapshotView();
  const selected = view.records.filter(
    (record) =>
      isConnectableNow(record) &&
      isEligibleForListing(record) &&
      (community || isInDefaultListing(record)) &&
      matches(record, search) &&
      (!category || record.categories.includes(category)),
  );
  const grouped = !community && !filtered;
  const ordered = grouped
    ? [...selected.filter(isFeatured), ...selected.filter((record) => !isFeatured(record))]
    : selected;
  const page = ordered.slice(0, PAGE_SIZE);
  const featuredOnPage = grouped ? page.filter(isFeatured) : [];
  const restOnPage =
    featuredOnPage.length > 0 ? page.filter((record) => !isFeatured(record)) : page;
  const truncated = selected.length > page.length;
  const total = selected.length.toLocaleString();
  const shortList = !community && !filtered && selected.length < DEFAULT_LIST_SHORT_BELOW;

  return (
    <div data-design="agi" className="agi-ds-page agi-co">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-mcp-directory-title"
          eyebrow="Connectors · MCP directory"
          title="Find a connector for your work."
          lede={HERO_LEDE}
          ctas={[
            { href: cta.href, label: cta.label },
            ...(signedIn
              ? []
              : [
                  {
                    href: SIGN_UP_HREF,
                    label: CREATE_ACCOUNT_LABEL,
                    variant: 'secondary' as const,
                  },
                ]),
            {
              href: 'https://modelcontextprotocol.io/registry/about',
              label: 'About the MCP registry',
              variant: 'secondary',
            },
          ]}
        />

        <Section id="results" size="xs" labelledBy="agi-mcp-directory-list-title" rule>
          <Stack gap="tight" className="agi-ds-full">
            <h2 className="agi-ds-h2" id="agi-mcp-directory-list-title" tabIndex={-1}>
              Browse the directory.
            </h2>
            <div role="status" aria-atomic="true">
              <Prose>
                {view.records.length === 0 && !view.bootstrapComplete ? (
                  INDEX_BUILDING_COUNT_COPY
                ) : (
                  <>
                    {total} {selected.length === 1 ? 'connector' : 'connectors'}
                    {view.bootstrapComplete ? '' : ' indexed so far'}
                    {truncated ? `, showing the first ${page.length.toLocaleString()}` : ''}
                  </>
                )}
              </Prose>
            </div>

            <form
              action={`${BASE_PATH}#agi-mcp-directory-list-title`}
              method="get"
              role="search"
              aria-label="Search connectors"
              className="flex w-full flex-wrap items-end gap-3"
            >
              {community ? <input type="hidden" name={VIEW_PARAM} value={COMMUNITY_VIEW} /> : null}
              <div className="agi-ds-field min-w-0 flex-1 basis-64">
                <label htmlFor={SEARCH_INPUT_ID} className="text-sm font-medium text-foreground">
                  Search connectors
                </label>
                <input
                  id={SEARCH_INPUT_ID}
                  type="search"
                  name={SEARCH_PARAM}
                  defaultValue={searchText}
                  placeholder="Name, publisher or tool"
                  className="agi-ds-input"
                />
              </div>
              <div className="w-full sm:hidden">
                <div className="agi-ds-field">
                  <label
                    htmlFor={CATEGORY_SELECT_ID}
                    className="text-sm font-medium text-foreground"
                  >
                    Category
                  </label>
                  <select
                    id={CATEGORY_SELECT_ID}
                    name={CATEGORY_PARAM}
                    defaultValue={category}
                    className="agi-ds-input"
                  >
                    <option value="">{ALL_CATEGORIES_LABEL}</option>
                    {DIRECTORY_CATEGORIES.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button type="submit" className="agi-ds-btn" data-variant="secondary">
                Search
              </button>
            </form>

            {shortList ? (
              <Prose>
                {SHORT_LIST_NOTICE}{' '}
                <Link href={href('', '', true)} className="agi-ds-link">
                  {SHORT_LIST_COMMUNITY_LINK_LABEL}
                </Link>
              </Prose>
            ) : null}
            {community ? (
              <Prose>
                {COMMUNITY_VIEW_NOTICE}{' '}
                <Link href={href(searchText, category)} className="agi-ds-link">
                  {DEFAULT_VIEW_LINK_LABEL}
                </Link>
              </Prose>
            ) : null}

            <Prose>
              Servers that run as a local process have no URL, so those are added from the CLI.{' '}
              {CLI_AVAILABILITY_NOTE}
            </Prose>

            <nav aria-label="Categories" className="hidden w-full flex-wrap gap-2 sm:flex">
              <Link
                href={href(searchText, '', community)}
                aria-current={category ? undefined : 'page'}
                className={PILL_CLASS}
              >
                {ALL_CATEGORIES_LABEL}
              </Link>
              {DIRECTORY_CATEGORIES.map((name) => (
                <Link
                  key={name}
                  href={href(searchText, name, community)}
                  aria-current={category === name ? 'page' : undefined}
                  className={PILL_CLASS}
                >
                  {name}
                </Link>
              ))}
            </nav>

            {filtered ? (
              <Prose>
                {activeFilterSummary(searchText, category)}{' '}
                <Link href={href('', '', community)} className="agi-ds-link">
                  Clear filters
                </Link>
              </Prose>
            ) : null}

            {CONNECTORS_RELEASED ? (
              <Link
                href={signedIn ? CUSTOM_CONNECTOR_FORM_HREF : cta.href}
                className="agi-ds-card flex w-full items-center gap-3"
                data-testid="mcp-directory-custom-row"
              >
                <span
                  aria-hidden
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-foreground"
                >
                  <Plus className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">
                    {CUSTOM_ROW_TITLE}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {signedIn ? CUSTOM_ROW_SUBTITLE_SIGNED_IN : CUSTOM_ROW_SUBTITLE}
                  </span>
                </span>
              </Link>
            ) : null}

            {page.length === 0 ? (
              <Prose>
                {view.bootstrapComplete
                  ? 'No indexed connector matches that search yet.'
                  : 'The directory is still being indexed, so this search may be incomplete. Try again shortly.'}
              </Prose>
            ) : featuredOnPage.length > 0 ? (
              <>
                <p id={FEATURED_LABEL_ID} className={GROUP_LABEL_CLASS}>
                  {FEATURED_LABEL}
                </p>
                <ul aria-labelledby={FEATURED_LABEL_ID} className={GRID_CLASS}>
                  {featuredOnPage.map((record) => (
                    <DirectoryRecordCard key={record.id} record={record} />
                  ))}
                </ul>
                {restOnPage.length > 0 ? (
                  <>
                    <p id={ALL_CONNECTORS_LABEL_ID} className={GROUP_LABEL_CLASS}>
                      {ALL_CONNECTORS_LABEL}
                    </p>
                    <ul aria-labelledby={ALL_CONNECTORS_LABEL_ID} className={GRID_CLASS}>
                      {restOnPage.map((record) => (
                        <DirectoryRecordCard key={record.id} record={record} />
                      ))}
                    </ul>
                  </>
                ) : null}
              </>
            ) : (
              <ul className={GRID_CLASS}>
                {restOnPage.map((record) => (
                  <DirectoryRecordCard key={record.id} record={record} />
                ))}
              </ul>
            )}

            {truncated ? (
              <Prose>
                Showing the first {page.length.toLocaleString()} of {total}. Search or choose a
                category to narrow the list.
              </Prose>
            ) : null}
          </Stack>
        </Section>

        <section
          className="agi-lp-close agi-ds-slab"
          aria-labelledby="agi-mcp-directory-close-title"
        >
          <div className="agi-ds-container">
            <div className="agi-lp-close-inner">
              <h2 className="agi-ds-h2" id="agi-mcp-directory-close-title">
                Bring your own tools.
              </h2>
              <Prose size="lg">
                {BADGE_NOTE} {CUSTOM_CONNECTOR_NOTE}
              </Prose>
              <ButtonRow>
                <Button href={cta.href}>{cta.label}</Button>
                {signedIn ? null : (
                  <Button href={SIGN_UP_HREF} variant="secondary">
                    {CREATE_ACCOUNT_LABEL}
                  </Button>
                )}
                <Button href={helpHref('connectors')} variant="secondary">
                  {helpEntryPoint('connectors').label}
                </Button>
              </ButtonRow>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
