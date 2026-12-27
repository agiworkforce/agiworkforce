'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { PRODUCT_ANALYTICS_CONSENT_PURPOSE, coversProductAnalytics } from '@agiworkforce/types';

import { addCsrfHeaders } from '@/lib/client/csrf';
import type { ConsentPurpose } from '@/lib/consent-purposes';
import {
  isNonEssentialConsentPurpose,
  readBrowserGlobalPrivacyControl,
} from '@/lib/consent-signals';
import {
  ANALYTICS_CONSENT_PURPOSE,
  accountDecisionCoversCookieNotice,
  analyticsWithheldByWorkspace,
  applyAnalyticsConsentLocally,
  applyWorkspaceAnalyticsBlock,
} from '@shared/lib/cookie-consent';
import { Terms, type LedgerRow } from '@/features/site/reading/Paper';
import form from '@/features/site/reading/form.module.css';

interface ConsentRecord {
  purpose: string;
  granted: boolean;
  noticeVersion: string;
  surface: string;
  recordedAt: string;
}

interface ConsentState {
  noticeVersion: string;
  purposes: ConsentPurpose[];
  consents: ConsentRecord[];
  withheldByWorkspace?: string[];
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: ConsentState };

function formatInstant(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toISOString().slice(0, 10);
}

export interface ConsentCentreProps {
  optedOutBySignal: boolean;
}

export function ConsentCentre({ optedOutBySignal: signalledByRequest }: ConsentCentreProps) {
  const headingId = useId();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [pendingPurpose, setPendingPurpose] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [optedOutBySignal, setOptedOutBySignal] = useState(signalledByRequest);

  // The header answered for this request and the property answers for this
  // browser. Either one is the visitor opting out, so neither can clear the
  // other.
  useEffect(() => {
    setOptedOutBySignal((signalled) => signalled || readBrowserGlobalPrivacyControl());
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/consent', { credentials: 'same-origin' });
      if (res.status === 401) {
        setState({ kind: 'signed-out' });
        return;
      }
      if (!res.ok) {
        setState({ kind: 'error', message: 'Could not read your consent record.' });
        return;
      }
      const data = (await res.json()) as ConsentState;
      const analytics = data.consents.find(
        (record) => record.purpose === ANALYTICS_CONSENT_PURPOSE,
      );
      // Opening this page is not a decision: a withdrawal always reaches this
      // browser, but a grant does only when it was given under the current
      // cookie notice, so a recipient that notice added is asked about first.
      if (analyticsWithheldByWorkspace(data)) {
        applyWorkspaceAnalyticsBlock();
      } else if (
        analytics &&
        (!analytics.granted || accountDecisionCoversCookieNotice(analytics.recordedAt))
      ) {
        void applyAnalyticsConsentLocally(analytics.granted);
      }
      setState({ kind: 'ready', data });
    } catch {
      setState({ kind: 'error', message: 'Could not reach the server.' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = useCallback(
    async (purpose: string, granted: boolean, noticeVersion: string) => {
      setPendingPurpose(purpose);
      setNotice(null);
      try {
        const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/consent', {
          method: 'POST',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify({
            decisions: [{ purpose, granted }],
            surface: 'web-consent-centre',
            noticeVersion,
          }),
        });

        if (res.status === 409) {
          setNotice('The privacy notice changed. Reloaded it, please choose again.');
          await load();
          return;
        }
        if (!res.ok) {
          setNotice('That change was not recorded. Nothing was altered.');
          return;
        }

        if (purpose === ANALYTICS_CONSENT_PURPOSE) await applyAnalyticsConsentLocally(granted);
        setNotice(granted ? 'Consent recorded.' : 'Withdrawal recorded.');
        await load();
      } catch {
        setNotice('That change was not recorded. Nothing was altered.');
      } finally {
        setPendingPurpose(null);
      }
    },
    [load],
  );

  if (state.kind === 'loading') {
    return (
      <p className="s-small" role="status">
        Reading your consent record…
      </p>
    );
  }

  if (state.kind === 'signed-out') {
    return (
      <div className={form['answer']}>
        <h3>Sign in to manage consent held against an account.</h3>
        <p className="s-small">
          Consent recorded against an email address rather than an account, for example an
          early-access signup made without signing in, cannot be shown here, because we cannot prove
          the address is yours from this page. Use the request form below and we will act on it.
        </p>
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <p className="s-small" role="alert">
        {state.message} Nothing was changed. If this persists, use the request form below.
      </p>
    );
  }

  const { data } = state;
  const byPurpose = new Map(data.consents.map((record) => [record.purpose, record]));

  const rows: LedgerRow[] = data.purposes.map((purpose) => {
    const record = byPurpose.get(purpose.id);
    const isPending = pendingPurpose === purpose.id;
    const overriddenBySignal = optedOutBySignal && isNonEssentialConsentPurpose(purpose.id);
    const predatesNotice =
      record?.granted === true &&
      purpose.id === PRODUCT_ANALYTICS_CONSENT_PURPOSE &&
      !coversProductAnalytics(record.noticeVersion);
    const granted = record?.granted === true && !predatesNotice;
    return {
      label: purpose.label,
      value: (
        <>
          {purpose.description}
          <br />
          {record === undefined ? (
            <span className="s-soft">
              Never asked. No decision is on record, which is not the same as a refusal.
            </span>
          ) : predatesNotice ? (
            <span className="s-soft">
              Not given; confirm to turn on. The grant on {formatInstant(record.recordedAt)},
              against notice revision {record.noticeVersion}, predates the current analytics notice.
            </span>
          ) : (
            <span className="s-soft">
              {record.granted ? 'Consent given' : 'Withdrawn'} on {formatInstant(record.recordedAt)}
              , against notice revision {record.noticeVersion}.
            </span>
          )}
          {overriddenBySignal ? (
            <>
              <br />
              <span className="s-soft">
                This browser is sending Global Privacy Control, so this purpose is treated as
                refused here whatever is on record, and cannot be granted from this browser.
              </span>
            </>
          ) : null}
          <br />
          <button
            type="button"
            className="s-btn"
            data-kind="line"
            data-size="small"
            disabled={isPending || (overriddenBySignal && !granted)}
            onClick={() => void decide(purpose.id, !granted, data.noticeVersion)}
          >
            {isPending ? 'Recording…' : granted ? 'Withdraw consent' : 'Give consent'}
          </button>
        </>
      ),
    };
  });

  return (
    <div aria-labelledby={headingId}>
      <h3 id={headingId} className="sr-only">
        Consent recorded against your account
      </h3>
      <Terms caption="Consent recorded against your account" rows={rows} />
      {notice ? (
        <p className="s-small" role="status" aria-live="polite">
          {notice}
        </p>
      ) : null}
      <p className="s-small">
        Withdrawal stops the future processing that depended on that consent. It does not undo
        processing that already happened lawfully, and it does not delete your account: that is a
        separate request below. Every change here, in both directions, is appended to your consent
        record rather than overwriting it.
      </p>
    </div>
  );
}
