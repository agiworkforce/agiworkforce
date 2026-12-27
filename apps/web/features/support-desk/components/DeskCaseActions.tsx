'use client';

import { useState } from 'react';
import { toUserMessage } from '@/lib/user-error-message';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import {
  MAX_ESCALATION_SUMMARY_CHARS,
  RECOVERY_TICKET_SUBJECT,
  supportStaffTicketRecoveryPath,
  type SupportDeskCaseDetail,
} from '@agiworkforce/cloud-contracts/support';

import { addCsrfHeaders } from '@/lib/client/csrf';
import { apiErrorMessage } from '@/shared/utils/api-error';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { sendWithStepUp } from '@/features/admin/components/staff-admin-request';
import { recoveryStepUpTarget } from '@/lib/support/tickets/step-up-targets';
import { useStepUp } from '@/features/settings/hooks/useStepUp';

import type { DeskViewer } from './desk-viewer';

const SECTION = 'flex flex-col gap-2 border-b border-border p-4';
const HEADING = 'text-xs font-semibold text-muted-foreground';
const BUTTON =
  'inline-flex min-h-9 items-center gap-2 self-start rounded-lg border border-border px-3 text-sm hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const DANGER =
  'inline-flex min-h-9 items-center gap-2 self-start rounded-lg border border-destructive/50 px-3 text-sm text-destructive-text hover:bg-destructive/10 disabled:opacity-50';

async function post<T>(url: string, body: unknown, fallback: string): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    cache: 'no-store',
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(apiErrorMessage(payload, fallback));
  return payload as T;
}

/**
 * Actions beyond the conversation: the customer's account page for every desk role;
 * escalating to engineering and restoring access for the CEO, whose routes are the
 * CEO's alone.
 */
export function DeskCaseActions({
  detail,
  viewer,
}: {
  detail: SupportDeskCaseDetail;
  viewer: DeskViewer;
}) {
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const [summary, setSummary] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const deskCase = detail.case;
  const userId = deskCase.customer.userId;
  const finished = deskCase.status === 'closed';

  const run = async (label: string, action: () => Promise<string>) => {
    setBusy(label);
    setMessage(null);
    try {
      setMessage({ tone: 'ok', text: await action() });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: toUserMessage(error, 'Nothing was done.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const escalate = () => {
    const text = summary.trim();
    if (!text) return;
    confirm({
      title: 'Escalate this case to engineering?',
      description:
        'Engineering gets a reference at the severity the priority sets; an urgent or high case pages whoever is on call. The customer is not told automatically.',
      confirmLabel: 'Escalate',
      onConfirm: () =>
        run('escalate', async () => {
          const result = await post<{ escalation?: { referenceId?: string } }>(
            `/api/support/tickets/${encodeURIComponent(deskCase.ticketId)}/escalate`,
            { summary: text },
            'The case was not escalated.',
          );
          setSummary('');
          return `Escalated as ${result.escalation?.referenceId ?? 'a new reference'}.`;
        }),
    });
  };

  const recover = (body: { action: 'remove_second_factor' | 'replace_email'; email?: string }) =>
    run('recover', async () => {
      try {
        const result = await sendWithStepUp<{ sessionsEnded?: number }>(
          withStepUp,
          supportStaffTicketRecoveryPath(deskCase.ticketId),
          'POST',
          body,
          await recoveryStepUpTarget({ ticketId: deskCase.ticketId, ...body }),
          'Access was not restored.',
        );
        return `Done. ${result.sessionsEnded ?? 0} signed-in session(s) ended. Reply to tell the customer how to sign in.`;
      } catch (error) {
        if (isStepUpCancelled(error))
          throw new Error('Nothing was changed: the identity check was closed.');
        throw error;
      }
    });

  const accountPage = userId ? viewer.accountHref(userId) : null;

  return (
    <section className={SECTION} aria-labelledby="desk-actions">
      {dialog}
      {stepUpDialog}
      <h3 id="desk-actions" className={HEADING}>
        Actions
      </h3>
      {userId ? (
        accountPage ? (
          <a className={BUTTON} href={accountPage}>
            Open the account
          </a>
        ) : null
      ) : (
        <p className="text-sm text-muted-foreground">
          A signed-out visitor has no account to open.
        </p>
      )}

      {viewer.isPlatformAdmin && !finished ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">Summary for engineering</span>
            <textarea
              rows={2}
              value={summary}
              maxLength={MAX_ESCALATION_SUMMARY_CHARS}
              onChange={(event) => setSummary(event.target.value)}
              className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm"
            />
          </label>
          <button
            type="button"
            className={BUTTON}
            disabled={busy !== null || !summary.trim()}
            onClick={escalate}
          >
            {busy === 'escalate' ? <Spinner size="sm" /> : null}
            Escalate to engineering
          </button>
        </div>
      ) : null}

      {viewer.isPlatformAdmin &&
      (deskCase.escalationReason === 'recovery' || deskCase.title === RECOVERY_TICKET_SUBJECT) &&
      userId ? (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
          <h4 className="text-sm font-medium">Restore access</h4>
          <p className="text-xs text-muted-foreground">
            Only after you have verified the requester owns this account. Each action signs out
            every browser, phone, app and command line. A new sign-in email must already be
            confirmed on the account.
          </p>
          <button
            type="button"
            className={DANGER}
            disabled={busy !== null}
            onClick={() =>
              confirm({
                title: 'Remove two-factor authentication?',
                description:
                  'The account signs in with its password or email code alone until the owner sets two-factor up again. Every signed-in session and device ends.',
                confirmLabel: 'Remove two-factor',
                destructive: true,
                onConfirm: () => recover({ action: 'remove_second_factor' }),
              })
            }
          >
            Remove two-factor
          </button>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">New sign-in email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="min-h-9 rounded-lg border border-border bg-background px-2 text-sm"
            />
          </label>
          <button
            type="button"
            className={DANGER}
            disabled={busy !== null || !email.trim()}
            onClick={() =>
              confirm({
                title: `Make ${email.trim()} the sign-in email?`,
                description:
                  'Every other email address is removed from the account, and so is any Google, Apple, Microsoft or GitHub sign-in that uses a different address. A passkey or a company sign-in already on the account keeps working. Every signed-in session and device ends.',
                confirmLabel: 'Replace email',
                destructive: true,
                onConfirm: () => recover({ action: 'replace_email', email: email.trim() }),
              })
            }
          >
            Replace sign-in email
          </button>
        </div>
      ) : null}

      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`text-sm ${message.tone === 'error' ? 'text-destructive-text' : 'text-muted-foreground'}`}
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
