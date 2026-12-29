import { AgiMark } from '@agiworkforce/ui';
import { useCallback, useState } from 'react';
import { Download, ExternalLink, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';

import { openDesktopCloudAccountWindow } from '../../../services/desktopCloudAccountWindow';
import { Button } from '@/ui/Button';
import { useIsMounted } from '@/hooks/useIsMounted';

type CloudAction = 'export' | 'manage';

const PRIVACY_PAGE = '/settings/privacy';

export function CloudDataSection() {
  const isMounted = useIsMounted();
  const [opening, setOpening] = useState<CloudAction | null>(null);

  const openPrivacyPage = useCallback(
    async (action: CloudAction, title: string) => {
      setOpening(action);
      try {
        await openDesktopCloudAccountWindow(PRIVACY_PAGE, title);
      } catch (cause) {
        toast.error('Could not open Cloud privacy controls', {
          description: cause instanceof Error ? cause.message : String(cause),
        });
      } finally {
        if (isMounted.current) setOpening(null);
      }
    },
    [isMounted],
  );

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-h3 mb-1">Cloud account data</h3>
        <p className="text-sm text-muted-foreground">
          These controls use your authenticated AGI Cloud account. They never export or delete Local
          chats, device files, or provider keys.
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex items-start gap-4">
          <div className="rounded-md bg-muted p-3">
            <Download className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="font-semibold">Export Cloud account data</h4>
            <p className="mt-1 text-sm text-muted-foreground">
              Opens your Cloud privacy page, where you request and download a copy of your account
              data and files. That page keeps its own web sign-in.
            </p>
            <Button
              size="sm"
              className="mt-3"
              disabled={opening !== null}
              onClick={() => void openPrivacyPage('export', 'Export AGI Cloud data')}
            >
              {opening === 'export' ? (
                <>
                  <AgiMark spinning className="mr-2 h-4 w-4" />
                  Opening…
                </>
              ) : (
                <>
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Export Cloud data
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-danger-fill/30 bg-danger-fill/5 p-6">
        <div className="flex items-start gap-4">
          <div className="rounded-md bg-danger-fill/10 p-3">
            <ShieldAlert className="h-5 w-5 text-danger-text" />
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="font-semibold text-danger-text">Account and deletion</h4>
            <p className="mt-1 text-sm text-muted-foreground">
              Review the canonical Cloud account controls before changing or deleting hosted data.
              Desktop will not report success from a device-only deletion marker.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              disabled={opening !== null}
              onClick={() => void openPrivacyPage('manage', 'Manage AGI Cloud privacy')}
            >
              {opening === 'manage' ? (
                <>
                  <AgiMark spinning className="mr-2 h-4 w-4" />
                  Opening…
                </>
              ) : (
                <>
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Manage Cloud privacy
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
