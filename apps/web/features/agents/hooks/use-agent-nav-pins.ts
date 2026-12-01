'use client';

import { useMemo } from 'react';
import type { AppNavAgentPin } from '@shared/components/layout/app-nav-items';

import { agentNavPins } from '../lib/agent-nav';
import { useAgentRoster } from '../stores/agent-roster-store';

/** The sidebar's agent rows for both web shells, kept current from the shared roster. */
export function useAgentNavPins(enabled = true): AppNavAgentPin[] {
  const agents = useAgentRoster(enabled);
  return useMemo(() => agentNavPins(agents), [agents]);
}
