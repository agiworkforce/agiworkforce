'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { adminMutate } from './admin-mutate';
import AdsCatalogue from './AdsCatalogue';
import AdsStatistics from './AdsStatistics';
import {
  ADS_ENDPOINT,
  CAP_LABEL,
  FLAG_EDITOR_ANCHOR_ID,
  SWITCH_LABEL,
  adsStatus,
  capSource,
  readOverview,
  ruleFacts,
  type AdsOverview,
} from './ads-panel-model';

const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'w-full max-w-sm rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';

function scrollToFlagEditor(): void {
  document.getElementById(FLAG_EDITOR_ANCHOR_ID)?.scrollIntoView?.({ block: 'start' });
}

function killSwitchLine(overview: AdsOverview): string {
  const change = overview.killSwitchLastChange;
  if (!change || (change.status !== 'killed' && change.status !== 'restored')) {
    return 'Never changed in this console.';
  }
  const what = change.status === 'killed' ? 'Engaged' : 'Released';
  return `${what} by ${change.actorLabel ?? 'an unknown operator'} on ${formatDateTime(change.at)}.`;
}

/**
 * Ads in the founder console: the state of every ads switch, the kill switch,
 * the house-ad catalogue, the caps and the daily totals. Changing who a switch
 * admits stays in the flag editor below; nothing here shows a person, an ad
 * history or a chat.
 */
export default function AdsPanel() {
  const [overview, setOverview] = useState<AdsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const { confirm, dialog } = useConfirmAction();

  const load = useCallback(async (range?: { from: string; to: string }) => {
    try {
      const query = range ? `?from=${range.from}&to=${range.to}` : '';
      const read = readOverview(await requestJson<unknown>(`${ADS_ENDPOINT}${query}`));
      if (!read) {
        setError('Could not load the ads controls.');
        return;
      }
      setOverview(read);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the ads controls.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const flip = useCallback(
    (engage: boolean, phrase: string) => {
      confirm({
        title: engage ? 'Stop ads for everyone?' : 'Release the ads kill switch?',
        description: engage
          ? 'Ads stop for everyone within about half a minute, the time the flag cache holds a definition. A card already showing stays until the next message or a page reload, and a hide or report on it is no longer recorded. People who already have ads data keep access to it. Ads stay stopped until you release the switch.'
          : 'Ads can be served again, within about half a minute, to the accounts the switches and the holdout admit. Nothing changes for an account they do not admit.',
        confirmLabel: engage ? 'Stop ads' : 'Release',
        destructive: engage,
        onConfirm: async () => {
          setBusy(true);
          setError(null);
          setNotice(null);
          try {
            await adminMutate(ADS_ENDPOINT, 'POST', {
              killSwitch: engage ? 'engage' : 'release',
              ...(engage ? { confirm: phrase.trim() } : {}),
            });
            setNotice(engage ? 'Ads are stopped.' : 'The kill switch is released.');
            setTyped('');
            await load(overview?.range);
          } catch (e) {
            setError(toUserMessage(e, 'The kill switch did not change.'));
          } finally {
            setBusy(false);
          }
        },
      });
    },
    [confirm, load, overview?.range],
  );

  const status = overview ? adsStatus(overview) : null;
  const master = overview?.switches.find((entry) => entry.key === overview.masterKey);
  const engaged = master?.killSwitch === true;

  return (
    <section aria-label="Ads" className="flex flex-col gap-4">
      <div>
        <h2 className="text-h5">Ads</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The ads pilot: switches, kill switch, house ads, caps and totals.
        </p>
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
      {overview === null && !error ? <Spinner /> : null}

      {overview && status ? (
        <>
          <div className={CARD_CLASS}>
            <p className="text-base font-medium">{status.headline}</p>
            <p className="mt-1 text-sm text-muted-foreground">{status.detail}</p>
          </div>

          <section aria-label="Ads switches" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h3 className="text-base font-medium">Switches</h3>
              <button type="button" onClick={scrollToFlagEditor} className={ACTION_CLASS}>
                Change targeting in the flag editor
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              Code allows surfaces {overview.allowlist.surfaces.join(', ')} and plans{' '}
              {overview.allowlist.plans.join(', ')}; the switches can only narrow that.
            </p>
            <ul className="flex flex-col gap-3">
              {overview.switches.map((entry) => (
                <li
                  key={entry.key}
                  role="group"
                  aria-label={SWITCH_LABEL[entry.key] ?? entry.key}
                  className={`${CARD_CLASS} flex flex-col gap-2`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-medium">
                        {SWITCH_LABEL[entry.key] ?? entry.key}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">{entry.key}</p>
                    </div>
                    <span className="rounded-full border border-border px-3 py-1 text-sm">
                      {!entry.present
                        ? 'Not defined, closed'
                        : entry.killSwitch
                          ? 'Kill switch engaged'
                          : `Serves ${entry.defaultVariant ?? 'off'} by default`}
                    </span>
                  </div>
                  {entry.present && entry.rules.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No rule. It serves its default to everyone, and only an override changes that.
                    </p>
                  ) : null}
                  {entry.rules.map((rule) => (
                    <p key={rule.id} className="text-sm">
                      <span className="text-muted-foreground">
                        Rule {rule.id}, serves {rule.serves}:
                      </span>{' '}
                      {ruleFacts(rule).join(' · ')}
                    </p>
                  ))}
                </li>
              ))}
              <li
                role="group"
                aria-label="Holdout experiment"
                className={`${CARD_CLASS} flex flex-col gap-1`}
              >
                <p className="text-base font-medium">Holdout experiment</p>
                <p className="text-sm text-muted-foreground">
                  {!overview.holdout.registered
                    ? 'Not registered. With no registered experiment nobody is shown an ad.'
                    : overview.holdout.runningNow
                      ? 'Registered and running now.'
                      : 'Registered, but not running now.'}
                </p>
              </li>
            </ul>
          </section>
        </>
      ) : null}

      {overview ? (
        <section aria-label="Ads kill switch" className={`${CARD_CLASS} flex flex-col gap-3`}>
          <div>
            <h3 className="text-base font-medium">Kill switch</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {engaged ? 'Engaged. Ads are stopped for everyone.' : 'Released.'}{' '}
              {killSwitchLine(overview)}
            </p>
          </div>
          {engaged ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => flip(false, '')}
              className={`${ACTION_CLASS} self-start`}
            >
              Release the kill switch
            </button>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                flip(true, typed);
              }}
            >
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Type {overview.killSwitchPhrase} to confirm
                <input
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  placeholder={overview.killSwitchPhrase}
                  autoComplete="off"
                  className={FIELD_CLASS}
                />
              </label>
              <button
                type="submit"
                disabled={busy || typed.trim() !== overview.killSwitchPhrase}
                className={`${DESTRUCTIVE_CLASS} self-start`}
              >
                Stop ads for everyone
              </button>
            </form>
          )}
        </section>
      ) : null}

      <AdsCatalogue />

      {overview ? (
        <>
          <section
            aria-label="Ads caps and deadlines"
            className={`${CARD_CLASS} flex flex-col gap-3`}
          >
            <div>
              <h3 className="text-base font-medium">Caps and deadlines</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Read only. They become editable here when the governed settings store lands.
              </p>
            </div>
            <table className="w-full border-collapse">
              <caption className="sr-only">
                The ads caps and deadlines and where each value comes from
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="px-3 py-2 text-left text-sm font-medium text-muted-foreground"
                  >
                    Cap
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-left text-sm font-medium text-muted-foreground"
                  >
                    Value
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-left text-sm font-medium text-muted-foreground"
                  >
                    Comes from
                  </th>
                </tr>
              </thead>
              <tbody>
                {overview.caps.map((cap) => {
                  const label = CAP_LABEL[cap.key];
                  return (
                    <tr key={cap.key} className="border-t border-border">
                      <th scope="row" className="px-3 py-2 text-left text-sm font-normal">
                        {label?.label ?? cap.key}
                      </th>
                      <td className="px-3 py-2 text-sm tabular-nums">
                        {cap.value.toLocaleString()}
                        {label?.unit ? ` ${label.unit}` : ''}
                      </td>
                      <td className="px-3 py-2 text-sm text-muted-foreground">{capSource(cap)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <AdsStatistics
            key={`${overview.range.from}-${overview.range.to}`}
            range={overview.range}
            totals={overview.totals}
            busy={busy}
            onRange={(range) => void load(range)}
          />
        </>
      ) : null}
    </section>
  );
}
