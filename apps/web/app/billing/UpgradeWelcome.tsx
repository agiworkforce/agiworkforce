'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Clock,
  CodeXml,
  Database,
  Folders,
  Globe,
  Image as ImageIcon,
  MessagesSquare,
  TextSearch,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { AgiMark, Spinner } from '@agiworkforce/ui';
import { useReducedMotionFlag } from '@shared/hooks/useReducedMotionFlag';
import {
  BILLING_PLAN_PRICING,
  CLOUD_CODE_PAGE_ROUTE,
  isPerSeatBillingPlan,
  type SelfServePaidPlanTier,
} from '@agiworkforce/types';
import { useBillingStore } from '@shared/stores/web-auth-store';
import {
  describePaymentMethod,
  formatBillingDateFromSeconds,
  formatRecurringMoney,
  formatUsdAmount,
} from '@features/billing/lib/billing-format';
import { fetchPlanChangeState, resyncPaidPlan } from '@features/billing/services/billing-account';
import { fetchSavedPaymentMethods } from '@features/billing/services/stripe-payments';
import type { RecurringPrice } from '@features/billing/lib/billing-account-types';
import {
  planPeriodEndKind,
  type PlanPeriodEndKind,
} from '@features/billing/lib/subscription-owner-presentation';
import {
  planUpgradeHighlights,
  type PlanHighlight,
  type PlanHighlightId,
} from '@features/billing/lib/plan-upgrade-highlights';
import { SCHEDULES_PATH } from '@/features/schedules/lib/schedule-links';
import { MessageSupportLink } from '@/features/support/components/MessageSupportLink';
import { MARK_NOT_LAID, UpgradeMark } from './UpgradeMark';
import { useConfettiBurst } from './use-confetti-burst';
import './upgrade-welcome.css';

const POLL_INTERVAL_MS = 2_000;
const POLL_TIMEOUT_MS = 30_000;
const BILLING_SETTINGS_PATH = '/settings/billing';
const CHAT_PATH = '/chat';
/** The welcome waits this long at most for the price and card, so its rows never move once shown. */
const RECEIPT_WAIT_MS = 1_200;
/** Holds the checkout session last celebrated, so a reload of the same return shows the final state. */
const CELEBRATED_SESSION_KEY = 'agi.billing.welcomeCelebrated';

/** The welcome's beat sheet, in ms from the moment the plan is active. */
const BEATS = {
  title: 200,
  titleStagger: 60,
  lede: 380,
  confetti: 460,
  panel: 540,
  tiles: 580,
  tileStagger: 50,
  also: 840,
  receipt: 900,
  action: 1000,
  /** On a phone the action sits under the lede, so it arrives with it. */
  actionNarrow: 460,
  settle: 2100,
} as const;

const PERIOD_END_TERM: Record<PlanPeriodEndKind, string | null> = {
  renews: 'Renews',
  trial: 'Trial ends',
  ends: 'Ends',
  period: null,
  lapsed: null,
};

const CHECKOUT_HEADING = {
  paid: 'Payment received',
  confirmed: 'Checkout confirmed',
  processing: 'Confirming checkout',
} as const;

const HIGHLIGHT_ICONS: Partial<Record<PlanHighlightId, LucideIcon>> = {
  deep_research: TextSearch,
  image_generation: ImageIcon,
  agi_code: CodeXml,
  scheduled_tasks: Clock,
  unlimited_projects: Folders,
  file_storage: Database,
  concurrent_chats: MessagesSquare,
  web_searches: Globe,
  file_uploads: Upload,
};

/** Only capabilities a link can open today; storage, projects and limits open nothing. */
const TRY_IT_HREF: Partial<Record<PlanHighlightId, string>> = {
  agi_code: CLOUD_CODE_PAGE_ROUTE,
  scheduled_tasks: SCHEDULES_PATH,
};

type Phase = 'loading' | 'activating' | 'timedOut' | 'active';
/**
 * pending: not yet decided. pre: waiting for the receipt behind the spinner,
 * the previous copy still shown. cue: the welcome mounted at its start
 * positions for two frames. play: the sequence runs. done: settled.
 */
type Celebration = 'pending' | 'pre' | 'cue' | 'play' | 'done';
type Entry = 'fresh' | 'promote';

function readCelebratedSession(): string | null {
  try {
    return window.localStorage.getItem(CELEBRATED_SESSION_KEY);
  } catch {
    return null;
  }
}

function rememberCelebratedSession(sessionId: string): void {
  try {
    window.localStorage.setItem(CELEBRATED_SESSION_KEY, sessionId);
  } catch {
    return;
  }
}

function delay(ms: number, skip: number, narrowMs?: number): CSSProperties {
  const style: Record<string, string> = { '--uw-d': `${Math.max(0, ms - skip)}ms` };
  if (narrowMs !== undefined) style['--uw-d-narrow'] = `${Math.max(0, narrowMs - skip)}ms`;
  return style as CSSProperties;
}

function joinSummaries(items: readonly PlanHighlight[]): string {
  return new Intl.ListFormat(undefined, { style: 'long', type: 'conjunction' }).format(
    items.map((item) => item.summary),
  );
}

export function UpgradeWelcome({
  checkoutState,
  expectedPlan,
  sessionId,
}: {
  checkoutState: 'paid' | 'confirmed' | 'processing';
  expectedPlan: SelfServePaidPlanTier;
  sessionId: string;
}) {
  const subscription = useBillingStore((s) => s.subscription);
  const initialized = useBillingStore((s) => s.initialized);
  const refreshUser = useBillingStore((s) => s.refreshUser);
  const reduceMotion = useReducedMotionFlag();
  const [timedOut, setTimedOut] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const [billedPrice, setBilledPrice] = useState<RecurringPrice | null>(null);
  const [paymentLabel, setPaymentLabel] = useState<string | null>(null);
  const [receiptReady, setReceiptReady] = useState(false);
  const [celebration, setCelebration] = useState<Celebration>('pending');
  const [entry, setEntry] = useState<Entry>('fresh');
  const [layInAt, setLayInAt] = useState<number | null>(MARK_NOT_LAID);
  const rootRef = useRef<HTMLElement>(null);
  const markRef = useRef<HTMLButtonElement>(null);
  const confettiRef = useRef<HTMLCanvasElement>(null);
  const burst = useConfettiBurst({ canvasRef: confettiRef, rootRef, originRef: markRef });

  const tier = String(subscription?.tier ?? 'free').toLowerCase();
  const planActivated =
    tier === expectedPlan &&
    (subscription?.status === 'active' || subscription?.status === 'trialing');
  const phase: Phase = planActivated
    ? 'active'
    : !initialized
      ? 'loading'
      : timedOut
        ? 'timedOut'
        : 'activating';
  const plan = BILLING_PLAN_PRICING[expectedPlan];
  const planLabel = plan.label;
  const highlights = useMemo(() => planUpgradeHighlights(expectedPlan), [expectedPlan]);
  const tileCount = highlights.tiles.length;
  const columns = tileCount % 3 === 0 ? 3 : Math.min(2, tileCount);
  const narrowColumns = tileCount % 2 === 0 ? 2 : 1;
  const alsoIncluded = highlights.alsoIncluded.length > 1 ? highlights.alsoIncluded : [];

  // Derived during render so the activating layout is right on its first frame.
  if ((phase === 'activating' || phase === 'timedOut') && entry !== 'promote') {
    setEntry('promote');
  }

  // The amount and cadence come from the subscription itself: a yearly or
  // multi-seat purchase never matches the catalog's monthly per-unit price.
  const catalogMonthlyUsd =
    !isPerSeatBillingPlan(expectedPlan) &&
    'monthlyPriceUsd' in plan &&
    typeof plan.monthlyPriceUsd === 'number'
      ? plan.monthlyPriceUsd
      : null;
  const priceLabel = billedPrice
    ? billedPrice.amountCents > 0
      ? formatRecurringMoney(billedPrice.amountCents, billedPrice.currency, billedPrice.interval)
      : null
    : catalogMonthlyUsd !== null && catalogMonthlyUsd > 0
      ? `${formatUsdAmount(catalogMonthlyUsd)}/month`
      : null;

  const periodEndKind = planActivated ? planPeriodEndKind(subscription) : null;
  const periodEndTerm = periodEndKind ? PERIOD_END_TERM[periodEndKind] : null;
  const periodEnd = periodEndTerm
    ? formatBillingDateFromSeconds(subscription?.current_period_end)
    : null;

  useEffect(() => {
    if (!planActivated) return;
    let cancelled = false;
    const price = fetchPlanChangeState().then((state) => {
      if (!cancelled && state.plan === expectedPlan) setBilledPrice(state.price);
    });
    const payment = fetchSavedPaymentMethods().then((methods) => {
      const method = methods.find((candidate) => candidate.isDefault) ?? methods[0];
      if (!cancelled && method) setPaymentLabel(describePaymentMethod(method));
    });
    const waited = window.setTimeout(() => setReceiptReady(true), RECEIPT_WAIT_MS);
    void Promise.allSettled([price, payment]).then(() => {
      if (!cancelled) setReceiptReady(true);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(waited);
    };
  }, [planActivated, expectedPlan]);

  useEffect(() => {
    if (planActivated) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
        setTimedOut(true);
        clearInterval(timer);
        return;
      }
      void refreshUser();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [planActivated, refreshUser]);

  useEffect(() => {
    if (phase !== 'active' || celebration !== 'pending' || reduceMotion === null) return;
    const seen = readCelebratedSession() === sessionId;
    rememberCelebratedSession(sessionId);
    if (reduceMotion || seen) {
      setLayInAt(null);
      setCelebration('done');
    } else {
      setCelebration('pre');
    }
  }, [phase, celebration, reduceMotion, sessionId]);

  useEffect(() => {
    if (celebration === 'pre' && receiptReady) setCelebration('cue');
  }, [celebration, receiptReady]);

  useEffect(() => {
    if (celebration !== 'cue') return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setLayInAt(performance.now());
        setCelebration('play');
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [celebration]);

  useEffect(() => {
    if (celebration !== 'play') return;
    const skip = entry === 'promote' ? BEATS.title : 0;
    const confetti = window.setTimeout(burst, BEATS.confetti - skip);
    const settle = window.setTimeout(() => setCelebration('done'), BEATS.settle - skip);
    return () => {
      window.clearTimeout(confetti);
      window.clearTimeout(settle);
    };
  }, [celebration, entry, burst]);

  async function checkAgain() {
    setChecking(true);
    try {
      const outcome = await resyncPaidPlan();
      if (outcome.kind !== 'refused') await refreshUser();
      setCheckResult(outcome.message);
    } catch {
      setCheckResult(
        'Your payment could not be checked just now. Nothing was changed; please try again in a minute.',
      );
    } finally {
      setChecking(false);
    }
  }

  const active = phase === 'active';
  const holding = active && (celebration === 'pending' || celebration === 'pre');
  const welcomed = active && !holding;
  const reveal = holding
    ? 'pre'
    : celebration === 'cue' || celebration === 'play'
      ? celebration
      : undefined;
  const skip = entry === 'promote' ? BEATS.title : 0;
  const words = welcomed
    ? ['Welcome', 'to', ...planLabel.split(' ')]
    : [CHECKOUT_HEADING[checkoutState]];

  return (
    <main
      id="main-content"
      ref={rootRef}
      data-design="agi"
      className="uw"
      data-phase={phase}
      data-reveal={reveal}
      data-entry={entry}
      data-copy={welcomed ? 'welcome' : 'waiting'}
    >
      <canvas ref={confettiRef} className="uw-confetti" aria-hidden="true" />
      <div className="uw-column">
        <header className="uw-hero">
          <div className="uw-mark-slot">
            {phase === 'timedOut' ? (
              <AgiMark className="uw-mark-image" aria-hidden="true" />
            ) : welcomed && celebration === 'done' ? null : (
              <Spinner className="uw-mark-spinner" aria-hidden={welcomed || undefined} />
            )}
            {active ? <UpgradeMark markRef={markRef} layInAt={layInAt} /> : null}
          </div>
          <h1 className="uw-title">
            {words.map((word, index) => (
              <Fragment key={`${word}-${index}`}>
                {index > 0 ? ' ' : null}
                <span className="uw-word">
                  <span style={delay(BEATS.title + index * BEATS.titleStagger, skip)}>{word}</span>
                </span>
              </Fragment>
            ))}
          </h1>
          <p className="uw-lede" style={delay(BEATS.lede, skip)} aria-live="polite">
            {welcomed ? (
              <>
                <span>Your plan is active.</span> <span>Here is what you can use now.</span>
              </>
            ) : phase === 'timedOut' ? (
              (checkResult ??
              `Your ${planLabel} plan has not activated yet. Check its status in billing before you buy again.`)
            ) : (
              `Activating your ${planLabel} plan…`
            )}
          </p>
        </header>

        <section
          className="uw-panel uw-rv"
          style={delay(BEATS.panel, skip)}
          aria-label="What your plan adds"
        >
          {tileCount > 0 ? (
            <ul
              className="uw-tiles"
              data-cols={columns}
              data-cols-narrow={narrowColumns}
              style={{ '--uw-cols': columns, '--uw-cols-narrow': narrowColumns } as CSSProperties}
            >
              {highlights.tiles.map((tile, index) => {
                const Icon = HIGHLIGHT_ICONS[tile.id] ?? Check;
                const href = TRY_IT_HREF[tile.id];
                return (
                  <li
                    key={tile.id}
                    className="uw-tile uw-rv"
                    style={delay(BEATS.tiles + index * BEATS.tileStagger, skip)}
                  >
                    <div className="uw-tile-head">
                      <Icon className="uw-tile-icon" aria-hidden="true" strokeWidth={1.5} />
                      <h2 className="uw-tile-title">{tile.title}</h2>
                      {href ? (
                        <Link
                          className="uw-tile-try"
                          href={href}
                          aria-label={`Try ${tile.title}`}
                          tabIndex={welcomed ? undefined : -1}
                        >
                          <span className="uw-tile-try-label">Try it</span>
                          <ArrowRight aria-hidden="true" strokeWidth={1.5} />
                        </Link>
                      ) : null}
                    </div>
                    <p className="uw-tile-desc">{tile.description}</p>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {alsoIncluded.length > 0 ? (
            <p className="uw-also uw-rv" style={delay(BEATS.also, skip)}>
              <strong>Also included:</strong> {joinSummaries(alsoIncluded)}.
            </p>
          ) : null}
          <div className="uw-receipt uw-rv" style={delay(BEATS.receipt, skip)}>
            <dl aria-label="Your subscription">
              <div>
                <dt>Plan</dt>
                <dd>
                  {planLabel}
                  {welcomed && priceLabel ? (
                    <span className="uw-late" style={delay(BEATS.receipt, skip)}>
                      , {priceLabel}
                    </span>
                  ) : null}
                </dd>
              </div>
              {welcomed && periodEndTerm && periodEnd ? (
                <div className="uw-late" style={delay(BEATS.receipt, skip)}>
                  <dt>{periodEndTerm}</dt>
                  <dd>{periodEnd}</dd>
                </div>
              ) : null}
              {welcomed && paymentLabel ? (
                <div className="uw-late" style={delay(BEATS.receipt, skip)}>
                  <dt>Paid with</dt>
                  <dd>{paymentLabel}</dd>
                </div>
              ) : null}
            </dl>
            <Link className="uw-receipt-link" href={BILLING_SETTINGS_PATH}>
              View billing
            </Link>
          </div>
        </section>

        <div className="uw-actions uw-rv" style={delay(BEATS.action, skip, BEATS.actionNarrow)}>
          {phase === 'timedOut' ? (
            <>
              <button
                type="button"
                className="agi-ds-btn uw-primary"
                data-variant="primary"
                disabled={checking}
                onClick={() => void checkAgain()}
              >
                {checking ? 'Checking…' : 'Check again'}
              </button>
              <MessageSupportLink className="uw-receipt-link" />
            </>
          ) : (
            <Link className="agi-ds-btn uw-primary" data-variant="primary" href={CHAT_PATH}>
              Start chatting
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
