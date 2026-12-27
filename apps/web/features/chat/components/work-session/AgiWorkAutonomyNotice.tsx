'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from '@agiworkforce/icons';
import { NoticeCard } from '@agiworkforce/ui';
import {
  fetchPreferenceNamespace,
  readAutonomousToolApprovalsAllowed,
} from '@/app/settings/_lib/preferences-client';
import {
  TOOL_APPROVAL_PREFERENCE_NAMESPACE,
  WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_PREFERENCES,
  type ToolApprovalPreferences,
} from '@shared/types/toolApprovalPolicy';
import { useUIStore } from '@shared/stores/layout-store';
import {
  AGI_WORK_AUTONOMY_NOTICE_ACTION,
  AGI_WORK_AUTONOMY_NOTICE_ACTION_LABEL,
  AGI_WORK_AUTONOMY_NOTICE_BODY,
} from '../../lib/agi-work';

export interface AgiWorkAutonomyNoticeProps {
  active: boolean;
  onReviewApprovals: () => void;
}

export function AgiWorkAutonomyNotice({ active, onReviewApprovals }: AgiWorkAutonomyNoticeProps) {
  const dismissed = useUIStore((state) => state.agiWorkAutonomyNoticeDismissed);
  const dismiss = useUIStore((state) => state.dismissAgiWorkAutonomyNotice);
  const [autoApproves, setAutoApproves] = useState(false);

  useEffect(() => {
    if (!active || dismissed) return undefined;
    let cancelled = false;
    void fetchPreferenceNamespace<ToolApprovalPreferences>(
      TOOL_APPROVAL_PREFERENCE_NAMESPACE,
      WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_PREFERENCES,
    )
      .then(async (preferences) => {
        const allowed =
          preferences.defaultPolicy === 'autonomous'
            ? await readAutonomousToolApprovalsAllowed()
            : preferences.defaultPolicy === 'auto_approve_read_only';
        if (!cancelled) setAutoApproves(allowed);
      })
      // A policy we could not read is not a policy we may describe as automatic.
      .catch(() => {
        if (!cancelled) setAutoApproves(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, dismissed]);

  if (!active || dismissed || !autoApproves) return null;

  return (
    <NoticeCard
      data-testid="agi-work-autonomy-notice"
      icon={ShieldCheck}
      title={AGI_WORK_AUTONOMY_NOTICE_BODY}
      actions={[
        {
          label: AGI_WORK_AUTONOMY_NOTICE_ACTION,
          ariaLabel: AGI_WORK_AUTONOMY_NOTICE_ACTION_LABEL,
          onChoose: onReviewApprovals,
        },
      ]}
      onDismiss={dismiss}
      className="mb-2"
    />
  );
}
