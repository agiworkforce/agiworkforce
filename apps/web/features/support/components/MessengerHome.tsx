'use client';

import { useId } from 'react';
import ReactMarkdown from 'react-markdown';
import { ChevronRight, Search, Send, UserRound } from 'lucide-react';
import { Spinner } from '@agiworkforce/ui';
import type {
  SupportCaseCategory,
  SupportConversationSummary,
} from '@agiworkforce/cloud-contracts/support';
import type { SupportConversationList } from '../hooks/useSupportConversations';
import { useHelpSearch } from '../hooks/useHelpSearch';
import { describeSupportFailure } from '../lib/conversation-client';
import { ACCESSIBILITY_CATEGORY } from '../lib/categories';
import { hasUnseenActivity } from '../lib/last-seen';
import { closeSupportMessenger } from '../lib/messenger-store';
import { MessengerClaimable } from './MessengerClaimable';
import { ASSISTANT_NAME } from './MessengerMessage';
import { MESSENGER_SHEET_QUERY } from '../lib/layout';
import styles from './Messenger.module.css';

/** Requests the assistant is built to resolve (spec "Goal"), sent as the first message. */
export const SUPPORT_SUGGESTED_QUESTIONS = [
  'I cannot sign in to my account',
  'How do I cancel my subscription?',
  'I was charged and want a refund',
  'Something is not working as expected',
] as const;

const HOME_RECENT_COUNT = 3;

function relativeTime(iso: string): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  const seconds = Math.round((at - Date.now()) / 1000);
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' });
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(0, 'second');
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), 'hour');
  if (abs < 604_800) return format.format(Math.round(seconds / 86_400), 'day');
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function statusFor(summary: SupportConversationSummary): {
  label: string;
  tone: 'attention' | 'done' | 'normal';
} {
  if (summary.case) {
    const status = summary.case.customerStatus;
    return {
      label: summary.case.statusLabel,
      tone:
        status === 'waiting_for_you'
          ? 'attention'
          : status === 'resolved' || status === 'closed'
            ? 'done'
            : 'normal',
    };
  }
  if (summary.status === 'closed') return { label: 'Closed', tone: 'done' };
  return { label: 'With the assistant', tone: 'normal' };
}

function previewFor(summary: SupportConversationSummary): string {
  if (!summary.lastMessagePreview) return 'No messages yet';
  const who =
    summary.lastMessageAuthor === 'user'
      ? 'You: '
      : summary.lastMessageAuthor === 'agent'
        ? 'Support team: '
        : '';
  return `${who}${summary.lastMessagePreview}`;
}

export function ConversationRows({
  conversations,
  onOpen,
}: {
  conversations: readonly SupportConversationSummary[];
  onOpen: (conversationId: string) => void;
}) {
  return (
    <ul className={styles['list']}>
      {conversations.map((summary) => {
        const status = statusFor(summary);
        const unseen = hasUnseenActivity(summary.id, summary.lastSeq);
        const title = summary.title ?? summary.lastMessagePreview ?? 'Support conversation';
        return (
          <li key={summary.id}>
            <button
              type="button"
              className={styles['row']}
              onClick={() => {
                onOpen(summary.id);
              }}
            >
              <span className={styles['rowMain']}>
                <span className={styles['rowTitle']}>{title}</span>
                <span className={styles['rowPreview']}>{previewFor(summary)}</span>
                <span>
                  <span className={styles['status']} data-tone={status.tone}>
                    {status.label}
                  </span>
                </span>
              </span>
              <span className={styles['rowMeta']}>
                <time dateTime={summary.lastActivityAt}>
                  {relativeTime(summary.lastActivityAt)}
                </time>
                {unseen ? (
                  <>
                    <span className={styles['unread']} aria-hidden="true" />
                    <span className="sr-only">New activity</span>
                  </>
                ) : null}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ConversationsCard({
  list,
  limit,
  onOpen,
  onSeeAll,
}: {
  list: SupportConversationList;
  limit: number | null;
  onOpen: (conversationId: string) => void;
  onSeeAll: (() => void) | null;
}) {
  const { state } = list;
  if (state.kind === 'loading') {
    return (
      <div className={styles['card']}>
        <div className={styles['loadingRow']} role="status">
          <Spinner size="sm" aria-hidden="true" />
          Loading your conversations
        </div>
      </div>
    );
  }
  if (state.kind === 'error') {
    return (
      <div className={styles['card']}>
        <div className={styles['notice']} role="alert">
          <p>{describeSupportFailure(state.failure, 'list')}</p>
          <button type="button" className={styles['secondaryButton']} onClick={list.refresh}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (state.conversations.length === 0) return null;
  const shown = limit === null ? state.conversations : state.conversations.slice(0, limit);
  const more = limit !== null && state.conversations.length > limit;
  return (
    <div className={styles['card']}>
      <ConversationRows conversations={shown} onOpen={onOpen} />
      {more && onSeeAll ? (
        <div className={styles['listFooter']}>
          <button type="button" className={styles['textButton']} onClick={onSeeAll}>
            See all conversations
          </button>
        </div>
      ) : null}
      {limit === null && state.nextCursor ? (
        <div className={styles['listFooter']}>
          <button
            type="button"
            className={styles['textButton']}
            disabled={list.loadingMore}
            onClick={list.loadMore}
          >
            {list.loadingMore ? 'Loading' : 'Show older conversations'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SearchResults({
  query,
  openInNewTab,
  onAsk,
}: {
  query: string;
  openInNewTab: boolean;
  onAsk: (question: string) => void;
}) {
  const { state, retry } = useHelpSearch(query);
  const linkTarget = openInNewTab ? { target: '_blank', rel: 'noopener' } : {};
  return (
    <div className={styles['card']} aria-live="polite">
      {state.kind === 'searching' ? (
        <div className={styles['loadingRow']} role="status">
          <Spinner size="sm" aria-hidden="true" />
          Searching help articles
        </div>
      ) : null}
      {state.kind === 'results' ? (
        <ul className={styles['list']} aria-label="Help articles">
          {state.results.map((result) => (
            <li key={result.path}>
              <a
                className={styles['articleLink']}
                href={result.path}
                {...linkTarget}
                onClick={() => {
                  // On a phone the messenger covers the page; leave the article readable.
                  if (!openInNewTab && window.matchMedia(MESSENGER_SHEET_QUERY).matches) {
                    closeSupportMessenger();
                  }
                }}
              >
                <span className={styles['articleTitle']}>{result.title}</span>
                <span className={styles['articleMeta']}>{result.category}</span>
                <span className={styles['articleSnippet']}>
                  <ReactMarkdown
                    allowedElements={['strong', 'em', 'code']}
                    unwrapDisallowed
                    skipHtml
                  >
                    {result.snippet}
                  </ReactMarkdown>
                </span>
                {openInNewTab ? <span className="sr-only"> (opens in a new tab)</span> : null}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {state.kind === 'empty' || state.kind === 'unavailable' || state.kind === 'error' ? (
        <div className={styles['notice']}>
          <p>
            {state.kind === 'empty'
              ? 'No article covers that yet.'
              : state.kind === 'unavailable'
                ? 'Article search is not answering right now.'
                : 'That search did not go through.'}
          </p>
          {state.kind === 'error' ? (
            <button type="button" className={styles['textButton']} onClick={retry}>
              Search again
            </button>
          ) : null}
        </div>
      ) : null}
      {state.kind !== 'searching' && query.trim().length >= 2 ? (
        <div className={styles['listFooter']}>
          <button
            type="button"
            className={styles['textButton']}
            onClick={() => {
              onAsk(query.trim());
            }}
          >
            Ask the assistant instead
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function MessengerHome({
  list,
  query,
  onQueryChange,
  openArticlesInNewTab,
  onStart,
  onOpenConversation,
  onSeeAll,
  signedIn,
}: {
  signedIn: boolean | null;
  list: SupportConversationList;
  query: string;
  onQueryChange: (query: string) => void;
  openArticlesInNewTab: boolean;
  onStart: (
    firstMessage: string | null,
    requestPerson?: boolean,
    category?: SupportCaseCategory | null,
  ) => void;
  onOpenConversation: (conversationId: string) => void;
  onSeeAll: () => void;
}) {
  const searchId = useId();
  const searching = query.trim().length >= 2;
  const hasConversations = list.state.kind === 'ready' && list.state.conversations.length > 0;

  return (
    <div className={styles['home']}>
      <div className={styles['welcome']}>
        <h2>How can we help?</h2>
        <p>{`The ${ASSISTANT_NAME} answers right away, and you can ask for a person from the support team at any point.`}</p>
      </div>

      <div>
        <label className="sr-only" htmlFor={searchId}>
          Search help articles
        </label>
        <div className={styles['searchField']}>
          <Search className={styles['searchIcon']} aria-hidden="true" />
          <input
            id={searchId}
            className={styles['searchInput']}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Search help articles"
            value={query}
            onChange={(event) => {
              onQueryChange(event.target.value);
            }}
          />
        </div>
      </div>

      {searching ? (
        <SearchResults
          query={query}
          openInNewTab={openArticlesInNewTab}
          onAsk={(question) => {
            onQueryChange('');
            onStart(question);
          }}
        />
      ) : (
        <>
          <div className={styles['card']}>
            <button
              type="button"
              className={styles['startButton']}
              onClick={() => {
                onStart(null);
              }}
            >
              <span className={styles['startText']}>
                <span className={styles['startTitle']}>Send us a message</span>
                <span className={styles['startDetail']}>
                  Describe the problem in your own words
                </span>
              </span>
              <span className={styles['startIcon']} aria-hidden="true">
                <Send />
              </span>
            </button>
            <button
              type="button"
              className={styles['startButton']}
              data-secondary=""
              onClick={() => {
                onStart(null, true);
              }}
            >
              <span className={styles['startText']}>
                <span className={styles['startTitle']}>Talk to a person</span>
                <span className={styles['startDetail']}>
                  A specialist from the support team replies here
                </span>
              </span>
              <span className={styles['startIconQuiet']} aria-hidden="true">
                <UserRound />
              </span>
            </button>
          </div>

          {hasConversations || list.state.kind !== 'ready' ? (
            <section aria-labelledby={`${searchId}-recent`}>
              <h3 id={`${searchId}-recent`} className={styles['sectionLabel']}>
                Your conversations
              </h3>
              <ConversationsCard
                list={list}
                limit={HOME_RECENT_COUNT}
                onOpen={onOpenConversation}
                onSeeAll={onSeeAll}
              />
            </section>
          ) : null}

          {signedIn === true ? (
            <MessengerClaimable
              onClaimed={(conversationId) => {
                list.refresh();
                onOpenConversation(conversationId);
              }}
            />
          ) : null}

          <section aria-labelledby={`${searchId}-suggested`}>
            <h3 id={`${searchId}-suggested`} className={styles['sectionLabel']}>
              Common questions
            </h3>
            <ul className={styles['suggestions']}>
              {SUPPORT_SUGGESTED_QUESTIONS.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    className={styles['suggestion']}
                    onClick={() => {
                      onStart(question);
                    }}
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div>
            <button
              type="button"
              className={styles['textButton']}
              onClick={() => {
                onStart(null, true, ACCESSIBILITY_CATEGORY);
              }}
            >
              Report an accessibility barrier
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function MessengerConversationList({
  list,
  onOpen,
  onStart,
}: {
  list: SupportConversationList;
  onOpen: (conversationId: string) => void;
  onStart: () => void;
}) {
  const empty = list.state.kind === 'ready' && list.state.conversations.length === 0;
  return (
    <div className={styles['home']}>
      {empty ? (
        <div className={`${styles['notice']} ${styles['centered']}`}>
          <p>No conversations yet. Anything you ask support shows up here.</p>
        </div>
      ) : (
        <ConversationsCard list={list} limit={null} onOpen={onOpen} onSeeAll={null} />
      )}
      <div className={styles['centerRow']}>
        <button type="button" className={styles['primaryButton']} onClick={onStart}>
          New conversation
          <ChevronRight aria-hidden="true" width={16} height={16} />
        </button>
      </div>
    </div>
  );
}
