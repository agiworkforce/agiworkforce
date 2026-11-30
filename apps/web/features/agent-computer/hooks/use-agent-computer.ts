'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

import {
  createAgentComputerController,
  type AgentComputerApi,
  type AgentComputerController,
  type AgentComputerState,
  type ConnectRfb,
  type ContinueOutcome,
} from '../lib/agent-computer-controller';

export interface UseAgentComputerOptions {
  api: () => AgentComputerApi;
  connect: ConnectRfb;
  continueRun: () => Promise<ContinueOutcome>;
}

const NOT_OPEN: AgentComputerState = {
  phase: 'idle',
  holder: 'agent',
  viewOnly: true,
  connected: false,
  busy: false,
  continuation: 'idle',
};

const noop = () => undefined;

/**
 * Opens the view into `target` when the component mounts and closes it when it
 * unmounts or the page hides. A closed view gives control back and resumes the
 * waiting run, so the controller is made inside the effect: a development
 * remount builds a new one rather than reusing a closed one.
 */
export function useAgentComputer(
  agentId: string,
  target: RefObject<HTMLElement | null>,
  options: UseAgentComputerOptions,
) {
  const latest = useRef(options);
  latest.current = options;
  const [controller, setController] = useState<AgentComputerController | null>(null);

  useEffect(() => {
    const element = target.current;
    if (!element) return undefined;
    const next = createAgentComputerController({
      api: latest.current.api(),
      connect: (host, connectOptions) => latest.current.connect(host, connectOptions),
      continueRun: () => latest.current.continueRun(),
    });
    setController(next);
    void next.open(element);
    const onPageHide = () => next.closeOnPageHide();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      void next.close();
      setController(null);
    };
  }, [agentId, target]);

  const state = useSyncExternalStore(
    (listener) => controller?.subscribe(listener) ?? noop,
    () => controller?.getState() ?? NOT_OPEN,
    () => NOT_OPEN,
  );

  return {
    state,
    open: () => {
      const element = target.current;
      if (controller && element) void controller.open(element);
    },
    take: () => void controller?.take(),
    giveBack: () => void controller?.giveBack(),
  };
}
