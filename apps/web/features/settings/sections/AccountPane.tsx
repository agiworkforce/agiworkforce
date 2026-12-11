'use client';

import { SettingsPart } from '../components/SettingsPart';
import { AccountSection } from './AccountSection';
import { ReferralsSection } from './ReferralsSection';
import { SecuritySection } from './SecuritySection';
import { TeamSection } from './TeamSection';
import { WorkspaceConsolePointer } from './WorkspaceConsolePointer';

/**
 * The Account page: the account itself, then sign-in security, the workspace
 * and referrals, each a part a link can open in view.
 */
export function AccountPane({ open, active }: { open: boolean; active: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <AccountSection emailEditorActive={active} deletionActionsActive={active} />
      <SettingsPart part="security">
        <SecuritySection
          deviceSignInActive={active}
          twoFactorActive={active}
          passwordEditorActive={open}
          signInMethodsActive={active}
        />
      </SettingsPart>
      <SettingsPart part="team">
        <div className="grid gap-4">
          <WorkspaceConsolePointer />
          <TeamSection active={active} />
        </div>
      </SettingsPart>
      <SettingsPart part="referrals">
        <ReferralsSection />
      </SettingsPart>
    </div>
  );
}
