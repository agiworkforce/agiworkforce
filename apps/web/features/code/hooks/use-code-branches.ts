'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CloudCodeApiError,
  type CloudCodeApi,
  type CloudCodeBranch,
} from '@agiworkforce/cloud-contracts';
import { toUserMessage } from '@/lib/user-error-message';
import { CODE_COPY, isGitHubAccessReason } from '../code-surface';

export type CodeBranchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; branches: CloudCodeBranch[]; truncated: boolean }
  | { status: 'error' }
  /**
   * GitHub has not given AGI access to this repository. The message is the
   * server's one-line sentence and `reason` selects the action that fixes it.
   */
  | { status: 'access'; message: string; reason: string };

const FIRST_TOKEN = 0;
const NEXT_TOKEN = 1;

export function useCodeBranches(
  repository: { installationId: number; fullName: string } | null,
  enabled: boolean,
  api: CloudCodeApi,
): { state: CodeBranchState; reload: () => void } {
  const [state, setState] = useState<CodeBranchState>({ status: 'idle' });
  const [token, setToken] = useState(FIRST_TOKEN);
  const installationId = repository?.installationId ?? null;
  const fullName = repository?.fullName ?? null;

  const reload = useCallback(() => setToken((current) => current + NEXT_TOKEN), []);

  useEffect(() => {
    if (!enabled || installationId === null || fullName === null) {
      setState({ status: 'idle' });
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setState({ status: 'loading' });

    void api
      .listBranches({ installationId, fullName }, controller.signal)
      .then((body) => {
        if (cancelled) return;
        setState({ status: 'ready', branches: body.branches, truncated: body.truncated });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (error instanceof CloudCodeApiError && error.code && isGitHubAccessReason(error.code)) {
          setState({
            status: 'access',
            message: toUserMessage(error, CODE_COPY.branchLoadFailed),
            reason: error.code,
          });
          return;
        }
        setState({ status: 'error' });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [api, enabled, fullName, installationId, token]);

  return { state, reload };
}
