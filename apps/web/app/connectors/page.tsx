import { SettingsModalRedirect } from '@/features/settings/components/SettingsModalRedirect';
import { getRequestIdentity } from '@/lib/server/identity';
import { SignedOutSurface } from '@shared/components/marketing/SignedOutSurface';
import { reportUnreadableIdentity } from '@/lib/server/unreadable-identity';
import { CONNECTORS_COMING_SOON_DETAIL, connectorsReleased } from '@agiworkforce/types';
import { offeredConnectorNames } from '@/lib/connectors/offered-connector-names';
import { ConnectorsOverview } from './ConnectorsOverview';

const SIGN_IN_LABEL = connectorsReleased()
  ? 'Sign in to add a connector'
  : 'Sign in to see connectors';
const RELEASE_NOTE = connectorsReleased() ? '' : `${CONNECTORS_COMING_SOON_DETAIL} `;

async function isSignedIn(): Promise<boolean> {
  try {
    return (await getRequestIdentity()).isSignedIn;
  } catch (error) {
    reportUnreadableIdentity(error, '/connectors');
    return false;
  }
}

export default async function ConnectorsRoute() {
  if (await isSignedIn()) {
    return <SettingsModalRedirect section="connectors" />;
  }

  return (
    <SignedOutSurface
      heading="Connect your apps to AI chat"
      redirectTo="/connectors"
      signInLabel={SIGN_IN_LABEL}
      secondary={{ href: '/connectors/mcp-directory', label: 'Browse the MCP directory' }}
      after={<ConnectorsOverview names={offeredConnectorNames()} />}
    >
      {RELEASE_NOTE}A connector lets the assistant read from an app you already use, such as your
      mail, your files or your issue tracker, and act in it when you approve. You need an account,
      because the connection belongs to you.
    </SignedOutSurface>
  );
}
