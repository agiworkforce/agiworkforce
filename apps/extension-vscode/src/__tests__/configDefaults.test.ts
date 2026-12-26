import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_AUTO_MODE_DESCRIPTION,
  type DeveloperAgentMode,
} from '@agiworkforce/local-runtime-contract';
import {
  Config,
  __CONFIG_DEFAULTS,
  OPT_OUT_SETTING_KEYS,
  SETTINGS_PANEL_SETTING_KEYS,
} from '../platform/config';

interface PkgConfigContrib {
  type: string;
  default?: unknown;
  description?: string;
  enum?: string[];
  enumDescriptions?: string[];
  enumItemLabels?: string[];
  deprecationMessage?: string;
  readOnly?: boolean;
  scope?: string;
}

interface ExtensionPackageJson {
  contributes?: {
    configuration?: { properties?: Record<string, PkgConfigContrib> };
    commands?: Array<{ command: string; title: string; category?: string }>;
  };
  capabilities?: {
    untrustedWorkspaces?: {
      restrictedConfigurations?: string[];
    };
  };
}

function readPackageJson(): ExtensionPackageJson {
  const pkgPath = path.resolve(__dirname, '../../package.json');
  return JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as ExtensionPackageJson;
}

function readPkgConfigSettings(): Record<string, PkgConfigContrib> {
  return readPackageJson().contributes?.configuration?.properties ?? {};
}

const KEY_MAP: Record<keyof typeof __CONFIG_DEFAULTS, string> = {
  apiEndpoint: 'agiWorkforce.apiEndpoint',
  agentPlanMode: 'agiWorkforce.agent.planMode',
  agentMode: 'agiWorkforce.agent.mode',
  agentEffort: 'agiWorkforce.agent.effort',
  agentThinking: 'agiWorkforce.agent.thinking',
  codeLensEnabled: 'agiWorkforce.codeLensEnabled',
  markAgentEdits: 'agiWorkforce.markAgentEdits',
  hoverEnabled: 'agiWorkforce.hoverEnabled',
  autoApplyFixes: 'agiWorkforce.autoApplyFixes',
  memoryEnabled: 'agiWorkforce.memory.enabled',
  inlineCompletionsEnabled: 'agiWorkforce.inlineCompletions.enabled',
  inlineCompletionsDebounceMs: 'agiWorkforce.inlineCompletions.debounceMs',
  inlineCompletionsMaxLength: 'agiWorkforce.inlineCompletions.maxLength',
  model: 'agiWorkforce.model',
  composerFollowUpBehavior: 'agiWorkforce.composer.followUpBehavior',
  composerEnterBehavior: 'agiWorkforce.composer.enterBehavior',
  contextLines: 'agiWorkforce.contextLines',
  respectGitIgnore: 'agiWorkforce.respectGitIgnore',
  editorContextAutoAttach: 'agiWorkforce.editorContext.autoAttach',
  telemetryEnabled: 'agiWorkforce.telemetryEnabled',
  cliPath: 'agiWorkforce.cliPath',
  activateOnStartup: 'agiWorkforce.activateOnStartup',
  useTerminal: 'agiWorkforce.useTerminal',
};

describe('Config DEFAULTS ↔ package.json parity', () => {
  const pkgSettings = readPkgConfigSettings();

  afterEach(() => {
    vi.mocked(vscode.workspace.getConfiguration).mockImplementation((_section?: string) => ({
      get: vi.fn(<T>(_key: string, defaultValue?: T): T | undefined => defaultValue),
      update: vi.fn().mockResolvedValue(undefined),
      has: vi.fn().mockReturnValue(false),
      inspect: vi.fn().mockReturnValue(undefined),
    }));
  });

  for (const [defaultsKey, pkgKey] of Object.entries(KEY_MAP) as Array<
    [keyof typeof __CONFIG_DEFAULTS, string]
  >) {
    it(`${defaultsKey} matches package.json '${pkgKey}'`, () => {
      const pkgDefault = pkgSettings[pkgKey]?.default;
      expect(
        pkgDefault,
        `package.json is missing the '${pkgKey}' configuration entry that Config.${defaultsKey}() depends on`,
      ).toBeDefined();
      expect(__CONFIG_DEFAULTS[defaultsKey]).toEqual(pkgDefault);
    });
  }

  it('every Config DEFAULT has a corresponding package.json setting', () => {
    const missing: string[] = [];
    for (const key of Object.keys(__CONFIG_DEFAULTS)) {
      const pkgKey = KEY_MAP[key as keyof typeof __CONFIG_DEFAULTS];
      if (pkgSettings[pkgKey] === undefined) {
        missing.push(`${key} -> ${pkgKey}`);
      }
    }
    expect(
      missing,
      `Config keys with no matching package.json setting: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('exposes every active mutable extension option in the branded settings panel', () => {
    const optOuts = new Set<string>(OPT_OUT_SETTING_KEYS);
    const activeMutableKeys = Object.entries(pkgSettings)
      .filter(
        ([, setting]) => setting.readOnly !== true && setting.deprecationMessage === undefined,
      )
      .map(([key]) => key.replace(/^agiWorkforce\./u, ''))
      .filter((key) => !optOuts.has(key))
      .sort();

    expect([...SETTINGS_PANEL_SETTING_KEYS].sort()).toEqual(activeMutableKeys);
  });

  it('keeps the repository opt-outs out of the user settings panel and declares each one', () => {
    const declaredOptOuts = Object.keys(pkgSettings)
      .filter((key) => key.startsWith('agiWorkforce.optOut.'))
      .map((key) => key.replace(/^agiWorkforce\./u, ''))
      .sort();

    expect([...OPT_OUT_SETTING_KEYS].sort()).toEqual(declaredOptOuts);
    expect(SETTINGS_PANEL_SETTING_KEYS.filter((key) => declaredOptOuts.includes(key))).toEqual([]);
  });

  it.each(['agiWorkforce.agent.mode', 'agiWorkforce.agent.effort'])(
    'declares %s user-only and inherited by remote windows (application scope)',
    (key) => {
      expect(pkgSettings[key]?.scope).toBe('application');
    },
  );

  it.each([
    ['agiWorkforce.autoApplyFixes', 'agiWorkforce.optOut.autoApplyFixes'],
    ['agiWorkforce.memory.enabled', 'agiWorkforce.optOut.memory'],
    ['agiWorkforce.inlineCompletions.enabled', 'agiWorkforce.optOut.inlineCompletions'],
  ])(
    'takes %s only from local user settings and lets %s turn it off anywhere',
    (enablingKey, optOutKey) => {
      expect(pkgSettings[enablingKey]?.scope).toBe('application');
      expect(pkgSettings[optOutKey]).toMatchObject({
        type: 'boolean',
        default: false,
        scope: 'resource',
      });
      expect(pkgSettings[optOutKey]?.description).toMatch(/only turn .* off, never on/u);
      expect(pkgSettings[enablingKey]?.description).toContain(optOutKey);
      expect(
        readPackageJson().capabilities?.untrustedWorkspaces?.restrictedConfigurations,
      ).not.toContain(optOutKey);
    },
  );

  it('requires an explicit opt-in before sending editor context for inline completions', () => {
    expect(__CONFIG_DEFAULTS.inlineCompletionsEnabled).toBe(false);
    expect(pkgSettings['agiWorkforce.inlineCompletions.enabled']?.default).toBe(false);
    expect(pkgSettings['agiWorkforce.inlineCompletions.enabled']?.description).toContain(
      'surrounding code',
    );
  });

  it('describes Auto mode by what the CLI runs without asking under it', () => {
    const setting = pkgSettings['agiWorkforce.agent.mode'];
    const description = setting?.description ?? '';
    const autoDescription = setting?.enumDescriptions?.[setting.enum?.indexOf('auto') ?? -1] ?? '';
    const commandSetup = fs.readFileSync(
      path.resolve(__dirname, '../core/commandSetup.ts'),
      'utf8',
    );

    // E44: the posture is named "Edit and run"; "Auto" is the model picker's word.
    expect(description).toContain(
      'Edit and run applies ordinary workspace edits and runs commands known to be safe, and a second model checks other ordinary commands',
    );
    expect(setting?.enumItemLabels).toEqual(
      (setting?.enum ?? []).map((mode) => DEVELOPER_AGENT_MODE_LABELS[mode as DeveloperAgentMode]),
    );
    expect(autoDescription).toBe(DEVELOPER_AUTO_MODE_DESCRIPTION);
    expect(autoDescription).toContain('It can be wrong');
    for (const text of [description, autoDescription]) {
      expect(text).toContain('With a local model you are asked instead.');
    }
    expect(pkgSettings['agiWorkforce.agent.requireShellApproval']?.description).toContain(
      'including commands classified as safe',
    );
    expect(description).not.toContain('writes and commands still require approval');
    expect(commandSetup).not.toContain('Edits run without confirmation');
  });

  it('keeps Thinking scoped to cloud utilities and out of the local action sheet', () => {
    const commandSetup = fs.readFileSync(
      path.resolve(__dirname, '../core/commandSetup.ts'),
      'utf8',
    );

    expect(pkgSettings['agiWorkforce.agent.thinking']?.description).toContain(
      'cloud-backed editor utilities',
    );
    expect(commandSetup).not.toContain('label: `$(lightbulb) Thinking:');
    expect(commandSetup).not.toContain("case 'thinking':");
  });

  it('does not publish retired transport or unsupported extension MCP controls', () => {
    expect(pkgSettings['agiWorkforce.streamingEnabled']).toBeUndefined();
    expect(pkgSettings['agiWorkforce.useProviderStream']).toBeUndefined();
    expect(pkgSettings['agiWorkforce.gatewayUrl']).toBeUndefined();
    expect(pkgSettings['agiWorkforce.mcp.enabled']).toBeUndefined();
  });

  it('restricts only settings that the extension actually contributes', () => {
    const restricted =
      readPackageJson().capabilities?.untrustedWorkspaces?.restrictedConfigurations ?? [];

    expect(restricted.length).toBeGreaterThan(0);
    expect(restricted.filter((key) => pkgSettings[key] === undefined)).toEqual([]);
  });

  it('restricts the workspace settings that can change the model or the endpoint', () => {
    const restricted =
      readPackageJson().capabilities?.untrustedWorkspaces?.restrictedConfigurations ?? [];

    expect(restricted).toEqual(
      expect.arrayContaining(['agiWorkforce.model', 'agiWorkforce.apiEndpoint']),
    );
  });

  it('does not publish the retired Tauri-era desktop bridge', () => {
    expect(pkgSettings['agiWorkforce.desktopBridge.enabled']).toBeUndefined();
    expect(pkgSettings['agiWorkforce.desktopBridge.port']).toBeUndefined();
    expect(
      readPackageJson().contributes?.commands?.some(
        (entry) => entry.command === 'agi-workforce.bridgeReconnect',
      ),
    ).toBe(false);
  });

  it('contributes one sign-in command and one title prefix from the name registry', () => {
    const commands = readPackageJson().contributes?.commands ?? [];

    expect(commands.filter((entry) => /Sign In to AGI Cloud/u.test(entry.title ?? ''))).toEqual([
      expect.objectContaining({ command: 'agi-workforce.signIn' }),
    ]);
    const paletteLabel = ({ category, title }: (typeof commands)[number]): string =>
      category === undefined ? title : `${category}: ${title}`;
    const prefix = `${PRODUCT_NAMES.code}: `;
    expect(
      commands
        .map(paletteLabel)
        .filter((label) => !label.startsWith(prefix) || label.lastIndexOf(prefix) !== 0),
    ).toEqual([]);
  });

  it('treats agent.mode = plan as active plan mode', () => {
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
      get: vi.fn(<T>(key: string, defaultValue?: T): T | undefined => {
        if (key === 'agent.mode') return 'plan' as T;
        if (key === 'agent.planMode') return false as T;
        return defaultValue;
      }),
      update: vi.fn().mockResolvedValue(undefined),
      has: vi.fn().mockReturnValue(false),
      inspect: vi.fn().mockReturnValue(undefined),
    });

    expect(Config.planModeActive()).toBe(true);
  });

  it('keeps deprecated agent.planMode as a backwards-compatible plan flag', () => {
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
      get: vi.fn(<T>(key: string, defaultValue?: T): T | undefined => {
        if (key === 'agent.mode') return 'auto' as T;
        if (key === 'agent.planMode') return true as T;
        return defaultValue;
      }),
      update: vi.fn().mockResolvedValue(undefined),
      has: vi.fn().mockReturnValue(false),
      inspect: vi.fn().mockReturnValue(undefined),
    });

    expect(Config.planModeActive()).toBe(true);
  });
});
