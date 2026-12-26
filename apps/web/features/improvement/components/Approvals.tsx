'use client';

import type {
  ImprovementApprovalView,
  ImprovementDeploymentView,
} from '@agiworkforce/cloud-contracts/improvement';
import { EmptyState } from '@agiworkforce/ui';

import { formatDateTime } from '@/features/admin/lib/operator-format';

import { formatAgo, shortSha } from '../lib/format';
import { APPROVAL_ACTION_LABEL, DEPLOYMENT_LABEL } from '../lib/labels';
import { useApprovals } from '../lib/queries';
import { useConsoleAction, type ConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import { ApprovalCard, mayDecide } from './ApprovalCard';
import { IssueLink, LoadError, Loading, Mark, StaleNotice } from './ConsoleParts';

/** The waiting decisions, the ones this person can answer first. */
export function PendingApprovals({
  pending,
  viewer,
  now,
  action,
}: {
  pending: readonly ImprovementApprovalView[];
  viewer: ImprovementViewer;
  now: number;
  action: ConsoleAction;
}) {
  const ordered = [
    ...pending.filter((approval) => mayDecide(approval, viewer)),
    ...pending.filter((approval) => !mayDecide(approval, viewer)),
  ];
  return (
    <div className="flex flex-col gap-4">
      {ordered.map((approval) => (
        <ApprovalCard
          key={approval.id}
          approval={approval}
          viewer={viewer}
          now={now}
          action={action}
          namesIssue
        />
      ))}
    </div>
  );
}

function DecidedRow({ approval }: { approval: ImprovementApprovalView }) {
  return (
    <li className="flex flex-col gap-1 border-t border-border py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Mark tone={approval.state === 'approved' ? 'good' : 'plain'}>
          {approval.state === 'approved' ? 'Approved' : 'Turned down'}
        </Mark>
        <span>{APPROVAL_ACTION_LABEL[approval.action]}</span>
        {approval.issueId ? (
          <IssueLink
            issue={{ id: approval.issueId, ref: approval.issueRef, title: approval.issueTitle }}
          />
        ) : null}
      </div>
      <p className="break-words text-xs text-muted-foreground">
        {approval.decidedBy ?? 'Staff'}, {formatDateTime(approval.decidedAt)}
        {approval.note ? `: ${approval.note}` : ''}
      </p>
    </li>
  );
}

function deploymentTone(state: ImprovementDeploymentView['state']) {
  if (state === 'verified') return 'good';
  if (state === 'rollback_failed') return 'danger';
  return state === 'failed' || state === 'rolled_back' ? 'warning' : 'plain';
}

function DeploymentRow({
  deployment,
  now,
}: {
  deployment: ImprovementDeploymentView;
  now: number;
}) {
  return (
    <li className="flex flex-col gap-1 border-t border-border py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Mark tone={deploymentTone(deployment.state)}>{DEPLOYMENT_LABEL[deployment.state]}</Mark>
        <span className="font-mono text-xs">{shortSha(deployment.commitSha)}</span>
        <span>{deployment.issueRefs.join(', ')}</span>
        <span className="text-xs text-muted-foreground">
          {formatAgo(deployment.finishedAt ?? deployment.createdAt, now)}
        </span>
      </div>
      {deployment.evidence ? (
        <p className="break-words text-xs text-muted-foreground">{deployment.evidence}</p>
      ) : null}
    </li>
  );
}

export function Approvals({ viewer, now }: { viewer: ImprovementViewer; now: number }) {
  const approvals = useApprovals();
  const action = useConsoleAction();
  if (approvals.isPending) return <Loading what="approvals" />;
  if (!approvals.data) {
    return <LoadError error={approvals.error} what="Approvals" onRetry={approvals.refetch} />;
  }
  const { pending, decided, deployments } = approvals.data;
  return (
    <div className="flex flex-col gap-8">
      <StaleNotice show={approvals.isError} />
      {action.outlet}
      {pending.length > 0 ? (
        <PendingApprovals pending={pending} viewer={viewer} now={now} action={action} />
      ) : (
        <EmptyState
          title="Nothing waits for approval"
          description="A high-risk fix, a merge above the limit you set and every release ask here first."
        />
      )}
      {deployments.length > 0 ? (
        <section aria-labelledby="improvement-releases">
          <h2 id="improvement-releases" className="text-h4 pb-2">
            Releases to the web
          </h2>
          <ul>
            {deployments.map((deployment) => (
              <DeploymentRow key={deployment.id} deployment={deployment} now={now} />
            ))}
          </ul>
        </section>
      ) : null}
      {decided.length > 0 ? (
        <section aria-labelledby="improvement-decided">
          <h2 id="improvement-decided" className="text-h4 pb-2">
            Decided
          </h2>
          <ul>
            {decided.map((approval) => (
              <DecidedRow key={approval.id} approval={approval} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
