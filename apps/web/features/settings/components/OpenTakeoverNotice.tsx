'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { useConfirmAction } from '@agiworkforce/ui';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@features/settings/hooks/useStepUp';
import { ENGLISH_ONLY } from '@shared/lib/english-only';
import { toUserMessage } from '@/lib/user-error-message';

const ENDPOINT = '/api/settings/security/compromise';
const CLOSE_FAILED = 'This notice could not be closed. Try again.';
const OUTSTANDING_STATUS = 409;

const openSchema = z.object({
  response: z
    .object({ responseId: z.string().min(1), openedAt: z.string(), supportPath: z.string() })
    .nullable(),
});
type OpenResponse = NonNullable<z.infer<typeof openSchema>['response']>;

const outstandingSchema = z.object({ outstanding: z.array(z.string()) });
const errorSchema = z.object({ error: z.object({ message: z.string().min(1) }) });

const OUTSTANDING_MESSAGE: Record<string, string> = {
  fresh_authentication: 'Log out, sign in again, and then confirm here.',
  other_sessions_ended: 'Some other devices could not be signed out. Try again in a moment.',
};

function refusalMessage(status: number, body: unknown): string {
  if (status === OUTSTANDING_STATUS) {
    const parsed = outstandingSchema.safeParse(body);
    const step = parsed.success ? parsed.data.outstanding[0] : undefined;
    return (step && OUTSTANDING_MESSAGE[step]) ?? CLOSE_FAILED;
  }
  const parsed = errorSchema.safeParse(body);
  return parsed.success ? parsed.data.error.message : CLOSE_FAILED;
}

function openedOn(openedAt: string): string {
  const date = new Date(openedAt);
  return Number.isNaN(date.getTime())
    ? 'Recently'
    : `On ${date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}`;
}

/** Shown while an answer to a possible takeover is open, and the only place where it is closed. */
export function OpenTakeoverNotice() {
  const { confirm, dialog: confirmDialog } = useConfirmAction(ENGLISH_ONLY);
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const captureSession = useSessionSnapshot();
  const [open, setOpen] = useState<OpenResponse | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(ENDPOINT, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('The security notice could not be read.');
        const { response: found } = openSchema.parse(await response.json());
        if (!controller.signal.aborted) setOpen(found);
      } catch {
        if (!controller.signal.aborted) setReadFailed(true);
      }
    })();
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, []);

  const close = useCallback(
    async (responseId: string) => {
      const session = captureSession();
      if (!session) {
        setError('You are signed out. Sign in again to continue.');
        return;
      }
      const authority = createRequestAuthority(session, () => mounted.current);
      setClosing(true);
      setError(null);
      try {
        const response = await withStepUp(
          async (stepUpHeaders) =>
            fetch(ENDPOINT, {
              method: 'PATCH',
              headers: {
                'content-type': 'application/json',
                ...(await addCsrfHeaders()),
                ...stepUpHeaders,
              },
              body: JSON.stringify({ responseId }),
            }),
          responseId,
          { authority },
        );
        if (!response.ok) {
          const body: unknown = await response.json().catch(() => null);
          if (mounted.current) setError(refusalMessage(response.status, body));
          return;
        }
        if (mounted.current) setClosed(true);
      } catch (cause) {
        if (mounted.current && !isStepUpCancelled(cause)) {
          setError(toUserMessage(cause, CLOSE_FAILED));
        }
      } finally {
        authority.retire();
        if (mounted.current) setClosing(false);
      }
    },
    [captureSession, withStepUp],
  );

  if (readFailed) {
    return (
      <p role="status" style={{ margin: 0, fontSize: 12, color: 'var(--text-3)' }}>
        We could not check whether your account has an open security notice. Reload to check again.
      </p>
    );
  }
  if (!open) return null;
  if (closed) {
    return (
      <p role="status" style={{ margin: 0, fontSize: 14, color: 'var(--text-1)' }}>
        The security notice is closed, and every other device is signed out.
      </p>
    );
  }

  return (
    <section
      aria-labelledby="settings-takeover-heading"
      style={{
        border: '1px solid var(--settings-border)',
        borderRadius: 'var(--radius-lg)',
        background: 'var(--bg-elev)',
        padding: 'var(--space-4) var(--space-5)',
      }}
    >
      {confirmDialog}
      {stepUpDialog}
      <h2
        id="settings-takeover-heading"
        style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}
      >
        We signed out your devices to protect your account
      </h2>
      <p
        style={{
          margin: 'var(--space-1) 0 var(--space-3)',
          fontSize: 14,
          lineHeight: 1.5,
          color: 'var(--text-2)',
        }}
      >
        {openedOn(open.openedAt)}, something looked like another person using your account. Change
        your password if you have not done so since, and check the sign-in methods below. Then
        confirm that this is you.
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 'var(--space-4)',
        }}
      >
        <button
          type="button"
          disabled={closing}
          onClick={() =>
            confirm({
              title: 'Is your account safe again?',
              description:
                'This closes the notice and signs out every other device. Do it only when you recognize the sign-in methods on this page.',
              confirmLabel: 'Yes, this is me',
              destructive: false,
              onConfirm: () => close(open.responseId),
            })
          }
          style={{
            padding: 'var(--space-2) var(--space-4)',
            fontSize: 14,
            fontWeight: 500,
            color: 'var(--text-1)',
            background: 'transparent',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            cursor: closing ? 'default' : 'pointer',
            opacity: closing ? 0.5 : 1,
          }}
        >
          {closing ? 'Confirming...' : 'This is me'}
        </button>
        <a href={open.supportPath} className="text-sm underline underline-offset-4">
          Contact support
        </a>
      </div>
      {error ? (
        <p
          role="alert"
          style={{
            margin: 'var(--space-2) 0 0',
            fontSize: 14,
            color: 'var(--settings-destructive-text)',
          }}
        >
          {error}
        </p>
      ) : null}
    </section>
  );
}
