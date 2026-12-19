import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';

type AgentConfigDirectory = { ok: true; directory: string } | { ok: false; reason: string };

/**
 * The CLI's config root, resolved as `CliConfig::config_dir` does:
 * `AGIWORKFORCE_HOME` when it is set (it must be a non-empty absolute path),
 * otherwise `.agiworkforce` in the home folder. Opening the other one would
 * hand the user a file the CLI never reads.
 */
export function resolveAgentConfigDirectory(
  homeDirectory = os.homedir(),
  environment: NodeJS.ProcessEnv = process.env,
): AgentConfigDirectory {
  const configured = environment['AGIWORKFORCE_HOME'];
  if (configured === undefined) {
    return { ok: true, directory: path.join(homeDirectory, '.agiworkforce') };
  }
  if (configured.trim() === '') {
    return { ok: false, reason: 'AGIWORKFORCE_HOME must be a non-empty absolute path' };
  }
  if (!path.isAbsolute(configured)) {
    return { ok: false, reason: `AGIWORKFORCE_HOME must be an absolute path, got ${configured}` };
  }
  return { ok: true, directory: configured };
}

/** Where the CLI's config file is, for display; the CLI refuses to start on an invalid root. */
export function agentConfigPath(
  homeDirectory = os.homedir(),
  environment: NodeJS.ProcessEnv = process.env,
): string {
  const resolved = resolveAgentConfigDirectory(homeDirectory, environment);
  return resolved.ok ? path.join(resolved.directory, 'config.toml') : resolved.reason;
}

interface AgentConfigFileSystem {
  mkdir(path: string, options: { recursive: true; mode: number }): Promise<string | undefined>;
  open(path: string, flags: 'a', mode: number): Promise<{ close(): Promise<void> }>;
}

export interface OpenAgentConfigOptions {
  homeDirectory?: string;
  environment?: NodeJS.ProcessEnv;
  fileSystem?: AgentConfigFileSystem;
}

export async function openAgentConfig(options: OpenAgentConfigOptions = {}): Promise<string> {
  const resolved = resolveAgentConfigDirectory(options.homeDirectory, options.environment);
  if (!resolved.ok) throw new Error(resolved.reason);
  const configPath = path.join(resolved.directory, 'config.toml');
  const configDirectory = path.dirname(configPath);
  const fileSystem = options.fileSystem ?? fs;
  await fileSystem.mkdir(configDirectory, { recursive: true, mode: 0o700 });
  const handle = await fileSystem.open(configPath, 'a', 0o600);
  await handle.close();
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(configPath));
  await vscode.window.showTextDocument(document, { preview: false });
  return configPath;
}
