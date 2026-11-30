import 'server-only';

import { randomInt } from 'node:crypto';

import type { AgentHomeControlHolder } from './agent-home-control';
import type { AgentHomeSandbox } from './agent-home';

/**
 * The live view of an agent's cloud computer: x11vnc behind noVNC on port 6080,
 * started by `agi-stream-up` with two passwords, one for full input and one
 * that x11vnc enforces as view-only. Both are made fresh on every open and on
 * every hand-over and are never stored: restarting the stream with new ones is
 * what drops a viewer, so Return control takes the keyboard back from the
 * person at the server, not in their page.
 *
 * The passwords travel to the script in its environment, never on a command
 * line another process could read, and reach the person only in the body of an
 * owner-only, no-store response, never in a URL.
 */

export const AGENT_HOME_STREAM_PORT = 6080;
const STREAM_UP_COMMAND = '/usr/local/sbin/agi-stream-up';
const STREAM_TIMEOUT_MS = 30_000;
// VNC authentication reads eight characters; a longer password adds nothing.
export const VNC_PASSWORD_LENGTH = 8;
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function makeVncPassword(): string {
  let password = '';
  for (let index = 0; index < VNC_PASSWORD_LENGTH; index += 1) {
    password += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  }
  return password;
}

export interface AgentHomeStream {
  /** The noVNC websocket for an RFB client in AGI's page. */
  websocketUrl: string;
  /** The password for the holder: full input for the person, view-only otherwise. */
  password: string;
  viewOnly: boolean;
}

export type AgentHomeStreamResult =
  { ok: true; stream: AgentHomeStream } | { ok: false; message: string };

/** (Re)starts the stream and returns the credentials for whoever holds control. */
export async function restartAgentHomeStream(
  sandbox: AgentHomeSandbox,
  holder: AgentHomeControlHolder,
): Promise<AgentHomeStreamResult> {
  const full = makeVncPassword();
  let view = makeVncPassword();
  while (view === full) view = makeVncPassword();
  const result = await sandbox.commands
    .run(STREAM_UP_COMMAND, {
      user: 'root',
      envs: { AGI_VNC_FULL: full, AGI_VNC_VIEW: view },
      timeoutMs: STREAM_TIMEOUT_MS,
    })
    .catch(() => ({ exitCode: 1, stdout: '', stderr: '' }));
  if (result.exitCode !== 0) {
    return { ok: false, message: 'The live view could not be started. Try again shortly.' };
  }
  const personHolds = holder === 'person';
  return {
    ok: true,
    stream: {
      websocketUrl: `wss://${sandbox.getHost(AGENT_HOME_STREAM_PORT)}/websockify`,
      password: personHolds ? full : view,
      viewOnly: !personHolds,
    },
  };
}
