'use client';

import { createContext, use, useSyncExternalStore, type ReactNode } from 'react';
import { ACCOUNT_COVER_SCRIPT } from '@shared/lib/account-cover';

const ScriptNonce = createContext<string | undefined>(undefined);

export function ScriptNonceProvider({ nonce, children }: { nonce?: string; children: ReactNode }) {
  return <ScriptNonce value={nonce}>{children}</ScriptNonce>;
}

export const useScriptNonce = () => use(ScriptNonce);

const never = () => () => undefined;

/**
 * Stands before everything of the account, wherever `SessionTimeoutGuard` is mounted to take over
 * from it. Only the page that arrives from the server needs it, and only there can it run.
 */
export function AccountCoverScript() {
  const nonce = useScriptNonce();
  const arrivesFromServer = useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
  if (!arrivesFromServer) return null;
  return (
    <script
      nonce={nonce}
      suppressHydrationWarning
      // llm-guardrail-allow: constant script body, nonce-gated by the CSP.
      dangerouslySetInnerHTML={{ __html: ACCOUNT_COVER_SCRIPT }}
    />
  );
}
