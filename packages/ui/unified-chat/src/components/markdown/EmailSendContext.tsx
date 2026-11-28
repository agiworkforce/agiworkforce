import { createContext, useContext } from 'react';
import type { EmailDraft } from './richBlocks';

export type EmailSendCapability =
  | {
      state: 'send';
      connectorName: string;
      accountLabel: string;
      send: (draft: EmailDraft) => Promise<void>;
    }
  | {
      state: 'connect';
      connectorName: string;
      connect: () => void;
    };

export const EmailSendContext = createContext<EmailSendCapability | null>(null);

export function useEmailSendCapability(): EmailSendCapability | null {
  return useContext(EmailSendContext);
}
