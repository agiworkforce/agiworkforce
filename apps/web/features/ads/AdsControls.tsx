'use client';

import { useId, useState } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import {
  AD_TOPICS,
  type AdControlsResponse,
  type AdControlsUpdate,
  type AdTopic,
} from '@agiworkforce/cloud-contracts';
import { Button, translateUi, useConfirmAction } from '@agiworkforce/ui';
import { PageTitle } from '@shared/components/PaneTitle';
import { ProductNoticeHost } from '@shared/components/ProductNoticeHost';

import { deleteAdsData, updateAdControls } from './ads-client';

export interface AdsControlsProps {
  initial: AdControlsResponse;
  /** Ads are on for this person. Off, only the history and the delete action remain. */
  adsOn: boolean;
}

const TOPIC_DEFAULTS: Record<AdTopic, string> = {
  software: 'Software',
  developer_tools: 'Developer tools',
  productivity: 'Productivity',
  writing: 'Writing',
  learning: 'Learning',
  travel: 'Travel',
  food_and_drink: 'Food and drink',
  home: 'Home',
  electronics: 'Electronics',
  entertainment: 'Entertainment',
};

const EMPTY: AdControlsResponse = { history: [], hiddenAds: [], hiddenTopics: [] };

const SECTION_CLASS = 'flex flex-col gap-3';
const HEADING_CLASS = 'text-base font-semibold text-foreground';
const MUTED_CLASS = 'text-sm text-muted-foreground';
const ROW_CLASS =
  'flex min-h-11 items-center justify-between gap-3 border-b border-border py-2 last:border-b-0';
const ACTION_CLASS = 'shrink-0 pointer-coarse:min-h-11';

function topicLabel(topic: AdTopic): string {
  return translateUi('ads', `topics.${topic}`, TOPIC_DEFAULTS[topic]);
}

function formatShown(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

/**
 * The Ads controls page body: the last 30 days of ads shown with the reason,
 * the ads the person hid, the topics they turned off, and "Delete ads data".
 * It holds no ad state beyond what the server last returned. With ads off for
 * the person it offers nothing that would create new ad data.
 */
export function AdsControls({ initial, adsOn }: AdsControlsProps) {
  const headingId = useId();
  // The strings resolve through translateUi, which does not re-render on its own: subscribing here
  // re-renders the page once the detected language has loaded.
  useTranslation('ads');
  const { confirm, dialog } = useConfirmAction();
  const [data, setData] = useState<AdControlsResponse>(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const apply = async (update: AdControlsUpdate) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      setData(await updateAdControls(update));
    } catch {
      setNotice(translateUi('ads', 'controls.saveError', "Couldn't save that change."));
    } finally {
      setBusy(false);
    }
  };

  const requestDelete = () =>
    confirm({
      title: translateUi('ads', 'controls.delete.confirmTitle', 'Delete your ads data?'),
      description: translateUi(
        'ads',
        'controls.delete.confirmBody',
        "This permanently deletes your ad history, hidden ads and hidden topics. You can't undo it.",
      ),
      confirmLabel: translateUi('ads', 'controls.delete.confirmAction', 'Delete ads data'),
      cancelLabel: translateUi('ads', 'cancel', 'Cancel'),
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteAdsData();
          setData(EMPTY);
          setNotice(translateUi('ads', 'controls.delete.done', 'Your ads data was deleted.'));
        } catch {
          setNotice(translateUi('ads', 'controls.deleteError', "Couldn't delete your ads data."));
        }
      },
    });

  return (
    // The page has no shell, so without its own notice host the status notice falls back to a
    // fixed band over the content. Hosting it here reserves the band above the heading instead.
    <div className="relative bg-background pt-[var(--agi-product-notice-inset,0px)]">
      <ProductNoticeHost />
      <main
        id="main-content"
        aria-labelledby={headingId}
        className="min-h-[100dvh] bg-background px-gutter-compact pb-8 pt-6 text-foreground sm:px-gutter-regular"
      >
        <div className="mx-auto flex w-full max-w-[672px] flex-col gap-8">
          <header className="flex flex-col gap-1">
            <PageTitle id={headingId}>
              {translateUi('ads', 'controls.title', 'Ads controls')}
            </PageTitle>
            <p className={MUTED_CLASS}>
              {translateUi(
                'ads',
                'controls.intro',
                'Ads are separate from your answers and never change them.',
              )}
            </p>
          </header>

          <p role="status" className={`${MUTED_CLASS} min-h-5`}>
            {notice}
          </p>

          <section aria-labelledby={`${headingId}-history`} className={SECTION_CLASS}>
            <h2 id={`${headingId}-history`} className={HEADING_CLASS}>
              {translateUi('ads', 'controls.history.title', 'Ads shown in the last 30 days')}
            </h2>
            {data.history.length === 0 ? (
              <p className={MUTED_CLASS}>
                {translateUi('ads', 'controls.history.empty', 'No ads shown in the last 30 days.')}
              </p>
            ) : (
              <ul>
                {data.history.map((item) => (
                  <li key={item.decisionId} className={ROW_CLASS}>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">
                        {item.ad.advertiser}, {item.ad.title}
                      </span>
                      <span className={`${MUTED_CLASS} truncate`}>
                        {translateUi('ads', 'why.matched', 'Matched topic: {{topic}}', {
                          topic: topicLabel(item.why.topic),
                        })}
                        {', '}
                        <time dateTime={item.shownAt} suppressHydrationWarning>
                          {formatShown(item.shownAt)}
                        </time>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {adsOn ? (
            <>
              <section aria-labelledby={`${headingId}-hidden`} className={SECTION_CLASS}>
                <h2 id={`${headingId}-hidden`} className={HEADING_CLASS}>
                  {translateUi('ads', 'controls.hiddenAds.title', 'Hidden ads')}
                </h2>
                {data.hiddenAds.length === 0 ? (
                  <p className={MUTED_CLASS}>
                    {translateUi('ads', 'controls.hiddenAds.empty', "You haven't hidden any ads.")}
                  </p>
                ) : (
                  <ul>
                    {data.hiddenAds.map((ad) => (
                      <li key={ad.id} className={ROW_CLASS}>
                        <span className="min-w-0 truncate text-sm">
                          {ad.advertiser}, {ad.title}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          className={ACTION_CLASS}
                          aria-label={translateUi(
                            'ads',
                            'controls.hiddenAds.unhideLabel',
                            'Unhide {{title}}',
                            { title: ad.title },
                          )}
                          onClick={() => void apply({ action: 'unhide_ad', adId: ad.id })}
                        >
                          {translateUi('ads', 'controls.hiddenAds.unhide', 'Unhide')}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby={`${headingId}-topics`} className={SECTION_CLASS}>
                <div className="flex flex-col gap-1">
                  <h2 id={`${headingId}-topics`} className={HEADING_CLASS}>
                    {translateUi('ads', 'controls.topics.title', 'Topics')}
                  </h2>
                  <p className={MUTED_CLASS}>
                    {translateUi(
                      'ads',
                      'controls.topics.description',
                      "Hide the topics you don't want ads about.",
                    )}
                  </p>
                </div>
                <ul>
                  {AD_TOPICS.map((topic) => {
                    const hidden = data.hiddenTopics.includes(topic);
                    const label = topicLabel(topic);
                    return (
                      <li key={topic} className={ROW_CLASS}>
                        <span className="text-sm">
                          {label}
                          {hidden ? (
                            <span className={`${MUTED_CLASS} ms-2`}>
                              {translateUi('ads', 'controls.topics.hiddenState', 'Hidden')}
                            </span>
                          ) : null}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          className={ACTION_CLASS}
                          aria-label={
                            hidden
                              ? translateUi(
                                  'ads',
                                  'controls.topics.showLabel',
                                  'Show ads about {{topic}}',
                                  { topic: label },
                                )
                              : translateUi(
                                  'ads',
                                  'controls.topics.hideLabel',
                                  'Hide ads about {{topic}}',
                                  { topic: label },
                                )
                          }
                          onClick={() =>
                            void apply({ action: hidden ? 'show_topic' : 'hide_topic', topic })
                          }
                        >
                          {hidden
                            ? translateUi('ads', 'controls.topics.show', 'Show')
                            : translateUi('ads', 'controls.topics.hide', 'Hide')}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          ) : null}

          <section className={SECTION_CLASS}>
            <div>
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                className="pointer-coarse:min-h-11"
                onClick={requestDelete}
              >
                {translateUi('ads', 'controls.delete.action', 'Delete ads data')}
              </Button>
            </div>
          </section>
        </div>
        {dialog}
      </main>
    </div>
  );
}
