import 'server-only';

import { randomUUID } from 'node:crypto';

import type {
  CloudComputerCredentialRequest,
  CloudComputerCredentialTarget,
} from '@agiworkforce/cloud-contracts';

import { inspectCloudHostPage, type ElementFacts } from '@/lib/device-steps/cloud-host-inspect';
import { logger } from '@/lib/logger';

import { AGENT_HOME_DISPLAY, type AgentHomeSandbox } from './agent-home';
import { AGENT_HOME_XAUTHORITY } from './agent-home-lockdown';

/**
 * The private credential form: the person types a password or a sign-in code
 * into AGI's page while they hold the computer, and the server types it
 * straight into the focused field of the agent home's browser. The value goes
 * from the request body to a root-only file in the home and from there to the
 * keyboard; it is never in a command line, a log, the database, the
 * conversation or anything the model reads, and the agent user can neither
 * read root's files nor see the display. A page still holding the typed
 * password hands every agent step back to the person
 * (`cloud-host-safety.ts`), so the agent cannot reveal it afterwards.
 */

const TYPE_TIMEOUT_MS = 30_000;

function credentialField(element: ElementFacts | null): CloudComputerCredentialTarget['field'] {
  if (!element || !element.editable || element.frameOrigin !== null) return null;
  if (element.type === 'password' || /\b(current|new)-password\b/.test(element.autocomplete)) {
    return 'password';
  }
  if (
    /\bone-time-code\b/.test(element.autocomplete) ||
    /(otp|2fa|mfa|one.?time|passcode|verification.?code)/i.test(element.name)
  ) {
    return 'one_time_code';
  }
  if (
    element.form?.hasPassword === true &&
    (/\b(username|email)\b/.test(element.autocomplete) ||
      element.type === 'email' ||
      /(user|login|email)/i.test(element.name))
  ) {
    return 'username';
  }
  return null;
}

const NOT_A_CREDENTIAL_FIELD =
  'Click the password or code field on the computer first, then type it here.';

/** What the form would fill right now: the focused field and its page's origin. */
export async function readCredentialTarget(
  sandbox: AgentHomeSandbox,
): Promise<CloudComputerCredentialTarget> {
  const read = await inspectCloudHostPage(sandbox, null);
  if (!read.ok) {
    return {
      ready: false,
      origin: null,
      field: null,
      reason: 'The page on the computer could not be read. Try again in a moment.',
    };
  }
  const field = read.facts.pageHasFocus ? credentialField(read.facts.focused) : null;
  return field
    ? { ready: true, origin: read.facts.origin, field, reason: null }
    : { ready: false, origin: read.facts.origin, field: null, reason: NOT_A_CREDENTIAL_FIELD };
}

export type CredentialTyping = { ok: true } | { ok: false; message: string };

/**
 * Types the value into the focused field, only if that field is still a
 * credential field on the origin the person was shown.
 */
export async function typeCredentialIntoAgentHome(
  sandbox: AgentHomeSandbox,
  request: CloudComputerCredentialRequest,
): Promise<CredentialTyping> {
  const target = await readCredentialTarget(sandbox);
  if (!target.ready) return { ok: false, message: target.reason ?? NOT_A_CREDENTIAL_FIELD };
  if (target.origin !== new URL(request.origin).origin) {
    return {
      ok: false,
      message: `The computer now shows ${target.origin ?? 'another page'}, not the page you typed this for. Check it, then try again.`,
    };
  }
  const path = `/root/.agi-credential-${randomUUID()}`;
  try {
    await sandbox.files.write(path, request.value, { user: 'root' });
    const typed = await sandbox.commands.run(
      `chmod 600 ${path}; /usr/bin/xdotool type --clearmodifiers --delay 12 --file ${path}; rc=$?; /usr/bin/shred -u ${path} 2>/dev/null || rm -f ${path}; exit $rc`,
      {
        user: 'root',
        envs: { DISPLAY: AGENT_HOME_DISPLAY, XAUTHORITY: AGENT_HOME_XAUTHORITY },
        timeoutMs: TYPE_TIMEOUT_MS,
      },
    );
    if (typed.exitCode !== 0) return { ok: false, message: 'It could not be typed. Try again.' };
    return { ok: true };
  } catch (err) {
    // The error names nothing but the step: the value is never logged.
    logger.warn(
      { err: err instanceof Error ? err.name : 'unknown', sandboxId: sandbox.sandboxId },
      '[agent-home] credential not typed',
    );
    await sandbox.commands
      .run(`rm -f ${path}`, { user: 'root', timeoutMs: 10_000 })
      .catch(() => undefined);
    return { ok: false, message: 'It could not be typed. Try again.' };
  }
}
