import { type BrowserWindow } from 'electron';
import { type StartedDeveloperSession } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  validateSshEnvironment,
  admitSshEnvironment,
  requireSshRoot,
  forgetSshEnvironment,
} from './sshEnvironments';
import { askNativeQuestion } from './nativeQuestions';
import { shownValue } from './dialogText';
import {
  listDeveloperSessions,
  startDeveloperSession,
  stopDeveloperRuntime,
} from './developerSessionService';

export async function connectSshSession(
  window: BrowserWindow | null,
  value: unknown,
): Promise<StartedDeveloperSession> {
  const input = validateSshEnvironment(value);
  if (!window || window.isDestroyed())
    throw new Error(`Open an ${PRODUCT_NAMES.desktop} window before connecting over SSH.`);
  const result = await askNativeQuestion(
    window,
    { group: 'ssh-environment', key: JSON.stringify(input), quietAfterCancel: true },
    {
      type: 'warning',
      title: 'Connect this SSH project?',
      message: `${shownValue(input.name, { head: 200, tail: 0 })} on ${shownValue(input.hostAlias, { head: 200, tail: 0 })}`,
      detail: `Project: ${shownValue(input.remotePath, { head: 800, tail: 0 })}\n\nUses your SSH configuration, which may run local Match commands, with a host key you already trust and your SSH agent or key files. The remote AGI CLI must be signed in to the same account. Your credentials here aren't sent. The project's configuration may run programs on that host. The file editor, terminal, jump hosts and password prompts don't work over SSH. Access lasts until you disconnect or quit.`,
      buttons: ['Cancel', 'Connect'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    },
  );
  if (result.response !== 1 || result.notAsked !== undefined || window.isDestroyed())
    throw new Error('The SSH environment was not allowed.');
  const root = await admitSshEnvironment(input);
  try {
    const sessions = await listDeveloperSessions((candidate) => candidate.id === root.id);
    const group = sessions.groups.find((entry) => entry.rootId === root.id);
    if (group?.unavailable) throw new Error(group.unavailable.message);
    const existing = group?.sessions[0];
    return existing
      ? { ...existing }
      : await startDeveloperSession(root.id, undefined, { title: input.name });
  } catch (error) {
    stopDeveloperRuntime(root.id);
    forgetSshEnvironment(root.id);
    throw error;
  }
}
export function disconnectSshSession(id: string): boolean {
  requireSshRoot(id);
  stopDeveloperRuntime(id);
  forgetSshEnvironment(id);
  return true;
}
