import Link from 'next/link';
import { Plus, Search } from 'lucide-react';

import { buildMetadata } from '@/lib/seo/metadata';
import { CREATE_ACCOUNT_LABEL, webEntryHref } from '@/features/marketing/components/system/nav';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/organisations/directory.module.css';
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
const SEARCH_INPUT_ID = 'agi-mcp-directory-search';
const CATEGORY_SELECT_ID = 'agi-mcp-directory-category';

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
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-mcp-directory-title">
        <h1 className="s-hero" id="agi-mcp-directory-title">
          MCP server directory
        </h1>
        <p className="s-lead">{HERO_LEDE}</p>
        <div className="s-actions">
          <Action href={cta.href}>{cta.label}</Action>
          {signedIn ? null : (
            <Action href={SIGN_UP_HREF} kind="line">
              {CREATE_ACCOUNT_LABEL}
            </Action>
          )}
          <a
            className="s-btn"
            data-kind="text"
            href="https://modelcontextprotocol.io/registry/about"
          >
            About the MCP registry
          </a>
        </div>
      </section>

      <section
        id="results"
        className={`s-wrap ${styles['results']}`}
        aria-labelledby="agi-mcp-directory-list-title"
      >
        <div className={styles['head']}>
          <h2 className="s-h2" id="agi-mcp-directory-list-title" tabIndex={-1}>
            Browse the directory.
          </h2>
          <p role="status" aria-atomic="true">
            {view.records.length === 0 && !view.bootstrapComplete ? (
              INDEX_BUILDING_COUNT_COPY
            ) : (
              <>
                {total} {selected.length === 1 ? 'connector' : 'connectors'}
                {view.bootstrapComplete ? '' : ' indexed so far'}
                {truncated ? `, showing the first ${page.length.toLocaleString()}` : ''}
              </>
            )}
          </p>
        </div>

        <form
          action={`${BASE_PATH}#agi-mcp-directory-list-title`}
          method="get"
          role="search"
          aria-label="Search connectors"
          className={styles['search']}
        >
          {community ? <input type="hidden" name={VIEW_PARAM} value={COMMUNITY_VIEW} /> : null}
          <div className={styles['query']}>
            <label htmlFor={SEARCH_INPUT_ID} className="sr-only">
              Search connectors
            </label>
            <Search size={20} aria-hidden="true" />
            <input
              id={SEARCH_INPUT_ID}
              type="search"
              name={SEARCH_PARAM}
              defaultValue={searchText}
              placeholder="Name, publisher or tool"
              enterKeyHint="search"
            />
          </div>
          <div className={styles['pick']}>
            <label htmlFor={CATEGORY_SELECT_ID} className="sr-only">
              Category
            </label>
            <select
              id={CATEGORY_SELECT_ID}
              name={CATEGORY_PARAM}
              defaultValue={category}
              className="s-input"
            >
              <option value="">{ALL_CATEGORIES_LABEL}</option>
              {DIRECTORY_CATEGORIES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="s-btn" data-kind="dark">
            Search
          </button>
        </form>

        <nav aria-label="Categories" className={styles['categories']}>
          <Link
            href={href(searchText, '', community)}
            aria-current={category ? undefined : 'page'}
            className={`s-chip ${styles['category']}`}
          >
            {ALL_CATEGORIES_LABEL}
          </Link>
          {DIRECTORY_CATEGORIES.map((name) => (
            <Link
              key={name}
              href={href(searchText, name, community)}
              aria-current={category === name ? 'page' : undefined}
              className={`s-chip ${styles['category']}`}
            >
              {name}
            </Link>
          ))}
        </nav>

        <div className={styles['notes']}>
          {filtered ? (
            <p>
              {activeFilterSummary(searchText, category)}{' '}
              <Link href={href('', '', community)} className="s-link">
                Clear filters
              </Link>
            </p>
          ) : null}
          {shortList ? (
            <p>
              {SHORT_LIST_NOTICE}{' '}
              <Link href={href('', '', true)} className="s-link">
                {SHORT_LIST_COMMUNITY_LINK_LABEL}
              </Link>
            </p>
          ) : null}
          {community ? (
            <p>
              {COMMUNITY_VIEW_NOTICE}{' '}
              <Link href={href(searchText, category)} className="s-link">
                {DEFAULT_VIEW_LINK_LABEL}
              </Link>
            </p>
          ) : null}
          <p>
            Servers that run as a local process have no URL, so those are added from the CLI.{' '}
            {CLI_AVAILABILITY_NOTE}
          </p>
        </div>

        {CONNECTORS_RELEASED ? (
          <Link
            href={signedIn ? CUSTOM_CONNECTOR_FORM_HREF : cta.href}
            className={styles['custom']}
            data-testid="mcp-directory-custom-row"
          >
            <span className="s-tile" aria-hidden="true">
              <Plus strokeWidth={1.75} />
            </span>
            <span>
              <strong>{CUSTOM_ROW_TITLE}</strong>
              <span>{signedIn ? CUSTOM_ROW_SUBTITLE_SIGNED_IN : CUSTOM_ROW_SUBTITLE}</span>
            </span>
          </Link>
        ) : null}

        {page.length === 0 ? (
          <p className={styles['empty']}>
            {view.bootstrapComplete
              ? 'No indexed connector matches that search yet.'
              : 'The directory is still being indexed, so this search may be incomplete. Try again shortly.'}
          </p>
        ) : featuredOnPage.length > 0 ? (
          <>
            <p id={FEATURED_LABEL_ID} className={styles['group']}>
              {FEATURED_LABEL}
            </p>
            <ul aria-labelledby={FEATURED_LABEL_ID} className={styles['list']} role="list">
              {featuredOnPage.map((record) => (
                <DirectoryRecordCard key={record.id} record={record} />
              ))}
            </ul>
            {restOnPage.length > 0 ? (
              <>
                <p id={ALL_CONNECTORS_LABEL_ID} className={styles['group']}>
                  {ALL_CONNECTORS_LABEL}
                </p>
                <ul
                  aria-labelledby={ALL_CONNECTORS_LABEL_ID}
                  className={styles['list']}
                  role="list"
                >
                  {restOnPage.map((record) => (
                    <DirectoryRecordCard key={record.id} record={record} />
                  ))}
                </ul>
              </>
            ) : null}
          </>
        ) : (
          <ul className={styles['list']} role="list">
            {restOnPage.map((record) => (
              <DirectoryRecordCard key={record.id} record={record} />
            ))}
          </ul>
        )}

        {truncated ? (
          <p className={styles['limit']}>
            Showing the first {page.length.toLocaleString()} of {total}. Search or choose a category
            to narrow the list.
          </p>
        ) : null}
      </section>

      <section
        className={`s-wrap ${styles['close']}`}
        aria-labelledby="agi-mcp-directory-close-title"
      >
        <h2 className="s-h2" id="agi-mcp-directory-close-title">
          Bring your own tools.
        </h2>
        <div>
          <p>
            {BADGE_NOTE} {CUSTOM_CONNECTOR_NOTE}
          </p>
          <p className={styles['closeLinks']}>
            <Link href={cta.href} className="s-link">
              {cta.label}
            </Link>
            {signedIn ? null : (
              <Link href={SIGN_UP_HREF} className="s-link">
                {CREATE_ACCOUNT_LABEL}
              </Link>
            )}
            <Link href={helpHref('connectors')} className="s-link">
              {helpEntryPoint('connectors').label}
            </Link>
          </p>
        </div>
      </section>
    </SitePage>
  );
}
