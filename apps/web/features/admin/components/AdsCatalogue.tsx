'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AD_BODY_MAX_CHARS,
  AD_CTA_LABEL_MAX_CHARS,
  AD_LANGUAGES,
  AD_TITLE_MAX_CHARS,
  AD_TOPICS,
} from '@agiworkforce/cloud-contracts';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { adminMutate } from './admin-mutate';
import {
  ADS_CREATIVES_ENDPOINT,
  STATUS_LABEL,
  fromLocalInput,
  changeStatusLabel,
  readCreatives,
  reviewerLabel,
  toLocalInput,
  type CatalogueCreative,
} from './ads-panel-model';

const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';
const STATUS_FILTERS = ['all', 'draft', 'approved', 'paused'] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

interface FormState {
  id: string | null;
  locale: string;
  topics: string[];
  title: string;
  body: string;
  ctaLabel: string;
  href: string;
  imagePath: string;
  startsAt: string;
  endsAt: string;
}

const EMPTY_FORM: FormState = {
  id: null,
  locale: AD_LANGUAGES[0],
  topics: [],
  title: '',
  body: '',
  ctaLabel: '',
  href: '',
  imagePath: '',
  startsAt: '',
  endsAt: '',
};

const isSameOriginPath = (value: string): boolean =>
  value.startsWith('/') && !value.startsWith('//') && !/[\\\s]/.test(value);

function formFor(creative: CatalogueCreative): FormState {
  return {
    id: creative.id,
    locale: creative.locale,
    topics: creative.topics,
    title: creative.title,
    body: creative.body,
    ctaLabel: creative.ctaLabel,
    href: creative.href,
    imagePath: creative.imagePath ?? '',
    startsAt: toLocalInput(creative.startsAt),
    endsAt: toLocalInput(creative.endsAt),
  };
}

/** The creative as the route takes it, or the sentence that says what is missing. */
function creativeFrom(
  form: FormState,
): { creative: Record<string, unknown> } | { problem: string } {
  const title = form.title.trim();
  const body = form.body.trim();
  const ctaLabel = form.ctaLabel.trim();
  const href = form.href.trim();
  const imagePath = form.imagePath.trim();
  if (!title || !body || !ctaLabel) return { problem: 'Add a title, a body and a button label.' };
  if (form.topics.length === 0) return { problem: 'Choose at least one topic.' };
  if (!isSameOriginPath(href))
    return { problem: 'The link must be a path on this site, like /pricing.' };
  if (imagePath && !isSameOriginPath(imagePath)) {
    return { problem: 'The image must be a path on this site.' };
  }
  const startsAt = fromLocalInput(form.startsAt);
  const endsAt = fromLocalInput(form.endsAt);
  if ((form.startsAt && !startsAt) || (form.endsAt && !endsAt)) {
    return { problem: 'Check the start and end dates.' };
  }
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    return { problem: 'The ad must end after it starts.' };
  }
  return {
    creative: {
      locale: form.locale,
      topics: form.topics,
      title,
      body,
      ctaLabel,
      href,
      ...(imagePath ? { imagePath } : {}),
      ...(startsAt ? { startsAt } : {}),
      ...(endsAt ? { endsAt } : {}),
    },
  };
}

const windowLine = (creative: CatalogueCreative): string =>
  creative.startsAt || creative.endsAt
    ? `${creative.startsAt ? formatDateTime(creative.startsAt) : 'any time'} to ${creative.endsAt ? formatDateTime(creative.endsAt) : 'no end'}`
    : 'No dates set';

const reviewLine = (creative: CatalogueCreative, viewer: string | null): string =>
  creative.reviewedAt
    ? `Reviewed by ${creative.reviewedBy ? reviewerLabel(creative.reviewedBy, viewer) : 'unknown'} on ${formatDateTime(creative.reviewedAt)}`
    : 'Not reviewed';

const changeLine = (creative: CatalogueCreative): string | null =>
  creative.lastChange
    ? `Last change: ${changeStatusLabel(creative.lastChange.status)} by ${creative.lastChange.actorLabel ?? 'an unknown operator'} on ${formatDateTime(creative.lastChange.at)}`
    : null;

type Action = 'review' | 'approve' | 'pause';

/**
 * The house-ad catalogue: draft, review, approve, pause. Nothing is served until
 * an ad is reviewed and approved, an approved ad is never edited in place, and a
 * paused ad comes back only through a fresh review. Each change is confirmed and
 * the server writes who made it.
 */
export default function AdsCatalogue() {
  const [creatives, setCreatives] = useState<CatalogueCreative[] | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [form, setForm] = useState<FormState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmAction();

  const load = useCallback(async () => {
    try {
      const read = readCreatives(await requestJson<unknown>(ADS_CREATIVES_ENDPOINT));
      if (!read) {
        setError('Could not load the house ads.');
        return;
      }
      setCreatives(read.creatives);
      setViewer(read.viewer);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the house ads.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = useCallback(
    async (payload: unknown, done: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await adminMutate(ADS_CREATIVES_ENDPOINT, 'POST', payload);
        setNotice(done);
        setForm(null);
        await load();
      } catch (e) {
        setError(toUserMessage(e, 'The change was not made.'));
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const act = useCallback(
    (creative: CatalogueCreative, action: Action) => {
      const copy: Record<
        Action,
        { title: string; description: string; label: string; done: string }
      > = {
        review: {
          title: `Record a review of "${creative.title}"?`,
          description:
            'This records that you reviewed the ad, with the time. The ad is still not served until it is approved.',
          label: 'Record review',
          done: 'Review recorded.',
        },
        approve: {
          title: `Approve "${creative.title}"?`,
          description:
            'The ad can be served at once, inside its dates, to the accounts the switches and the holdout admit. Editing it later returns it to draft.',
          label: creative.status === 'paused' ? 'Resume' : 'Approve',
          done: creative.status === 'paused' ? 'The ad is back in service.' : 'The ad is approved.',
        },
        pause: {
          title: `Pause "${creative.title}"?`,
          description:
            'No new decision uses this ad, and a card already showing stays until the next message or a page reload. Its review no longer stands, so resuming it takes a fresh review and approval.',
          label: 'Pause',
          done: 'The ad is paused.',
        },
      };
      const entry = copy[action];
      confirm({
        title: entry.title,
        description: entry.description,
        confirmLabel: entry.label,
        destructive: action === 'pause',
        onConfirm: () => send({ action, id: creative.id }, entry.done),
      });
    },
    [confirm, send],
  );

  const save = useCallback(() => {
    if (!form) return;
    const built = creativeFrom(form);
    if ('problem' in built) {
      setProblem(built.problem);
      return;
    }
    setProblem(null);
    const existing = creatives?.find((creative) => creative.id === form.id) ?? null;
    const voidsReview = existing !== null && existing.status !== 'draft';
    confirm({
      title: existing
        ? `Save changes to "${built.creative['title'] as string}"?`
        : 'Create this draft?',
      description: existing
        ? voidsReview
          ? `This ad is ${existing.status}. Saving returns it to draft and voids its review: it stops being served until it is reviewed and approved again.`
          : 'Saving voids any review of this draft. It is not served until it is reviewed and approved.'
        : 'The new ad is a draft. Nothing is served until it is reviewed and approved.',
      confirmLabel: existing ? 'Save changes' : 'Create draft',
      destructive: voidsReview,
      onConfirm: () =>
        send(
          existing
            ? { action: 'update', id: existing.id, creative: built.creative }
            : { action: 'create', creative: built.creative },
          existing ? 'Changes saved. The ad is a draft.' : 'Draft created.',
        ),
    });
  }, [confirm, creatives, form, send]);

  const shown = (creatives ?? []).filter(
    (creative) => filter === 'all' || creative.status === filter,
  );

  return (
    <section aria-label="House ads" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-medium">House ads</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Draft, review, approve and pause. Nothing is served until an ad is reviewed and
            approved.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setForm(EMPTY_FORM);
            setProblem(null);
          }}
          className={ACTION_CLASS}
        >
          New draft
        </button>
      </div>
      {dialog}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}

      {form ? (
        <form
          aria-label={form.id ? 'Edit house ad' : 'New house ad'}
          className={`${CARD_CLASS} flex flex-col gap-3`}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <p className="text-base font-medium">{form.id ? 'Edit house ad' : 'New house ad'}</p>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Language
            <select
              value={form.locale}
              onChange={(event) => setForm({ ...form, locale: event.target.value })}
              className={`${FIELD_CLASS} max-w-xs`}
            >
              {AD_LANGUAGES.map((locale) => (
                <option key={locale} value={locale}>
                  {locale}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm text-muted-foreground">Topics</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {AD_TOPICS.map((topic) => (
                <label key={topic} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.topics.includes(topic)}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        topics: event.target.checked
                          ? [...form.topics, topic]
                          : form.topics.filter((entry) => entry !== topic),
                      })
                    }
                  />
                  {topic}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Title
            <input
              value={form.title}
              maxLength={AD_TITLE_MAX_CHARS}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              className={FIELD_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Body
            <textarea
              value={form.body}
              maxLength={AD_BODY_MAX_CHARS}
              rows={3}
              onChange={(event) => setForm({ ...form, body: event.target.value })}
              className={FIELD_CLASS}
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-sm text-muted-foreground">
              Button label
              <input
                value={form.ctaLabel}
                maxLength={AD_CTA_LABEL_MAX_CHARS}
                onChange={(event) => setForm({ ...form, ctaLabel: event.target.value })}
                className={FIELD_CLASS}
              />
            </label>
            <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-sm text-muted-foreground">
              Link on this site
              <input
                value={form.href}
                placeholder="/pricing"
                autoComplete="off"
                onChange={(event) => setForm({ ...form, href: event.target.value })}
                className={FIELD_CLASS}
              />
            </label>
            <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-sm text-muted-foreground">
              Image on this site (optional)
              <input
                value={form.imagePath}
                autoComplete="off"
                onChange={(event) => setForm({ ...form, imagePath: event.target.value })}
                className={FIELD_CLASS}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Starts (optional)
              <input
                type="datetime-local"
                value={form.startsAt}
                onChange={(event) => setForm({ ...form, startsAt: event.target.value })}
                className={FIELD_CLASS}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Ends (optional)
              <input
                type="datetime-local"
                value={form.endsAt}
                onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
                className={FIELD_CLASS}
              />
            </label>
          </div>
          {problem ? (
            <p role="alert" className="text-sm text-danger">
              {problem}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={ACTION_CLASS}>
              {form.id ? 'Save changes' : 'Create draft'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setForm(null);
                setProblem(null);
              }}
              className={ACTION_CLASS}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show ads by status">
        {STATUS_FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`rounded-full border px-3 py-1 text-sm ${filter === value ? 'border-foreground/40' : 'border-border text-muted-foreground'}`}
          >
            {value === 'all' ? 'All' : STATUS_LABEL[value]}
          </button>
        ))}
      </div>

      {creatives === null && !error ? <Spinner /> : null}
      {creatives !== null && shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {creatives.length === 0
            ? 'No house ads yet. Create a draft to start the catalogue.'
            : 'No ads have that status.'}
        </p>
      ) : null}
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {shown.map((creative) => {
            const reviewed = creative.reviewedAt !== null && creative.reviewedBy !== null;
            return (
              <li
                key={creative.id}
                role="group"
                aria-label={creative.title}
                className={`${CARD_CLASS} flex flex-col gap-2`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-medium">{creative.title}</p>
                    <p className="mt-1 text-sm">{creative.body}</p>
                  </div>
                  <span className="rounded-full border border-border px-3 py-1 text-sm">
                    {STATUS_LABEL[creative.status]}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {creative.locale} · {creative.topics.join(', ')} · {creative.ctaLabel} to{' '}
                  {creative.href}
                </p>
                <p className="text-sm text-muted-foreground">{windowLine(creative)}</p>
                <p className="text-sm text-muted-foreground">{reviewLine(creative, viewer)}</p>
                {changeLine(creative) ? (
                  <p className="text-sm text-muted-foreground">{changeLine(creative)}</p>
                ) : null}
                <div className="mt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setForm(formFor(creative));
                      setProblem(null);
                    }}
                    className={ACTION_CLASS}
                  >
                    Edit
                  </button>
                  {creative.status !== 'approved' && !reviewed ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(creative, 'review')}
                      className={ACTION_CLASS}
                    >
                      {creative.status === 'paused' ? 'Review to resume' : 'Record review'}
                    </button>
                  ) : null}
                  {creative.status !== 'approved' && reviewed ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(creative, 'approve')}
                      className={ACTION_CLASS}
                    >
                      {creative.status === 'paused' ? 'Resume' : 'Approve'}
                    </button>
                  ) : null}
                  {creative.status === 'approved' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(creative, 'pause')}
                      className={DESTRUCTIVE_CLASS}
                    >
                      Pause
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
