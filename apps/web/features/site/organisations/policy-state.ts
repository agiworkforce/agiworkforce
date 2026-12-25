import { createContext, use } from 'react';

export type SwitchId = 'cloud' | 'sharing' | 'memory';

export type PolicyState = Record<SwitchId, boolean> & {
  start: 'local' | 'byok' | 'cloud';
  secrets: 'warn' | 'redact' | 'block';
};

interface PolicyValue {
  policy: PolicyState;
  change: (next: Partial<PolicyState>) => void;
}

export const PolicyContext = createContext<PolicyValue | null>(null);

export function usePolicy(): PolicyValue {
  const value = use(PolicyContext);
  if (!value) throw new Error('usePolicy needs a PolicyBench around it');
  return value;
}
