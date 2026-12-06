import type { Metadata } from 'next';
import { TeamInvitationAcceptance } from '@/features/teams/components/TeamInvitationAcceptance';

export const metadata: Metadata = {
  title: 'Team invitation',
  description: 'Accept or decline an invitation to an AGI Team workspace.',
  robots: { index: false, follow: false },
};

export default function TeamInvitationPage() {
  return <TeamInvitationAcceptance />;
}
