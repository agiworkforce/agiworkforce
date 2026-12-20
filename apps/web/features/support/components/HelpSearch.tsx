'use client';

import { useId, useState } from 'react';
import { Spinner, translateUiPlural } from '@agiworkforce/ui';
import ReactMarkdown from 'react-markdown';

import { Prose, Stack } from '@/features/marketing/components/system';
import { LinkGrid } from '@/features/marketing/components/pages/features/Shared';
import { useEmbeddedPage } from '@shared/components/layout/EmbeddedPage';

import { CONTACT_EMAIL } from '@/lib/legal-constants';

import { useHelpSearch } from '../hooks/useHelpSearch';
import { MessageSupportLink } from './MessageSupportLink';
import styles from './HelpSearch.module.css';

export function HelpSearch({ initialQuery = '' }: { initialQuery?: string }) {
  const inputId = useId();
  const statusId = useId();
  const [query, setQuery] = useState(initialQuery);
  const embedded = useEmbeddedPage();
  const { state } = useHelpSearch(query, { embedded });
  // An embedded page (the phone app's help) has no messenger, so it points at email.
  const reach = embedded ? (
    <>email {CONTACT_EMAIL}</>
  ) : (
    <MessageSupportLink>message support</MessageSupportLink>
  );

  const isSearching = state.kind === 'searching';
  const isError = state.kind === 'error';
  const isUnavailable = state.kind === 'unavailable';

  return (
    <Stack gap="loose" className="agi-ds-full agi-ds-measure-search">
      <div className="agi-ds-field agi-ds-full">
        <label className="agi-ds-field-label" htmlFor={inputId}>
          Search the help centre
        </label>
        <input
          id={inputId}
          className="agi-ds-input"
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Search help articles"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          aria-describedby={statusId}
        />
      </div>

      {/* One live region for every outcome, so a screen reader hears the result
          count change rather than only seeing the list appear. */}
      <div id={statusId} role="status" aria-live="polite" className={styles['status']}>
        {isSearching ? (
          <span className="agi-ds-field-label" style={{ display: 'inline-flex', gap: '0.5rem' }}>
            <Spinner size="sm" aria-hidden="true" />
            Searching
          </span>
        ) : null}
        {state.kind === 'results' ? (
          <Prose size="sm">
            {translateUiPlural('common', 'counts.helpPagesMatch', state.results.length, {
              one: '{{count}} page matches.',
              other: '{{count}} pages match.',
            })}
          </Prose>
        ) : null}
        {state.kind === 'empty' ? (
          <Prose size="sm">Nothing here covers that yet. Ask about it: {reach}.</Prose>
        ) : null}
        {isUnavailable ? (
          <Prose size="sm">
            Search is not answering right now. The links below still work, or {reach}.
          </Prose>
        ) : null}
        {isError ? (
          <Prose size="sm">That search did not go through. Try again, or {reach}.</Prose>
        ) : null}
      </div>

      {state.kind === 'results' ? (
        <LinkGrid
          items={state.results.map((result) => ({
            meta: result.category,
            title: result.title,
            href: result.path,
            body: (
              <ReactMarkdown
                allowedElements={['strong', 'em', 'code', 'br']}
                unwrapDisallowed
                skipHtml
              >
                {result.snippet}
              </ReactMarkdown>
            ),
          }))}
        />
      ) : null}
    </Stack>
  );
}
