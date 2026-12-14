/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSettingsWebviewContent } from '../features/settings/settingsWebviewContent';
import { SETTINGS_SECTIONS, type SettingsPanelState } from '../features/settings/settingsProtocol';
import { SETTINGS_PANEL_SETTING_KEYS } from '../platform/config';
import { vscodeApiStub } from './vscodeApiStub';
import {
  DEVELOPER_AGENT_MODES,
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_REASONING_EFFORTS,
  DEVELOPER_REASONING_EFFORT_LABELS,
} from '@agiworkforce/local-runtime-contract';

const initialState: SettingsPanelState = {
  values: {
    apiEndpoint: 'https://agiworkforce.com/api/llm/v1',
    model: 'auto',
    cliPath: 'agi',
    'composer.followUpBehavior': 'queue',
    contextLines: 50,
    telemetryEnabled: false,
    hoverEnabled: false,
    codeLensEnabled: false,
    autoApplyFixes: false,
    'inlineCompletions.enabled': false,
    'inlineCompletions.debounceMs': 300,
    'inlineCompletions.maxLength': 500,
    'agent.mode': 'auto',
    'agent.effort': 'medium',
    'agent.thinking': false,
    currentTier: 'premium',
  },
  workspaceOverrides: [],
  workspaceTrusted: true,
  accountConnected: false,
  accountStatus: 'signed-out',
  agentConfigPath: '/host/.agiworkforce/config.toml',
  instructionContext: {
    host: 'Prefer focused tests.',
    workspace: '',
    effective: 'Prefer focused tests.',
    effectiveScope: 'host',
    turnPrelude:
      '## User-saved custom instructions (this VS Code host)\n\n<custom_instructions>\nPrefer focused tests.\n</custom_instructions>',
    projectSources: [
      {
        fileName: 'AGENTS.md',
        path: '/workspace/AGENTS.md',
        content: 'Use pnpm.',
        truncated: false,
      },
    ],
  },
};

function render(): string {
  return getSettingsWebviewContent(
    { cspSource: 'vscode-webview://settings-test' } as never,
    'settings-test-nonce',
    initialState,
    'general',
  );
}

function parse(): Document {
  return new DOMParser().parseFromString(render(), 'text/html');
}

function boot(): ReturnType<typeof vi.fn> {
  const parsed = parse();
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const postMessage = vi.fn();
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage }),
  });
  const script = Array.from(parsed.querySelectorAll('script')).find((candidate) =>
    candidate.textContent?.includes('acquireVsCodeApi()'),
  );
  // llm-guardrail-allow: executes repository-owned settings webview JavaScript in jsdom
  new Function(script?.textContent ?? '')();
  return postMessage;
}

describe('settings webview', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('uses a nonce-only CSP and ships parseable browser JavaScript', () => {
    const html = render();
    const doc = parse();
    const scripts = Array.from(doc.querySelectorAll('script')).filter(
      (script) => (script.textContent ?? '').trim().length > 0,
    );

    expect(html).toMatch(/default-src\s+'none'/u);
    expect(html).toMatch(/script-src\s+'nonce-settings-test-nonce'/u);
    expect(html).not.toMatch(/script-src[^;]*'unsafe-(?:inline|eval)'/u);
    for (const script of scripts) {
      // llm-guardrail-allow: parser-only use in a test; the function is never invoked here
      expect(() => new Function(script.textContent ?? '')).not.toThrow();
    }
  });

  it('renders the full branded information architecture and every active setting', () => {
    const doc = parse();
    const navSections = Array.from(doc.querySelectorAll('.nav-button[data-section]')).map(
      (button) => button.getAttribute('data-section'),
    );
    const renderedSettings = Array.from(doc.querySelectorAll('[data-setting]')).map((control) =>
      control.getAttribute('data-setting'),
    );

    expect([...navSections].sort()).toEqual([...SETTINGS_SECTIONS].sort());
    const navGroups = Array.from(doc.querySelectorAll<HTMLElement>('.nav-group'));
    expect(navGroups).toHaveLength(3);
    expect(
      navGroups.map((group) => {
        const labelledBy = group.getAttribute('aria-labelledby');
        return {
          label: labelledBy === null ? null : doc.getElementById(labelledBy)?.textContent,
          sections: Array.from(group.querySelectorAll<HTMLElement>('[data-section]')).map(
            (button) => button.dataset.section,
          ),
        };
      }),
    ).toEqual([
      {
        label: 'Workspace',
        sections: ['general', 'configuration', 'personalization', 'usage'],
      },
      {
        label: 'Integrations',
        sections: ['mcp', 'hooks', 'plugins', 'skills'],
      },
      {
        label: 'Account',
        sections: ['account'],
      },
    ]);
    expect(
      navSections.map(
        (section) =>
          doc.querySelector<HTMLElement>(`.nav-button[data-section="${section}"]`)?.textContent,
      ),
    ).toEqual([
      'General',
      'Runtime',
      'Instructions & editor',
      'Usage & billing',
      'MCP servers',
      'Hooks',
      'Plugins',
      'Skills',
      'Cloud account',
    ]);
    expect([...new Set(renderedSettings)].sort()).toEqual([...SETTINGS_PANEL_SETTING_KEYS].sort());
    expect(renderedSettings).not.toContain('agent.planMode');
    expect(doc.querySelector('[data-command="openRawSettings"]')?.textContent?.trim()).toBe(
      'Open VS Code settings',
    );
    const developerDiagnostics = doc.querySelector<HTMLDetailsElement>('details.diagnostic-card');
    expect(developerDiagnostics?.open).toBe(false);
    expect(developerDiagnostics?.querySelector('summary')?.textContent).toBe(
      'Developer diagnostics',
    );
    expect(developerDiagnostics?.querySelector('[data-setting="tier"]')).toBeNull();
    expect(developerDiagnostics?.textContent).toContain('Resolved entitlement');
    expect(doc.querySelectorAll('[id]').length).toBe(
      new Set(Array.from(doc.querySelectorAll('[id]')).map((element) => element.id)).size,
    );
  });

  it('offers the mode and effort levels every developer surface names, in their order', () => {
    const doc = parse();
    const options = (id: string) =>
      Array.from(doc.querySelectorAll<HTMLOptionElement>(`#${id} option`)).map((option) => [
        option.value,
        option.textContent,
      ]);

    expect(options('setting-agent-mode')).toEqual(
      DEVELOPER_AGENT_MODES.map((mode) => [mode, DEVELOPER_AGENT_MODE_LABELS[mode]]),
    );
    expect(options('setting-agent-effort')).toEqual(
      DEVELOPER_REASONING_EFFORTS.map((effort) => [
        effort,
        DEVELOPER_REASONING_EFFORT_LABELS[effort],
      ]),
    );
  });

  it('links the account section to the web account page, marked as leaving the editor', () => {
    const doc = parse();
    const manage = doc.querySelector<HTMLButtonElement>(
      '#section-account [data-command="manageAccount"]',
    );
    expect(manage?.textContent?.replace(/\s+/gu, ' ').trim()).toBe('Manage account on Web ↗');
    expect(manage?.querySelector('[aria-hidden="true"]')?.textContent).toBe('↗');
  });

  it('keeps surface-bound capabilities visible with honest VS Code availability', () => {
    const doc = parse();
    const rows = Array.from(
      doc.querySelectorAll<HTMLElement>('[data-capability-id][data-capability-available]'),
    );

    expect(rows.map((row) => row.dataset.capabilityId)).toEqual([
      'managed-plugins',
      'browser-control',
      'computer-use',
    ]);
    for (const row of rows) {
      expect(row.dataset.capabilityAvailable).toBe('false');
      expect(row.classList.contains('is-unavailable')).toBe(true);
      expect(row.querySelector('.capability-availability-status')?.textContent).toBe(
        'Unavailable in this context',
      );
      expect(row.querySelector('.surface-availability')?.textContent).toMatch(
        /^Available in .+\.$/u,
      );
    }

    expect(rows[1]?.querySelector('.surface-availability')?.textContent).toBe(
      'Available in Desktop app and Chrome extension.',
    );
    expect(rows[2]?.querySelector('.surface-availability')?.textContent).toBe(
      'Available in Desktop app and Chrome extension.',
    );
    expect(doc.querySelector('[aria-label="Capability availability in VS Code"]')).not.toBeNull();
  });

  it('keeps plan and instruction actions usable in narrow and forced-color layouts', () => {
    const doc = parse();
    const style = Array.from(doc.querySelectorAll('style'))
      .map((element) => element.textContent ?? '')
      .join('\n');

    expect(doc.querySelector('#planSignInButton')?.parentElement?.classList).toContain(
      'plan-actions',
    );
    expect(style).toMatch(/\.plan-actions\s*\{[^}]*flex-wrap:\s*wrap;/su);
    expect(style).toMatch(/\.instruction-footer\s*\{[^}]*flex-wrap:\s*wrap;/su);
    expect(style).toContain('@media (forced-colors: active)');
    expect(style).toMatch(/\.nav-button\[aria-current='page'\][^{]*\{[^}]*Highlight/su);
    expect(style).toContain('border: 1px solid CanvasText;');
  });

  it('shows the server-owned billing source and scheduled cancellation without revoking access early', () => {
    boot();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'settings.snapshot',
          state: {
            ...initialState,
            accountConnected: true,
            accountStatus: 'signed-in',
            accountIdentity: {
              displayName: 'Ada Lovelace',
              email: 'ada@example.com',
              accountType: 'Personal account',
              planName: 'Premium',
              tier: 'premium',
              subscriptionStatus: 'active',
              currentPeriodEnd: '2026-09-01T00:00:00.000Z',
              cancelAtPeriodEnd: true,
              subscriptionSource: 'stripe',
            },
            tierInfo: {
              tier: 'premium',
              subscriptionStatus: 'active',
              usagePercentage: 20,
            },
          },
        },
      }),
    );

    expect(document.getElementById('currentTierLabel')?.textContent).toBe('Premium plan');
    expect(document.getElementById('planStatus')?.textContent).toMatch(
      /remains active through .*then ends\. Billing owner: Web billing\./u,
    );
    expect(document.getElementById('planStatus')?.dataset.kind).toBe('');
  });

  it('shows accessible overflow controls only in the directions that can scroll', () => {
    boot();
    const nav = document.getElementById('settingsNav') as HTMLElement;
    const back = document.getElementById('navScrollBack') as HTMLButtonElement;
    const forward = document.getElementById('navScrollForward') as HTMLButtonElement;
    Object.defineProperties(nav, {
      clientWidth: { configurable: true, value: 320 },
      scrollWidth: { configurable: true, value: 760 },
    });

    window.dispatchEvent(new Event('resize'));
    expect(back.hidden).toBe(true);
    expect(forward.hidden).toBe(false);
    expect(forward.getAttribute('aria-label')).toBe('Show more settings sections');

    nav.scrollLeft = 440;
    nav.dispatchEvent(new Event('scroll'));
    expect(back.hidden).toBe(false);
    expect(forward.hidden).toBe(true);
  });

  it('navigates sections and emits a typed numeric settings update', () => {
    const postMessage = boot();
    const configurationButton = document.querySelector(
      '.nav-button[data-section="configuration"]',
    ) as HTMLButtonElement;
    configurationButton.click();

    expect(document.getElementById('section-configuration')?.hidden).toBe(false);
    expect(document.getElementById('section-general')?.hidden).toBe(true);
    expect(configurationButton.getAttribute('aria-current')).toBe('page');

    const contextLines = document.getElementById('setting-context-lines') as HTMLInputElement;
    contextLines.value = '120';
    contextLines.dispatchEvent(new Event('change', { bubbles: true }));

    expect(postMessage).toHaveBeenCalledWith({
      type: 'settings.update',
      key: 'contextLines',
      value: 120,
    });
    expect(contextLines.disabled).toBe(true);
  });

  it('keeps invalid numeric and text edits editable with a field message instead of posting them', () => {
    const postMessage = boot();
    const status = document.getElementById('status') as HTMLElement;
    const contextLines = document.getElementById('setting-context-lines') as HTMLInputElement;
    const cliPath = document.getElementById('setting-cli-path') as HTMLInputElement;

    for (const invalid of ['501', '-1', '1.5', '']) {
      contextLines.value = invalid;
      contextLines.dispatchEvent(new Event('change', { bubbles: true }));
      expect(contextLines.disabled).toBe(false);
      expect(contextLines.value).toBe(invalid);
      expect(contextLines.getAttribute('aria-invalid')).toBe('true');
      expect(status.dataset.kind).toBe('error');
      expect(status.textContent).toContain('Context lines');
    }

    cliPath.value = '   ';
    cliPath.dispatchEvent(new Event('change', { bubbles: true }));
    expect(cliPath.disabled).toBe(false);
    expect(cliPath.value).toBe('   ');
    expect(status.textContent).toContain('CLI path cannot be empty');
    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'settings.update' }),
    );

    contextLines.value = '120';
    contextLines.dispatchEvent(new Event('change', { bubbles: true }));
    expect(contextLines.getAttribute('aria-invalid')).toBeNull();
    expect(postMessage).toHaveBeenCalledWith({
      type: 'settings.update',
      key: 'contextLines',
      value: 120,
    });
  });

  it('offers Use terminal beside the CLI path, off until the snapshot says otherwise', () => {
    const postMessage = boot();
    const toggle = document.getElementById('setting-use-terminal') as HTMLInputElement;

    expect(toggle.closest('[data-settings-section]')?.getAttribute('data-settings-section')).toBe(
      'configuration',
    );
    expect(toggle.checked).toBe(false);
    expect(document.querySelector('label[for="setting-use-terminal"]')?.textContent).toBe(
      'Use terminal',
    );

    toggle.checked = true;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));

    expect(postMessage).toHaveBeenCalledWith({
      type: 'settings.update',
      key: 'useTerminal',
      value: true,
    });
  });

  it('reflects host snapshots for overrides, trust, and account connection', () => {
    boot();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'settings.snapshot',
          state: {
            ...initialState,
            workspaceTrusted: false,
            workspaceOverrides: ['model'],
            accountConnected: true,
          },
        },
      }),
    );

    expect(document.getElementById('trustPill')?.textContent).toBe('Restricted workspace');
    expect(document.getElementById('overrideNotice')?.textContent).toContain('Model');
    expect(document.getElementById('overrideNotice')?.hidden).toBe(false);
    expect(document.getElementById('accountStatus')?.textContent).toBe(
      'Connected to AGI Cloud · account details unavailable',
    );
    expect((document.getElementById('signOutButton') as HTMLButtonElement).hidden).toBe(false);
  });

  it('renders instruction sources and emits explicit-scope saves', () => {
    const postMessage = boot();
    expect(document.getElementById('agentConfigPath')?.textContent).toBe(
      '/host/.agiworkforce/config.toml',
    );
    expect(document.getElementById('instructionPrelude')?.textContent).toContain(
      'Prefer focused tests.',
    );
    expect(document.getElementById('instructionSources')?.textContent).toContain('AGENTS.md');

    const workspaceInstructions = document.getElementById(
      'workspaceCustomInstructions',
    ) as HTMLTextAreaElement;
    workspaceInstructions.value = 'Use the workspace fixtures.';
    workspaceInstructions.dispatchEvent(new Event('input', { bubbles: true }));
    (document.querySelector('[data-instruction-save="workspace"]') as HTMLButtonElement).click();

    expect(document.getElementById('workspaceInstructionCount')?.textContent).toContain('27');
    expect(postMessage).toHaveBeenCalledWith({
      type: 'settings.instructions.update',
      scope: 'workspace',
      value: 'Use the workspace fixtures.',
    });
  });
});
