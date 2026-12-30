import { useCallback } from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { toolApprovalPolicyOption } from '@agiworkforce/types';
import { useToolApprovalPolicySync } from '@/src/features/settings/tool-approvals/useToolApprovalPolicySync';
import { useCodePreferences, useCodePreferencesHydrated } from '@/src/features/settings/code/store';
import { EntryButton, EntryLinkButton, IntroSheet } from '@/src/ui/entry';
import { usePromptTurn } from '@/src/features/onboarding/promptCoordinator';

export const CODE_APPROVAL_NOTICE_TITLE = 'Code sessions use your approval setting';
export const CODE_APPROVAL_NOTICE_GOT_IT = 'Got it';
export const CODE_APPROVAL_NOTICE_CHANGE = 'Change the setting';
const APPROVAL_SETTINGS_ROUTE = '/(app)/settings/auto-approve';

function ApprovalNoticeCard({ accountKey }: { accountKey: string }) {
  const router = useRouter();
  const approval = useToolApprovalPolicySync();
  const markSeen = useCodePreferences((state) => state.markApprovalNoticeSeen);

  const dismiss = useCallback(() => markSeen(accountKey), [accountKey, markSeen]);
  const openSetting = useCallback(() => {
    markSeen(accountKey);
    router.push(APPROVAL_SETTINGS_ROUTE as Parameters<typeof router.push>[0]);
  }, [accountKey, markSeen, router]);

  if (!approval.ready || approval.status !== 'synced') return null;

  return (
    <IntroSheet
      visible
      onClose={dismiss}
      testID="code-approval-notice"
      title={CODE_APPROVAL_NOTICE_TITLE}
      body={toolApprovalPolicyOption(approval.policy).hint}
      footer={
        <>
          <EntryButton
            testID="code-approval-notice-got-it"
            label={CODE_APPROVAL_NOTICE_GOT_IT}
            onPress={dismiss}
          />
          <EntryLinkButton
            testID="code-approval-notice-change"
            label={CODE_APPROVAL_NOTICE_CHANGE}
            onPress={openSetting}
            style={styles.change}
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  change: { justifyContent: 'center' },
});

export function CodeApprovalNotice({ accountKey }: { accountKey: string }) {
  const hydrated = useCodePreferencesHydrated();
  const seen = useCodePreferences((state) => state.approvalNoticeSeenAccounts.includes(accountKey));
  const turn = usePromptTurn('code-approval-notice', hydrated && !seen);

  if (!turn) return null;
  return <ApprovalNoticeCard accountKey={accountKey} />;
}
