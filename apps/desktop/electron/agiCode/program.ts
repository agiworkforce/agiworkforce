import { accessSync, constants, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgiCodeProgram } from './serverProcess';

const PROGRAM_FOLDER = 'agi-code';
const PROGRAM_NAME = process.platform === 'win32' ? 'agi-code-server.exe' : 'agi-code-server';
/** For a run from source, where no bundle carries the server. A packaged app never reads it. */
const DEVELOPMENT_PROGRAM_ENV = 'AGI_DESKTOP_CODE_SERVER';
const DEFAULT_HOME = '.agi-code';

function runs(candidate: string): boolean {
  try {
    accessSync(candidate, constants.X_OK);
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
}

export function agiCodeProgram(input: {
  packaged: boolean;
  /** Undefined outside Electron. */
  resourcesPath: string | undefined;
  environment: NodeJS.ProcessEnv;
}): AgiCodeProgram | null {
  const command = input.packaged
    ? path.join(input.resourcesPath ?? '', PROGRAM_FOLDER, PROGRAM_NAME)
    : (input.environment[DEVELOPMENT_PROGRAM_ENV]?.trim() ?? '');
  return command !== '' && path.isAbsolute(command) && runs(command) ? { command, args: [] } : null;
}

/** The same folder the AGI Code app uses, so threads are one list wherever they are opened. */
export function agiCodeHome(environment: NodeJS.ProcessEnv): string {
  const chosen = environment['AGI_CODE_HOME']?.trim();
  return chosen && path.isAbsolute(chosen) ? chosen : path.join(os.homedir(), DEFAULT_HOME);
}

/** Would run foreign code in our signed programs, as shellService keeps them from commands. */
const LOADS_FOREIGN_CODE = /^(?:NODE_OPTIONS$|OPENSSL_(?:CONF|MODULES|ENGINES)$|DYLD_|LD_)/;

/**
 * What the server and the agents it starts inherit. Settings meant for a
 * server a person runs by hand stay out: they could move the port or the data
 * folder away from what this shell decided.
 */
export function agiCodeEnvironment(
  environment: NodeJS.ProcessEnv,
  extra: Record<string, string>,
): NodeJS.ProcessEnv {
  const kept = Object.entries(environment).filter(([name]) => {
    const upper = name.toUpperCase();
    return (
      !upper.startsWith('AGI_CODE_') &&
      !upper.startsWith('T3CODE_') &&
      !upper.startsWith('ELECTRON_') &&
      !LOADS_FOREIGN_CODE.test(upper) &&
      upper !== DEVELOPMENT_PROGRAM_ENV
    );
  });
  return { ...Object.fromEntries(kept), ...extra };
}
