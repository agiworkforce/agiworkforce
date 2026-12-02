'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Spinner } from '@agiworkforce/ui';

import { Prose, Stack } from '@/features/marketing/components/system';
import { LinkGrid } from '@/features/marketing/components/pages/features/Shared';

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
    <Stack gap="loose" className="agi-ds-full agi-ds-measure-search">
      <div className="agi-ds-field agi-ds-full">
        <label className="agi-ds-field-label" htmlFor={inputId}>
          Search the documentation
        </label>
        <input
          id={inputId}
          className="agi-ds-input"
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Search guides and the API reference"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-describedby={statusId}
        />
      </div>

      <div id={statusId} role="status" aria-live="polite">
        {searching && index.kind === 'loading' ? (
          <span className="agi-ds-field-label" style={{ display: 'inline-flex', gap: '0.5rem' }}>
            <Spinner size="sm" aria-hidden="true" />
            Loading search
          </span>
        ) : null}
        {searching && index.kind === 'ready' ? (
          <Prose size="sm">
            {results.length === 0
              ? 'No page covers that yet. The help centre answers account and billing questions.'
              : results.length === 1
                ? '1 section matches.'
                : `${results.length} sections match.`}
          </Prose>
        ) : null}
        {index.kind === 'error' ? (
          <Prose size="sm">Search is not loading right now. The links below still work.</Prose>
        ) : null}
      </div>

      {results.length > 0 ? (
        <LinkGrid
          items={results.map((result) => ({
            meta: result.section,
            title: result.heading ? `${result.title}: ${result.heading}` : result.title,
            href: result.href,
            body: result.snippet,
          }))}
        />
      ) : null}
    </Stack>
  );
}
