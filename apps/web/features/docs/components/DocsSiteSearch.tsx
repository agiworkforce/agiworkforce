'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Spinner } from '@agiworkforce/ui';

import { SearchDesk } from '@/features/site/reading/SearchDesk';

import { DOCS_SEARCH_INDEX_PATH } from '../site/docs-paths';
import { rankDocsSearch, type DocsSearchEntry } from '../site/docs-search';

type IndexState =
  { kind: 'loading' } | { kind: 'ready'; entries: readonly DocsSearchEntry[] } | { kind: 'error' };

const MIN_QUERY_LENGTH = 2;

export function DocsSiteSearch() {
  const inputId = useId();
  const statusId = useId();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<IndexState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetch(DOCS_SEARCH_INDEX_PATH, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { entries?: DocsSearchEntry[] };
        setIndex({ kind: 'ready', entries: body.entries ?? [] });
      })
      .catch(() => {
        if (!controller.signal.aborted) setIndex({ kind: 'error' });
      });
    return () => controller.abort();
  }, []);

  const text = query.trim();
  const results = useMemo(
    () =>
      index.kind === 'ready' && text.length >= MIN_QUERY_LENGTH
        ? rankDocsSearch(index.entries, text)
        : [],
    [index, text],
  );
  const searching = text.length >= MIN_QUERY_LENGTH;

  return (
    <SearchDesk
      id={inputId}
      statusId={statusId}
      label="Search the documentation"
      placeholder="Search guides and the API reference"
      value={query}
      onChange={setQuery}
      status={
        <>
          {searching && index.kind === 'loading' ? (
            <span className="dx-search-loading">
              <Spinner size="sm" aria-hidden="true" />
              Loading search
            </span>
          ) : null}
          {searching && index.kind === 'ready'
            ? results.length === 0
              ? 'No page covers that yet. The help center answers account and billing questions.'
              : results.length === 1
                ? '1 section matches.'
                : `${results.length} sections match.`
            : null}
          {index.kind === 'error'
            ? 'Search is not loading right now. The links below still work.'
            : null}
        </>
      }
      items={results.map((result) => ({
        section: result.section,
        title: result.heading ? `${result.title}: ${result.heading}` : result.title,
        href: result.href,
        snippet: result.snippet,
      }))}
    />
  );
}
