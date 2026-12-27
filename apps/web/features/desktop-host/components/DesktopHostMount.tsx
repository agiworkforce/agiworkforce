'use client';

import { onDemand } from '@shared/components/OnDemand';
import type { HostBridge } from '@agiworkforce/local-runtime-contract';
import { useComputerUseRunEnd } from '../hooks/use-computer-use';
import { useDesktopAccount } from '../hooks/use-desktop-account';
import { useDesktopDeepLinks } from '../hooks/use-desktop-deep-links';
import { useDeviceHeartbeat } from '../hooks/use-device-heartbeat';
import { useDesktopExternalLinks } from '../hooks/use-desktop-external-links';
import { useAdjacentChat } from '../hooks/use-adjacent-chat';
import { useOpenChatTabs } from '../hooks/use-open-chat-tabs';
import { useTemporaryChat } from '../hooks/use-temporary-chat';
import { useHostCommands } from '../hooks/use-host-commands';
import { useRemotePairingRefresh } from '../hooks/use-remote-pairing-refresh';
import { useRunningTurns } from '../hooks/use-running-turns';
import { useServerTurns } from '../hooks/use-server-turns';
import { useShellLayout } from '../hooks/use-shell-layout';
import { useWindowFullScreen } from '../hooks/use-window-full-screen';
import { useWindowZoom } from '../hooks/use-window-zoom';
import { useDesktopHost } from '../lib/host';
import { BrowserHandoffNotice } from './BrowserHandoffNotice';
import { ComputerUseControlBar } from './ComputerUseControlBar';
import { DesktopChatTabs } from './DesktopChatTabs';
import { DesktopTitleStrip } from './DesktopTitleStrip';
import { DesktopUpdateNotice } from './DesktopUpdateNotice';
import { PageFindBar } from './PageFindBar';

const DesktopChatRunner = onDemand(
  () => import('./DesktopChatRunner').then((module) => module.DesktopChatRunner),
  { Failed: () => null },
);

function DesktopHostBehaviour({ host }: { host: HostBridge }) {
  useDesktopAccount(host);
  useDeviceHeartbeat(host);
  useDesktopDeepLinks();
  useDesktopExternalLinks(host);
  useHostCommands(host);
  useServerTurns();
  useRunningTurns(host);
  useAdjacentChat();
  useOpenChatTabs();
  useTemporaryChat();
  useRemotePairingRefresh(host);
  useShellLayout(host);
  useWindowFullScreen(host);
  useWindowZoom(host);
  useComputerUseRunEnd(host);
  return (
    <>
      <DesktopTitleStrip />
      <DesktopChatTabs />
      {host.shell === 'electron' ? <DesktopChatRunner host={host} /> : null}
      <PageFindBar />
      <div className="pointer-events-none fixed left-1/2 top-3 z-[var(--z-popover)] flex w-[min(92vw,560px)] -translate-x-1/2 flex-col gap-2">
        <ComputerUseControlBar />
        <DesktopUpdateNotice host={host} />
        <BrowserHandoffNotice />
      </div>
    </>
  );
}

export function DesktopHostMount() {
  const host = useDesktopHost();
  return host ? <DesktopHostBehaviour host={host} /> : null;
}
