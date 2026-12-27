'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bot } from 'lucide-react';
import { AgentTaskStateSchema, type CloudAgentRun } from '@agiworkforce/cloud-contracts';
import {
  TERMINAL_AGENT_TASK_STATES,
  agentTaskStateLabel,
  billingPlanCapabilityUpgradeMessage,
  canUseBillingPlanCapability,
  normalizeBillingPlanTier,
} from '@agiworkforce/types';
import { useCapability, useCapabilityDecision } from '@agiworkforce/unified-chat';
import { Button } from '@agiworkforce/ui';
import {
  agiWorkLowestPlan,
  agiWorkNeedsPlan,
  agiWorkUpgradeReason,
} from '@features/chat/lib/agiwork-access';
import type {
  UpgradeContext,
  UpgradeTarget,
} from '@/features/chat/components/dialogs/UpgradePlanDialog';
import { getAuthToken } from '@shared/lib/get-auth-token';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { toUserMessage } from '@/lib/user-error-message';
import { translateDaysAgoLabel } from '@agiworkforce/ui';
import { ProjectLoadError } from './ProjectLoadError';

export interface ProjectWorkPanelProps {
  projectId: string;
  projectName: string;
  onUpgradeRequest?: (targetTier?: UpgradeTarget | null, context?: UpgradeContext) => void;
}

function stateColour(state: CloudAgentRun['state']): string {
  if (state === 'failed' || state === 'timed_out') return 'var(--chat-destructive-text)';
  if (state === 'ready_for_review' || !TERMINAL_AGENT_TASK_STATES.has(state)) {
    return 'var(--chat-text-primary)';
  }
  return 'var(--agi-ink-2)';
}

interface WorkState {
  runs: CloudAgentRun[];
  loaded: boolean;
  error: string | null;
}

/**
 * The tasks this project's chats ran.
 *
 * A run stores no project of its own; the server resolves the association
 * through the conversation the run belongs to, so the list follows a chat that
 * is moved between projects instead of going stale.
 */
export function ProjectWorkPanel({
  projectId,
  projectName,
  onUpgradeRequest,
}: ProjectWorkPanelProps) {
  const router = useRouter();
  const policyReady = useBillingStore(isBillingPolicyReady);
  const tier = useBillingStore((s) => normalizeBillingPlanTier(s.subscription?.tier));
  const workCapability = useCapability('canUseAgiWork');
  const workDecision = useCapabilityDecision('canUseAgiWork');
  const workGranted =
    workCapability && (workDecision !== null || canUseBillingPlanCapability(tier, 'agi_work'));
  const needsPlan = agiWorkNeedsPlan({ policyReady, granted: workGranted, tier });
  const [state, setState] = useState<WorkState>({ runs: [], loaded: false, error: null });
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    void (async () => {
      try {
        const token = await getAuthToken();
        const params = new URLSearchParams({ projectId, limit: '50' });
        for (const runState of AgentTaskStateSchema.options) params.append('state', runState);
        const res = await fetch(`/api/llm/v1/chat/completions/runs?${params.toString()}`, {
          credentials: 'include',
          signal: controller.signal,
          ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        });
        if (!res.ok) throw new Error(`Work list responded ${res.status}`);
        const body = (await res.json()) as { runs?: CloudAgentRun[] };
        if (cancelled) return;
        setState({ runs: body.runs ?? [], loaded: true, error: null });
      } catch (error) {
        if (cancelled || controller.signal.aborted) return;
        setState({
          runs: [],
          loaded: true,
          error: toUserMessage(error, 'Could not load this project’s tasks'),
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [projectId, retryToken]);

  if (!state.loaded) {
    return (
      <p role="status" style={{ color: 'var(--agi-ink-2)', fontSize: 13, textAlign: 'center' }}>
        Loading tasks...
      </p>
    );
  }

  if (needsPlan && state.runs.length === 0) {
    return (
      <div
        data-testid="project-work-plan"
        style={{ textAlign: 'center', padding: 'var(--space-7) var(--space-4)' }}
      >
        <p
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--agi-ink)',
            margin: '0 0 var(--space-2)',
          }}
        >
          Tasks are not on your plan
        </p>
        <p
          style={{
            fontSize: 13,
            color: 'var(--agi-ink-2)',
            margin: '0 auto var(--space-4)',
            maxWidth: 400,
            lineHeight: 1.55,
          }}
        >
          {billingPlanCapabilityUpgradeMessage('agi_work')}
        </p>
        {onUpgradeRequest && (
          <Button
            type="button"
            onClick={() =>
              onUpgradeRequest(agiWorkLowestPlan(), { reason: agiWorkUpgradeReason() })
            }
          >
            Upgrade
          </Button>
        )}
      </div>
    );
  }

  if (state.error) {
    return (
      <ProjectLoadError
        message={state.error}
        onRetry={() => {
          setState({ runs: [], loaded: false, error: null });
          setRetryToken((token) => token + 1);
        }}
      />
    );
  }

  if (state.runs.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 'var(--space-7) var(--space-4)' }}>
        <p
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--agi-ink)',
            margin: '0 0 var(--space-2)',
          }}
        >
          No tasks yet
        </p>
        <p
          style={{
            fontSize: 13,
            color: 'var(--agi-ink-2)',
            margin: '0 auto',
            maxWidth: 400,
            lineHeight: 1.55,
            overflowWrap: 'break-word',
          }}
        >
          Tasks in {projectName} show up here.
        </p>
      </div>
    );
  }

  return (
    <ul
      data-testid="project-work-list"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-2)',
        padding: 0,
        margin: 0,
      }}
    >
      {state.runs.map((run) => {
        const title = run.conversationTitle?.trim() || 'Untitled run';
        const dateLabel = translateDaysAgoLabel(run.updatedAt);
        return (
          <li
            key={run.id}
            style={{
              listStyle: 'none',
              border: '1px solid var(--agi-rule)',
              borderRadius: 'var(--corner-menu)',
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              disabled={!run.conversationId}
              onClick={() => {
                if (run.conversationId) {
                  router.push(`/chat/${encodeURIComponent(run.conversationId)}`);
                }
              }}
              title={title}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-3)',
                width: '100%',
                minHeight: 44,
                background: 'transparent',
                border: 0,
                padding: 'var(--space-3) var(--space-4)',
                textAlign: 'left',
                cursor: run.conversationId ? 'pointer' : 'default',
              }}
            >
              <Bot size={14} aria-hidden style={{ flexShrink: 0, color: 'var(--agi-ink-2)' }} />
              <span
                style={{
                  color: 'var(--text-1)',
                  fontSize: 13,
                  fontWeight: 500,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                  flex: 1,
                }}
              >
                {title}
              </span>
              <span
                style={{
                  fontSize: 12,
                  flexShrink: 0,
                  color: stateColour(run.workState ?? run.state),
                }}
              >
                {agentTaskStateLabel(run.workState ?? run.state)}
              </span>
              {dateLabel && (
                <span style={{ color: 'var(--agi-ink-2)', fontSize: 12, flexShrink: 0 }}>
                  {dateLabel}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
