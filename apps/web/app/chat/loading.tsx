import { RouteLoading } from '@shared/components/RouteLoading';
import { WebAppShell } from '@shared/components/layout/WebAppShell';

/** The list stays where it is while the page beside it is on its way. */
export default function ChatLoading() {
  return (
    <WebAppShell>
      <RouteLoading label="Loading chat" />
    </WebAppShell>
  );
}
