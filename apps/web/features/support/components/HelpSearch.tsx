'use client';

import { useId, useState } from 'react';
import { Spinner, translateUiPlural } from '@agiworkforce/ui';
import ReactMarkdown from 'react-markdown';

import { SearchDesk } from '@/features/site/reading/SearchDesk';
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
    <SearchDesk
      id={inputId}
      statusId={statusId}
      label="Search the help center"
      placeholder="Search help articles"
      value={query}
      onChange={setQuery}
      statusClassName={styles['status']}
      status={
        <>
          {isSearching ? (
            <span className={styles['searching']}>
              <Spinner size="sm" aria-hidden="true" />
              Searching
            </span>
          ) : null}
          {state.kind === 'results'
            ? translateUiPlural('common', 'counts.helpPagesMatch', state.results.length, {
                one: '{{count}} page matches.',
                other: '{{count}} pages match.',
              })
            : null}
          {state.kind === 'empty' ? (
            <p>Nothing here covers that yet. Ask about it: {reach}.</p>
          ) : null}
          {isUnavailable ? (
            <p>Search is not answering right now. The links below still work, or {reach}.</p>
          ) : null}
          {isError ? <p>That search did not go through. Try again, or {reach}.</p> : null}
        </>
      }
      items={
        state.kind === 'results'
          ? state.results.map((result) => ({
              section: result.category,
              title: result.title,
              href: result.path,
              snippet: (
                <ReactMarkdown
                  allowedElements={['strong', 'em', 'code', 'br']}
                  unwrapDisallowed
                  skipHtml
                >
                  {result.snippet}
                </ReactMarkdown>
              ),
            }))
          : []
      }
    />
  );
}
