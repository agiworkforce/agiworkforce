'use client';

import { useEffect } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { Spinner } from '@agiworkforce/ui';
import type { WorkspaceSupportAccessEntry } from '@agiworkforce/cloud-contracts';
import { useNow } from '@/features/support-desk/lib/use-now';
import { shortDateTime } from '@shared/utils/format';

import { useSupportAccess } from '../hooks/use-support-access';

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
} as const;

const buttonClass =
  'rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

const buttonStyle = { borderColor: 'var(--settings-border)', color: 'var(--text-1)' } as const;

const when = (iso: string) => shortDateTime(new Date(iso));

/** Over by this computer's clock, which can be wrong: a reason to ask the server, no answer. */
const mayHaveEnded = (entry: WorkspaceSupportAccessEntry, now: number) =>
  entry.accessUntil !== null &&
  !entry.ended &&
  !entry.endLogged &&
  Date.parse(entry.accessUntil) <= now;

function Entry({ entry }: { entry: WorkspaceSupportAccessEntry }) {
  const { t, i18n } = useTranslation('settings');
  // The step that ends an access is logged up to a day later; its approval already says when.
  const facts = [
    entry.ended && !entry.endLogged && t('supportAccess.steps.expired'),
    entry.purpose &&
      t('supportAccess.purpose', { purpose: t(`supportAccess.purposes.${entry.purpose}`) }),
    entry.data.length > 0 &&
      t('supportAccess.data', {
        data: new Intl.ListFormat(i18n.language, { type: 'unit' }).format(
          entry.data.map((scope) => t(`supportAccess.scopes.${scope}`)),
        ),
      }),
    entry.entriesRead !== null &&
      t('supportAccess.entriesRead', {
        number: entry.entriesRead.toLocaleString(i18n.language),
      }),
    entry.reason && t('supportAccess.reason', { reason: entry.reason }),
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <li className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          {t(`supportAccess.steps.${entry.step}`, {
            company: COMPANY_SITE_NAME,
            ...(entry.accessUntil ? { time: when(entry.accessUntil) } : {}),
          })}
        </p>
        {facts.map((fact) => (
          <p
            key={fact}
            className="mt-0.5 break-words text-xs leading-relaxed"
            style={{ color: 'var(--text-3)' }}
          >
            {fact}
          </p>
        ))}
      </div>
      <time
        dateTime={entry.at}
        className="shrink-0 text-xs leading-relaxed tabular-nums"
        style={{ color: 'var(--text-3)' }}
      >
        {when(entry.at)}
      </time>
    </li>
  );
}

/** Staff access as the workspace's owners and admins read it, whatever staff wrote elsewhere. */
export function WorkspaceSupportAccess() {
  const { t } = useTranslation('settings');
  const query = useSupportAccess();
  const now = useNow();
  const company = COMPANY_SITE_NAME;
  const pages = query.data?.pages ?? [];
  const entries = pages.flatMap((page) => page?.entries ?? []);
  const { refetch } = query;
  const askAgain = entries.some((entry) => mayHaveEnded(entry, now));

  useEffect(() => {
    if (askAgain) void refetch({ cancelRefetch: false });
  }, [askAgain, now, refetch]);

  if (query.isPending) {
    return (
      <div
        className="flex items-center gap-2"
        style={{ ...cardStyle, padding: 'var(--space-5)', color: 'var(--text-3)', fontSize: 13 }}
      >
        <Spinner size="sm" />
        {t('supportAccess.loading')}
      </div>
    );
  }

  if (query.isError && !query.data) {
    return (
      <div role="alert" style={{ ...cardStyle, padding: 'var(--space-5)' }}>
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          {t('supportAccess.failed')}
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className={`mt-3 ${buttonClass}`}
          style={buttonStyle}
        >
          {t('supportAccess.tryAgain')}
        </button>
      </div>
    );
  }

  if (!pages[0]) return null;

  return (
    <section style={cardStyle} aria-labelledby="support-access-heading">
      <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
        <h2 id="support-access-heading" className="text-h5" style={{ color: 'var(--text-1)' }}>
          {t('supportAccess.title')}
        </h2>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          {t('supportAccess.intro', { company })}
        </p>
      </div>

      {entries.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
            {t('supportAccess.empty')}
          </p>
          <p
            className="mx-auto mt-1 max-w-sm text-xs leading-relaxed"
            style={{ color: 'var(--text-3)' }}
          >
            {t('supportAccess.emptyHint', { company })}
          </p>
        </div>
      ) : (
        <ul
          className="divide-y divide-[var(--settings-border)]"
          aria-labelledby="support-access-heading"
        >
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ul>
      )}

      {query.hasNextPage ? (
        <div
          className="flex flex-wrap items-center gap-3 border-t px-5 py-3"
          style={{ borderColor: 'var(--settings-border)' }}
        >
          <button
            type="button"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            className={buttonClass}
            style={buttonStyle}
          >
            {query.isFetchingNextPage ? t('supportAccess.loadingOlder') : t('supportAccess.older')}
          </button>
          {query.isFetchNextPageError ? (
            <p
              role="alert"
              className="text-xs"
              style={{ color: 'var(--settings-destructive-text)' }}
            >
              {t('supportAccess.olderFailed')}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
