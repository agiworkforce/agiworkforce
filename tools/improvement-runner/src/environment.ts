import { dirname } from 'node:path';

export type Environment = Readonly<Record<string, string | undefined>>;

const COMMON = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'TERM'];

/** How this machine reaches the network. None of these is a credential of the runner. */
const NETWORK = [
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'NO_PROXY',
  'https_proxy',
  'http_proxy',
  'no_proxy',
  'SSL_CERT_FILE',
  'NODE_EXTRA_CA_CERTS',
  'GIT_SSL_CAINFO',
];

/** What the engine signs in with, when that is not in its home folder. */
export const ENGINE_CREDENTIALS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
];
const ENGINE = [...ENGINE_CREDENTIALS, 'ANTHROPIC_BASE_URL', 'CLAUDE_CONFIG_DIR'];

/** The runner's own secrets. No child process is ever given one. */
export const RUNNER_SECRETS = ['IMPROVEMENT_RUNNER_TOKEN', 'IMPROVEMENT_GITHUB_TOKEN'];

function pick(source: Environment, names: readonly string[]): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const name of names) {
    const value = source[name];
    if (value !== undefined && value !== '') picked[name] = value;
  }
  return picked;
}

/** For git, installs and version checks: this machine's own setup, no secret. */
export function toolEnvironment(source: Environment): Record<string, string> {
  return { ...pick(source, [...COMMON, ...NETWORK]), GIT_TERMINAL_PROMPT: '0' };
}

/** For installing packages. Nothing may stop to ask, and no hook is put into the clone. */
export function installEnvironment(source: Environment): Record<string, string> {
  return {
    ...toolEnvironment(source),
    ...pick(source, ['PNPM_HOME', 'COREPACK_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME']),
    CI: '1',
    HUSKY: '0',
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
  };
}

/** For the model: its own sign-in and nothing else that opens a door. */
export function engineEnvironment(source: Environment): Record<string, string> {
  return pick(source, [...COMMON, ...NETWORK, ...ENGINE]);
}

/** For checks, which run code an agent wrote: no credential and no way to the network. */
export function checkEnvironment(source: Environment): Record<string, string> {
  const path = source['PATH'] ?? '/usr/local/bin:/usr/bin:/bin';
  return {
    ...pick(source, ['HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'CARGO_HOME', 'RUSTUP_HOME']),
    PATH: `${dirname(process.execPath)}:${path}`,
    TMPDIR: '/tmp',
    CI: '1',
    HUSKY: '0',
    // The output is read by a model and shown in a record, not in a terminal.
    NO_COLOR: '1',
  };
}

/**
 * For the deploy command, which the operator configured and which needs their own sign-in:
 * everything this process has except the runner's secrets.
 */
export function operatorEnvironment(source: Environment): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined && !RUNNER_SECRETS.includes(name)) environment[name] = value;
  }
  return environment;
}
