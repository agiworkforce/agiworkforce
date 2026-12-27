'use client';

import { useEffect } from 'react';
import { useChatStream, type UseChatStreamReturn } from '@/lib/hooks/useChatStream';

export type SideChatRuntime = Pick<UseChatStreamReturn, 'sendMessage' | 'stopGeneration'>;

let runtime: SideChatRuntime | null = null;

export function sideChatRuntime(): SideChatRuntime | null {
  return runtime;
}

/** Keeps an answer coming in a side chat while its tab is closed or another chat is open. */
export function SideChatRuntimeHost(): null {
  const stream = useChatStream({ followActiveConversation: false });
  useEffect(() => {
    runtime = stream;
    return () => {
      if (runtime === stream) runtime = null;
    };
  }, [stream]);
  return null;
}
