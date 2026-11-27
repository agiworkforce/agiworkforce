'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  IDEMPOTENCY_KEY_HEADER,
  MailCapabilityResponseSchema,
  MailSendResponseSchema,
  conversationMailPath,
  parseMailRecipients,
  type MailCapability,
  type MailSendErrorCode,
  type MailSendRequest,
} from '@agiworkforce/cloud-contracts';
import {
  EmailSendContext,
  buildConnectHref,
  type EmailSendCapability,
} from '@agiworkforce/unified-chat';

import { addCsrfHeaders } from '@/lib/client/csrf';

type SendCapability = Extract<EmailSendCapability, { state: 'send' }>;
type CardDraft = Parameters<SendCapability['send']>[0];

const IDEMPOTENCY_KEY_PREFIX = 'agi.mail.web';
const NOT_SENT_CODES: ReadonlySet<string> = new Set<MailSendErrorCode>([
  'mail_not_available',
  'mail_trust_boundary',
  'mail_tool_blocked',
  'mail_reconnect_required',
  'mail_send_failed',
]);

function certainlyNotSent(error: MailSendError): boolean {
  if (error.code !== null && NOT_SENT_CODES.has(error.code)) return true;
  return error.status >= 400 && error.status < 500 && error.code !== 'mail_send_outcome_unknown';
}

export class MailSendError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'MailSendError';
  }
}

function sendRequest(connectorId: string, draft: CardDraft): MailSendRequest {
  return {
    connectorId,
    confirmed: true,
    draft: {
      to: parseMailRecipients(draft.to),
      cc: parseMailRecipients(draft.cc),
      bcc: parseMailRecipients(draft.bcc),
      subject: draft.subject,
      body: draft.body,
    },
  };
}

function errorFrom(status: number, payload: unknown): MailSendError {
  const error =
    payload && typeof payload === 'object' && 'error' in payload
      ? (payload as { error?: { code?: unknown; message?: unknown } }).error
      : undefined;
  return new MailSendError(
    status,
    typeof error?.code === 'string' ? error.code : null,
    typeof error?.message === 'string' ? error.message : '',
  );
}

async function readCapability(
  conversationId: string,
  signal: AbortSignal,
): Promise<MailCapability | null> {
  const response = await fetch(conversationMailPath(conversationId), {
    credentials: 'include',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) return null;
  const parsed = MailCapabilityResponseSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.capability : null;
}

function currentReturnPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

export function useMailSendCapability(conversationId: string | null): EmailSendCapability | null {
  const [capability, setCapability] = useState<{
    conversationId: string;
    value: MailCapability | null;
  } | null>(null);
  const keys = useRef(new Map<string, string>());

  useEffect(() => {
    if (!conversationId) return;
    const controller = new AbortController();
    readCapability(conversationId, controller.signal)
      .then((value) => setCapability({ conversationId, value }))
      .catch(() => {
        if (!controller.signal.aborted) setCapability({ conversationId, value: null });
      });
    return () => controller.abort();
  }, [conversationId]);

  return useMemo<EmailSendCapability | null>(() => {
    const value = capability?.conversationId === conversationId ? capability.value : null;
    if (!conversationId || !value) return null;
    if (value.state === 'connect') {
      return {
        state: 'connect',
        connectorName: value.connectorName,
        connect: () =>
          window.location.assign(buildConnectHref(value.connectUrl, currentReturnPath())),
      };
    }
    return {
      state: 'send',
      connectorName: value.connectorName,
      accountLabel: value.accountLabel ?? value.connectorName,
      send: async (draft) => {
        const body = sendRequest(value.connectorId, draft);
        const fingerprint = JSON.stringify(body);
        const key =
          keys.current.get(fingerprint) ?? `${IDEMPOTENCY_KEY_PREFIX}.${crypto.randomUUID()}`;
        keys.current.set(fingerprint, key);
        const response = await fetch(conversationMailPath(conversationId), {
          method: 'POST',
          credentials: 'include',
          headers: await addCsrfHeaders({
            'Content-Type': 'application/json',
            [IDEMPOTENCY_KEY_HEADER]: key,
          }),
          body: fingerprint,
        });
        const payload: unknown = await response.json().catch(() => null);
        if (response.ok && MailSendResponseSchema.safeParse(payload).success) return;
        const error = errorFrom(response.status, payload);
        if (certainlyNotSent(error)) keys.current.delete(fingerprint);
        throw error;
      },
    };
  }, [capability, conversationId]);
}

export function ConversationMailSendScope({
  conversationId,
  children,
}: {
  conversationId: string | null;
  children: ReactNode;
}) {
  const capability = useMailSendCapability(conversationId);
  return <EmailSendContext.Provider value={capability}>{children}</EmailSendContext.Provider>;
}
