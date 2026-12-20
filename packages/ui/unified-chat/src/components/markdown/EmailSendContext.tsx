import { createContext, useContext } from 'react';
import type { EmailDraft } from './richBlocks';

/** The email card a send comes from: its answer and its place among that answer's fences. */
export interface EmailCardRef {
  messageId: string;
  blockIndex: number;
}

/**
 * What became of a confirmed send. `maybe-sent` is any answer that cannot rule
 * out that the email went, so the card never tells the person to simply retry.
 * `reconnect-required` is a send refused, before anything went, because the
 * mail account must be connected again; a host that can start that sign-in
 * passes `reconnect`, and one that cannot leaves it out and the card only says so.
 */
export type EmailSendResult =
  | { outcome: 'sent'; sentAt: string }
  | { outcome: 'already-sent'; sentAt: string }
  | { outcome: 'maybe-sent' }
  | { outcome: 'not-sent' }
  | { outcome: 'reconnect-required'; reconnect?: () => void };

/** A fill-in label left in a draft field, with where it starts in that field. */
export interface EmailPlaceholder {
  field: 'to' | 'cc' | 'bcc' | 'subject' | 'body';
  text: string;
  index: number;
}

/** A send of this exact draft from this card that the host already knows of. */
export interface EmailPriorSend {
  status: 'sent' | 'pending';
  sentAt: string | null;
}

/** The answer an email card sits in, and the sends already made from it. */
export interface EmailMessageScope {
  messageId: string;
  findSend: (blockIndex: number, draft: EmailDraft) => Promise<EmailPriorSend | null>;
}

export type EmailSendCapability =
  | {
      state: 'send';
      connectorName: string;
      /** The sending account as the user knows it (its address), or null when the server cannot name it. */
      accountLabel: string | null;
      send: (draft: EmailDraft, card: EmailCardRef) => Promise<EmailSendResult>;
      /**
       * The first fill-in label such as "[Your name]" left in the draft, by the
       * send contract's rule, so the card can ask for it before confirming.
       */
      findPlaceholder?: (draft: EmailDraft) => EmailPlaceholder | null;
      message?: EmailMessageScope;
    }
  | {
      state: 'connect';
      connectorName: string;
      /** Absent while connecting this account is not offered yet. */
      connect?: () => void;
      message?: EmailMessageScope;
    }
  | {
      /** Nothing can be sent here, but earlier sends from this answer still show. */
      state: 'none';
      message?: EmailMessageScope;
    };

export const EmailSendContext = createContext<EmailSendCapability | null>(null);

export function useEmailSendCapability(): EmailSendCapability | null {
  return useContext(EmailSendContext);
}

/**
 * Where this markdown part's fences start in the whole answer, so a card in a
 * later part still names its place in the message.
 */
export const EmailFenceOffsetContext = createContext(0);

export function useEmailCardRef(fenceIndex: number | null): EmailCardRef | null {
  const capability = useEmailSendCapability();
  const offset = useContext(EmailFenceOffsetContext);
  const messageId = capability?.message?.messageId;
  return messageId && fenceIndex !== null ? { messageId, blockIndex: fenceIndex + offset } : null;
}
