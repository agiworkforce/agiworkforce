'use client';

import type { HostBridge } from '@agiworkforce/local-runtime-contract';
import { useChatStream } from '@/lib/hooks/useChatStream';
import { useComputerUseResume } from '../hooks/use-computer-use-resume';
import { useDispatchTaskRunner } from '../hooks/use-dispatch-task-runner';

/** The tasks sent from a phone, which run beside the chat this window shows. */
export function DesktopChatRunner({ host }: { host: HostBridge }): null {
  const runtime = useChatStream({ followActiveConversation: false });
  useDispatchTaskRunner(host, runtime);
  useComputerUseResume(host, runtime);
  return null;
}
